import { WorkspaceRole } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { emitToWorkspace, SOCKET_EVENTS } from "../../sockets";
import { AppError } from "../../utils";
import { CreateColumnInput } from "./board.schema";

export const TASK_INCLUDE = {
  assignee: {
    select: {
      id: true,
      name: true,
      email: true,
      avatarUrl: true,
    },
  },
  blockedByTask: {
    select: {
      id: true,
      title: true,
      priority: true,
      columnId: true,
      column: {
        select: {
          id: true,
          title: true,
        },
      },
    },
  },
} as const;

export const getBoardById = async (boardId: string, userId: string) => {
  const board = await prisma.board.findUnique({
    where: { id: boardId },
    select: {
      id: true,
      title: true,
      workspaceId: true,
      createdAt: true,
      workspace: {
        select: {
          members: {
            where: { userId },
            select: { role: true },
            take: 1,
          },
        },
      },
      columns: {
        orderBy: { order: "asc" },
        select: {
          id: true,
          title: true,
          order: true,
          boardId: true,
          tasks: {
            orderBy: [{ order: "asc" }, { createdAt: "asc" }],
            select: {
              id: true,
              title: true,
              description: true,
              priority: true,
              estimatedHours: true,
              dueDate: true,
              order: true,
              columnId: true,
              assigneeId: true,
              isAiGenerated: true,
              blockedByTaskId: true,
              createdAt: true,
              updatedAt: true,
              assignee: TASK_INCLUDE.assignee,
              blockedByTask: TASK_INCLUDE.blockedByTask,
            },
          },
        },
      },
    },
  });

  if (!board) {
    throw AppError.notFound("Board not found");
  }

  const membership = board.workspace.members[0];
  if (!membership) {
    throw AppError.forbidden("You do not have access to this board");
  }

  const { workspace: _workspace, ...boardData } = board;
  return {
    ...boardData,
    userRole: membership.role,
  };
};

export const createColumn = async (
  boardId: string,
  userId: string,
  input: CreateColumnInput
) => {
  const board = await prisma.board.findUnique({
    where: { id: boardId },
    select: {
      id: true,
      title: true,
      workspaceId: true,
    },
  });

  if (!board) {
    throw AppError.notFound("Board not found");
  }

  const membership = await prisma.workspaceMember.findUnique({
    where: {
      userId_workspaceId: {
        userId,
        workspaceId: board.workspaceId,
      },
    },
    select: { role: true },
  });

  if (!membership) {
    throw AppError.forbidden("You are not a member of this workspace");
  }

  if (
    membership.role !== WorkspaceRole.ADMIN &&
    membership.role !== WorkspaceRole.MANAGER
  ) {
    throw AppError.forbidden(
      "Only workspace ADMIN or MANAGER can create columns"
    );
  }

  const { column, activity } = await prisma.$transaction(async (tx) => {
    const existingColumns = await tx.column.findMany({
      where: { boardId },
      orderBy: { order: "asc" },
      select: { id: true, order: true },
    });

    const targetOrder =
      input.order !== undefined
        ? Math.min(input.order, existingColumns.length)
        : existingColumns.length;

    if (input.order !== undefined && targetOrder < existingColumns.length) {
      await tx.column.updateMany({
        where: {
          boardId,
          order: { gte: targetOrder },
        },
        data: {
          order: { increment: 1 },
        },
      });
    }

    const createdColumn = await tx.column.create({
      data: {
        title: input.title,
        order: targetOrder,
        boardId,
      },
      include: {
        tasks: {
          orderBy: { order: "asc" },
          include: TASK_INCLUDE,
        },
      },
    });

    const createdActivity = await tx.activityLog.create({
      data: {
        workspaceId: board.workspaceId,
        userId,
        action: "CREATED_COLUMN",
        entityTitle: createdColumn.title,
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

    return { column: createdColumn, activity: createdActivity };
  });

  emitToWorkspace(board.workspaceId, SOCKET_EVENTS.COLUMN_UPDATED, {
    action: "created",
    boardId,
    column,
  });
  emitToWorkspace(board.workspaceId, SOCKET_EVENTS.ACTIVITY_CREATED, activity);

  return column;
};

