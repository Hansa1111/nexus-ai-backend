import { WorkspaceRole } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { emitToWorkspace, SOCKET_EVENTS } from "../../sockets";
import { AppError } from "../../utils";
import { SAFE_USER_SELECT } from "../auth/auth.service";
import {
  AddWorkspaceMemberInput,
  CreateWorkspaceInput,
  UpdateMemberRoleInput,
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

