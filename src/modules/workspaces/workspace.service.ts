import { WorkspaceRole } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { emitToWorkspace, SOCKET_EVENTS } from "../../sockets";
import { AppError } from "../../utils";
import { SAFE_USER_SELECT } from "../auth/auth.service";
import {
  AddWorkspaceMemberInput,
  CreateWorkspaceInput,
  UpdateMemberRoleInput,
  UpdateWorkspaceInput,
} from "./workspace.schema";

const DEFAULT_BOARD_TITLE = "Main Board";
const DEFAULT_COLUMN_TITLES = [
  "To Do",
  "In Progress",
  "In Review",
  "Done",
] as const;

export const createWorkspace = async (
  userId: string,
  input: CreateWorkspaceInput
) => {
  return prisma.$transaction(async (tx) => {
    const workspace = await tx.workspace.create({
      data: {
        name: input.name,
        description: input.description ?? null,
        ownerId: userId,
        members: {
          create: {
            userId,
            role: WorkspaceRole.ADMIN,
          },
        },
        boards: {
          create: {
            title: DEFAULT_BOARD_TITLE,
            columns: {
              create: DEFAULT_COLUMN_TITLES.map((title, order) => ({
                title,
                order,
              })),
            },
          },
        },
        activityLogs: {
          create: {
            userId,
            action: "CREATED_WORKSPACE",
            entityTitle: input.name,
          },
        },
      },
      include: {
        owner: {
          select: SAFE_USER_SELECT,
        },
        boards: {
          include: {
            columns: {
              orderBy: { order: "asc" },
            },
          },
          orderBy: { createdAt: "asc" },
        },
        _count: {
          select: {
            members: true,
            boards: true,
          },
        },
      },
    });

    return {
      ...workspace,
      role: WorkspaceRole.ADMIN,
      memberCount: workspace._count.members,
    };
  });
};

export const listUserWorkspaces = async (userId: string) => {
  const memberships = await prisma.workspaceMember.findMany({
    where: { userId },
    orderBy: { workspace: { createdAt: "desc" } },
    select: {
      role: true,
      joinedAt: true,
      workspace: {
        select: {
          id: true,
          name: true,
          description: true,
          ownerId: true,
          createdAt: true,
          owner: {
            select: {
              id: true,
              name: true,
              email: true,
              avatarUrl: true,
            },
          },
          boards: {
            orderBy: { createdAt: "asc" },
            take: 1,
            select: {
              id: true,
              title: true,
            },
          },
          _count: {
            select: {
              members: true,
              boards: true,
            },
          },
        },
      },
    },
  });

  return memberships.map((membership) => ({
    id: membership.workspace.id,
    name: membership.workspace.name,
    description: membership.workspace.description,
    ownerId: membership.workspace.ownerId,
    createdAt: membership.workspace.createdAt,
    owner: membership.workspace.owner,
    role: membership.role,
    joinedAt: membership.joinedAt,
    memberCount: membership.workspace._count.members,
    boardCount: membership.workspace._count.boards,
    primaryBoardId: membership.workspace.boards[0]?.id ?? null,
  }));
};

export const getWorkspaceDetails = async (
  workspaceId: string,
  userRole: WorkspaceRole
) => {
  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: {
      id: true,
      name: true,
      description: true,
      ownerId: true,
      createdAt: true,
      owner: {
        select: {
          id: true,
          name: true,
          email: true,
          avatarUrl: true,
        },
      },
      members: {
        orderBy: { joinedAt: "asc" },
        select: {
          id: true,
          role: true,
          joinedAt: true,
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              avatarUrl: true,
            },
          },
        },
      },
      boards: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          title: true,
          workspaceId: true,
          createdAt: true,
          _count: {
            select: { columns: true },
          },
        },
      },
      activityLogs: {
        orderBy: { createdAt: "desc" },
        take: 30,
        select: {
          id: true,
          workspaceId: true,
          userId: true,
          action: true,
          entityTitle: true,
          createdAt: true,
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              avatarUrl: true,
            },
          },
        },
      },
      _count: {
        select: {
          members: true,
          boards: true,
        },
      },
    },
  });

  if (!workspace) {
    throw AppError.notFound("Workspace not found");
  }

  return {
    ...workspace,
    role: userRole,
    memberCount: workspace._count.members,
  };
};

