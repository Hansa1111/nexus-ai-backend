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
              loggedHours: true,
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
              _count: {
                select: {
                  comments: true,
                },
              },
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

export const deleteColumn = async (
  boardId: string,
  columnId: string,
  userId: string
) => {
  const column = await prisma.column.findUnique({
    where: { id: columnId },
    select: {
      id: true,
      title: true,
      order: true,
      boardId: true,
      board: {
        select: {
          workspaceId: true,
          _count: {
            select: {
              columns: true,
            },
          },
          workspace: {
            select: {
              members: {
                where: { userId },
                select: { role: true },
                take: 1,
              },
            },
          },
        },
      },
      _count: {
        select: {
          tasks: true,
        },
      },
    },
  });

  if (!column || column.boardId !== boardId) {
    throw AppError.notFound("Column not found on this board");
  }

  const membership = column.board.workspace.members[0];
  if (!membership) {
    throw AppError.forbidden("You are not a member of this workspace");
  }

  if (membership.role !== WorkspaceRole.ADMIN) {
    throw AppError.forbidden("Only workspace ADMIN can delete columns");
  }

  if (column._count.tasks > 0) {
    throw AppError.badRequest(
      "Cannot delete a column that contains tasks. Move or delete its tasks first."
    );
  }

  if (column.board._count.columns <= 1) {
    throw AppError.badRequest("A board must retain at least one column");
  }

  const workspaceId = column.board.workspaceId;

  const activity = await prisma.$transaction(async (tx) => {
    await tx.column.delete({
      where: { id: columnId },
    });

    await tx.column.updateMany({
      where: {
        boardId,
        order: { gt: column.order },
      },
      data: {
        order: { decrement: 1 },
      },
    });

    return tx.activityLog.create({
      data: {
        workspaceId,
        userId,
        action: "DELETED_COLUMN",
        entityTitle: column.title,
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

  emitToWorkspace(workspaceId, SOCKET_EVENTS.COLUMN_UPDATED, {
    action: "deleted",
    boardId,
    columnId,
  });
  emitToWorkspace(workspaceId, SOCKET_EVENTS.ACTIVITY_CREATED, activity);

  return {
    deletedColumnId: columnId,
    boardId,
  };
};