export const addWorkspaceMember = async (
  workspaceId: string,
  actorUserId: string,
  actorRole: WorkspaceRole,
  input: AddWorkspaceMemberInput
) => {
  if (
    actorRole === WorkspaceRole.MANAGER &&
    input.role !== WorkspaceRole.MEMBER
  ) {
    throw AppError.forbidden(
      "Managers can only add new members with the MEMBER role"
    );
  }

  const targetUser = await prisma.user.findUnique({
    where: { email: input.email },
    select: SAFE_USER_SELECT,
  });

  if (!targetUser) {
    throw AppError.notFound("No registered user found with this email address");
  }

  const existingMembership = await prisma.workspaceMember.findUnique({
    where: {
      userId_workspaceId: {
        userId: targetUser.id,
        workspaceId,
      },
    },
    select: { id: true },
  });

  if (existingMembership) {
    throw AppError.conflict("User is already a member of this workspace");
  }

  const { member, activity } = await prisma.$transaction(async (tx) => {
    const createdMember = await tx.workspaceMember.create({
      data: {
        userId: targetUser.id,
        workspaceId,
        role: input.role,
      },
      select: {
        id: true,
        role: true,
        joinedAt: true,
        workspaceId: true,
        user: {
          select: SAFE_USER_SELECT,
        },
      },
    });

    const createdActivity = await tx.activityLog.create({
      data: {
        workspaceId,
        userId: actorUserId,
        action: "ADDED_MEMBER",
        entityTitle: `${targetUser.name} (${input.role})`,
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            avatarUrl: true,
          },
        },
      },
    });

    return { member: createdMember, activity: createdActivity };
  });

  emitToWorkspace(workspaceId, SOCKET_EVENTS.ACTIVITY_CREATED, activity);

  return member;
};

export const updateWorkspaceMemberRole = async (
  workspaceId: string,
  memberId: string,
  actorUserId: string,
  input: UpdateMemberRoleInput
) => {
  const targetMember = await prisma.workspaceMember.findUnique({
    where: { id: memberId },
    select: {
      id: true,
      userId: true,
      workspaceId: true,
      role: true,
      joinedAt: true,
      user: {
        select: SAFE_USER_SELECT,
      },
      workspace: {
        select: {
          ownerId: true,
        },
      },
    },
  });

  if (!targetMember || targetMember.workspaceId !== workspaceId) {
    throw AppError.notFound("Workspace member not found");
  }

  if (
    targetMember.userId === targetMember.workspace.ownerId &&
    input.role !== WorkspaceRole.ADMIN
  ) {
    throw AppError.badRequest(
      "Cannot change the workspace owner's role from ADMIN"
    );
  }

  if (
    targetMember.role === WorkspaceRole.ADMIN &&
    input.role !== WorkspaceRole.ADMIN
  ) {
    const adminCount = await prisma.workspaceMember.count({
      where: {
        workspaceId,
        role: WorkspaceRole.ADMIN,
      },
    });

    if (adminCount <= 1) {
      throw AppError.badRequest(
        "Workspace must retain at least one ADMIN member"
      );
    }
  }

  if (targetMember.role === input.role) {
    return {
      id: targetMember.id,
      role: targetMember.role,
      joinedAt: targetMember.joinedAt,
      workspaceId: targetMember.workspaceId,
      user: targetMember.user,
    };
  }

  const { member, activity } = await prisma.$transaction(async (tx) => {
    const updatedMember = await tx.workspaceMember.update({
      where: { id: memberId },
      data: { role: input.role },
      select: {
        id: true,
        role: true,
        joinedAt: true,
        workspaceId: true,
        user: {
          select: SAFE_USER_SELECT,
        },
      },
    });

    const createdActivity = await tx.activityLog.create({
      data: {
        workspaceId,
        userId: actorUserId,
        action: "UPDATED_MEMBER_ROLE",
        entityTitle: `${targetMember.user.name} (${targetMember.role} -> ${input.role})`,
      },
      select: {
        id: true,
        workspaceId: true,
        userId: true,
        action: true,
        entityTitle: true,
        createdAt: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            avatarUrl: true,
          },
        },
      },
    });

    return { member: updatedMember, activity: createdActivity };
  });

  emitToWorkspace(workspaceId, SOCKET_EVENTS.MEMBER_ROLE_UPDATED, {
    workspaceId,
    member,
  });
  emitToWorkspace(workspaceId, SOCKET_EVENTS.ACTIVITY_CREATED, activity);

  return member;
};

export const updateWorkspace = async (
  workspaceId: string,
  actorUserId: string,
  input: UpdateWorkspaceInput
) => {
  const existing = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: { id: true, name: true },
  });

  if (!existing) {
    throw AppError.notFound("Workspace not found");
  }

  const { workspace, activity } = await prisma.$transaction(async (tx) => {
    const updatedWorkspace = await tx.workspace.update({
      where: { id: workspaceId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
      },
      select: {
        id: true,
        name: true,
        description: true,
        ownerId: true,
        createdAt: true,
        owner: {
          select: SAFE_USER_SELECT,
        },
        _count: {
          select: {
            members: true,
            boards: true,
          },
        },
      },
    });

    const createdActivity = await tx.activityLog.create({
      data: {
        workspaceId,
        userId: actorUserId,
        action: "UPDATED_WORKSPACE",
        entityTitle: updatedWorkspace.name,
      },
      select: {
        id: true,
        workspaceId: true,
        userId: true,
        action: true,
        entityTitle: true,
        createdAt: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            avatarUrl: true,
          },
        },
      },
    });

    return {
      workspace: {
        ...updatedWorkspace,
        memberCount: updatedWorkspace._count.members,
        boardCount: updatedWorkspace._count.boards,
      },
      activity: createdActivity,
    };
  });

  emitToWorkspace(workspaceId, SOCKET_EVENTS.WORKSPACE_UPDATED, {
    workspaceId,
    workspace,
  });
  emitToWorkspace(workspaceId, SOCKET_EVENTS.ACTIVITY_CREATED, activity);

  return workspace;
};

export const removeWorkspaceMember = async (
  workspaceId: string,
  memberId: string,
  actorUserId: string
) => {
  const targetMember = await prisma.workspaceMember.findUnique({
    where: { id: memberId },
    select: {
      id: true,
      userId: true,
      workspaceId: true,
      role: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
      workspace: {
        select: {
          ownerId: true,
        },
      },
    },
  });

  if (!targetMember || targetMember.workspaceId !== workspaceId) {
    throw AppError.notFound("Workspace member not found");
  }

  if (targetMember.userId === targetMember.workspace.ownerId) {
    throw AppError.badRequest(
      "Cannot remove the workspace owner from the workspace"
    );
  }

  if (targetMember.role === WorkspaceRole.ADMIN) {
    const adminCount = await prisma.workspaceMember.count({
      where: {
        workspaceId,
        role: WorkspaceRole.ADMIN,
      },
    });

    if (adminCount <= 1) {
      throw AppError.badRequest(
        "Cannot remove the last remaining ADMIN from the workspace"
      );
    }
  }

  const activity = await prisma.$transaction(async (tx) => {
    // Unassign any workspace tasks currently assigned to the removed member
    await tx.task.updateMany({
      where: {
        assigneeId: targetMember.userId,
        column: {
          board: {
            workspaceId,
          },
        },
      },
      data: {
        assigneeId: null,
      },
    });

    await tx.workspaceMember.delete({
      where: { id: memberId },
    });

    return tx.activityLog.create({
      data: {
        workspaceId,
        userId: actorUserId,
        action: "REMOVED_MEMBER",
        entityTitle: targetMember.user.name,
      },
      select: {
        id: true,
        workspaceId: true,
        userId: true,
        action: true,
        entityTitle: true,
        createdAt: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            avatarUrl: true,
          },
        },
      },
    });
  });

  emitToWorkspace(workspaceId, SOCKET_EVENTS.MEMBER_REMOVED, {
    workspaceId,
    memberId,
    userId: targetMember.userId,
  });
  emitToWorkspace(workspaceId, SOCKET_EVENTS.ACTIVITY_CREATED, activity);

  return {
    removedMemberId: memberId,
    removedUserId: targetMember.userId,
  };
};

export const deleteWorkspaceActivity = async (
  workspaceId: string,
  activityId: string
) => {
  const existing = await prisma.activityLog.findFirst({
    where: {
      id: activityId,
      workspaceId,
    },
    select: { id: true },
  });

  if (!existing) {
    throw AppError.notFound("Activity log entry not found in this workspace");
  }

  await prisma.activityLog.delete({
    where: { id: activityId },
  });

  emitToWorkspace(workspaceId, SOCKET_EVENTS.ACTIVITY_DELETED, {
    workspaceId,
    activityId,
  });

  return {
    workspaceId,
    deletedActivityId: activityId,
  };
};

export const clearWorkspaceActivities = async (workspaceId: string) => {
  const result = await prisma.activityLog.deleteMany({
    where: { workspaceId },
  });

  emitToWorkspace(workspaceId, SOCKET_EVENTS.ACTIVITIES_CLEARED, {
    workspaceId,
    deletedCount: result.count,
  });

  return {
    workspaceId,
    deletedCount: result.count,
  };
};

export const deleteWorkspace = async (
  workspaceId: string,
  actorUserId: string
) => {
  const existing = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: {
      id: true,
      name: true,
      ownerId: true,
      members: {
        where: { userId: actorUserId },
        select: { role: true },
        take: 1,
      },
    },
  });

  if (!existing) {
    throw AppError.notFound("Workspace not found");
  }

  const isOwner = existing.ownerId === actorUserId;
  const isAdmin = existing.members[0]?.role === WorkspaceRole.ADMIN;
  if (!isOwner && !isAdmin) {
    throw AppError.forbidden(
      "Only a workspace ADMIN or Owner can delete this workspace"
    );
  }

  await prisma.$transaction(async (tx) => {
    // Clear self-referencing task dependency links first to guarantee FK-safe cleanup
    await tx.task.updateMany({
      where: {
        column: {
          board: {
            workspaceId,
          },
        },
      },
      data: {
        blockedByTaskId: null,
      },
    });

    await tx.taskComment.deleteMany({
      where: {
        task: {
          column: {
            board: {
              workspaceId,
            },
          },
        },
      },
    });

    await tx.task.deleteMany({
      where: {
        column: {
          board: {
            workspaceId,
          },
        },
      },
    });

    await tx.column.deleteMany({
      where: {
        board: {
          workspaceId,
        },
      },
    });

    await tx.board.deleteMany({
      where: { workspaceId },
    });

    await tx.activityLog.deleteMany({
      where: { workspaceId },
    });

    await tx.workspaceMember.deleteMany({
      where: { workspaceId },
    });

    await tx.workspace.delete({
      where: { id: workspaceId },
    });
  });

  emitToWorkspace(workspaceId, SOCKET_EVENTS.WORKSPACE_DELETED, {
    workspaceId,
    workspaceName: existing.name,
  });

  return {
    deletedWorkspaceId: workspaceId,
    workspaceName: existing.name,
  };
};

