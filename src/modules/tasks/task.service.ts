import { Prisma, WorkspaceRole } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { emitToWorkspace, SOCKET_EVENTS } from "../../sockets";
import { AppError } from "../../utils";
import { TASK_INCLUDE } from "../boards/board.service";
import {
  CreateTaskCommentInput,
  CreateTaskInput,
  LogTimeInput,
  UpdateTaskInput,
} from "./task.schema";

const MAX_DEPENDENCY_DEPTH = 50;

const assertWorkspaceMember = async (
  userId: string,
  workspaceId: string,
  errorMessage = "You are not a member of this workspace"
): Promise<WorkspaceRole> => {
  const membership = await prisma.workspaceMember.findUnique({
    where: {
      userId_workspaceId: {
        userId,
        workspaceId,
      },
    },
    select: { role: true },
  });

  if (!membership) {
    throw AppError.forbidden(errorMessage);
  }

  return membership.role;
};

const assertValidAssignee = async (
  assigneeId: string,
  workspaceId: string
): Promise<void> => {
  const membership = await prisma.workspaceMember.findUnique({
    where: {
      userId_workspaceId: {
        userId: assigneeId,
        workspaceId,
      },
    },
    select: { id: true },
  });

  if (!membership) {
    throw AppError.badRequest(
      "Assignee must be a member of the task's workspace"
    );
  }
};

const assertValidDependency = async (
  blockedByTaskId: string,
  workspaceId: string,
  currentTaskId?: string
): Promise<void> => {
  if (currentTaskId && blockedByTaskId === currentTaskId) {
    throw AppError.badRequest("A task cannot be blocked by itself");
  }

  const blockingTask = await prisma.task.findUnique({
    where: { id: blockedByTaskId },
    select: {
      id: true,
      blockedByTaskId: true,
      column: {
        select: {
          board: {
            select: {
              workspaceId: true,
            },
          },
        },
      },
    },
  });

  if (!blockingTask) {
    throw AppError.badRequest("Referenced blocking task does not exist");
  }

  if (blockingTask.column.board.workspaceId !== workspaceId) {
    throw AppError.badRequest(
      "Blocking task must belong to the same workspace"
    );
  }

  // Detect circular dependency chains when updating an existing task
  if (currentTaskId) {
    const visited = new Set<string>([currentTaskId, blockingTask.id]);
    let nextBlockerId = blockingTask.blockedByTaskId;
    let depth = 0;

    while (nextBlockerId && depth < MAX_DEPENDENCY_DEPTH) {
      if (visited.has(nextBlockerId)) {
        throw AppError.badRequest(
          "Circular task dependency detected in blockedByTaskId chain"
        );
      }
      visited.add(nextBlockerId);

      const ancestor = await prisma.task.findUnique({
        where: { id: nextBlockerId },
        select: { blockedByTaskId: true },
      });

      nextBlockerId = ancestor?.blockedByTaskId ?? null;
      depth += 1;
    }
  }
};

export const createTask = async (userId: string, input: CreateTaskInput) => {
  const column = await prisma.column.findUnique({
    where: { id: input.columnId },
    select: {
      id: true,
      boardId: true,
      board: {
        select: {
          workspaceId: true,
        },
      },
    },
  });

  if (!column) {
    throw AppError.notFound("Target column not found");
  }

  const workspaceId = column.board.workspaceId;
  await assertWorkspaceMember(userId, workspaceId);

  if (input.assigneeId) {
    await assertValidAssignee(input.assigneeId, workspaceId);
  }

  if (input.blockedByTaskId) {
    await assertValidDependency(input.blockedByTaskId, workspaceId);
  }

  const { task, activity } = await prisma.$transaction(async (tx) => {
    const maxOrderResult = await tx.task.aggregate({
      where: { columnId: input.columnId },
      _max: { order: true },
    });

    const nextOrder = (maxOrderResult._max.order ?? -1) + 1;

    const createdTask = await tx.task.create({
      data: {
        title: input.title,
        description: input.description ?? null,
        priority: input.priority,
        estimatedHours: input.estimatedHours,
        dueDate: input.dueDate ?? null,
        order: nextOrder,
        columnId: input.columnId,
        assigneeId: input.assigneeId ?? null,
        isAiGenerated: input.isAiGenerated,
        blockedByTaskId: input.blockedByTaskId ?? null,
      },
      include: TASK_INCLUDE,
    });

    const createdActivity = await tx.activityLog.create({
      data: {
        workspaceId,
        userId,
        action: "CREATED_TASK",
        entityTitle: createdTask.title,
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

    return { task: createdTask, activity: createdActivity };
  });

  emitToWorkspace(workspaceId, SOCKET_EVENTS.TASK_CREATED, {
    boardId: column.boardId,
    workspaceId,
    task,
  });
  emitToWorkspace(workspaceId, SOCKET_EVENTS.ACTIVITY_CREATED, activity);

  return task;
};

export const updateTask = async (
  taskId: string,
  userId: string,
  input: UpdateTaskInput
) => {
  const existingTask = await prisma.task.findUnique({
    where: { id: taskId },
    select: {
      id: true,
      title: true,
      order: true,
      columnId: true,
      column: {
        select: {
          boardId: true,
          board: {
            select: {
              workspaceId: true,
            },
          },
        },
      },
    },
  });

  if (!existingTask) {
    throw AppError.notFound("Task not found");
  }

  const workspaceId = existingTask.column.board.workspaceId;
  await assertWorkspaceMember(userId, workspaceId);

  let targetBoardId = existingTask.column.boardId;
  const targetColumnId = input.columnId ?? existingTask.columnId;
  const isMovingColumn = targetColumnId !== existingTask.columnId;

  if (isMovingColumn) {
    const destinationColumn = await prisma.column.findUnique({
      where: { id: targetColumnId },
      select: {
        id: true,
        boardId: true,
        board: {
          select: {
            workspaceId: true,
          },
        },
      },
    });

    if (!destinationColumn) {
      throw AppError.notFound("Destination column not found");
    }

    if (destinationColumn.board.workspaceId !== workspaceId) {
      throw AppError.forbidden(
        "Cannot move a task to a column in another workspace"
      );
    }

    targetBoardId = destinationColumn.boardId;
  }

  if (input.assigneeId !== undefined && input.assigneeId !== null) {
    await assertValidAssignee(input.assigneeId, workspaceId);
  }

  if (input.blockedByTaskId !== undefined && input.blockedByTaskId !== null) {
    await assertValidDependency(input.blockedByTaskId, workspaceId, taskId);
  }

  const baseUpdateData: Prisma.TaskUncheckedUpdateInput = {
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.priority !== undefined ? { priority: input.priority } : {}),
    ...(input.estimatedHours !== undefined
      ? { estimatedHours: input.estimatedHours }
      : {}),
    ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
    ...(input.assigneeId !== undefined ? { assigneeId: input.assigneeId } : {}),
    ...(input.blockedByTaskId !== undefined
      ? { blockedByTaskId: input.blockedByTaskId }
      : {}),
  };

  const { task, activity } = await prisma.$transaction(async (tx) => {
    let nextOrder = existingTask.order;

    if (isMovingColumn) {
      // Close the gap left in the source column
      await tx.task.updateMany({
        where: {
          columnId: existingTask.columnId,
          order: { gt: existingTask.order },
        },
        data: {
          order: { decrement: 1 },
        },
      });

      const destinationCount = await tx.task.count({
        where: { columnId: targetColumnId },
      });

      nextOrder =
        input.order !== undefined
          ? Math.min(input.order, destinationCount)
          : destinationCount;

      // Make space at targetOrder in the destination column
      await tx.task.updateMany({
        where: {
          columnId: targetColumnId,
          order: { gte: nextOrder },
        },
        data: {
          order: { increment: 1 },
        },
      });
    } else if (input.order !== undefined && input.order !== existingTask.order) {
      const columnTaskCount = await tx.task.count({
        where: { columnId: existingTask.columnId },
      });

      nextOrder = Math.min(input.order, Math.max(0, columnTaskCount - 1));

      if (nextOrder < existingTask.order) {
        await tx.task.updateMany({
          where: {
            columnId: existingTask.columnId,
            id: { not: taskId },
            order: {
              gte: nextOrder,
              lt: existingTask.order,
            },
          },
          data: {
            order: { increment: 1 },
          },
        });
      } else if (nextOrder > existingTask.order) {
        await tx.task.updateMany({
          where: {
            columnId: existingTask.columnId,
            id: { not: taskId },
            order: {
              gt: existingTask.order,
              lte: nextOrder,
            },
          },
          data: {
            order: { decrement: 1 },
          },
        });
      }
    }

    const updatedTask = await tx.task.update({
      where: { id: taskId },
      data: {
        ...baseUpdateData,
        columnId: targetColumnId,
        order: nextOrder,
      },
      include: TASK_INCLUDE,
    });

    const action = isMovingColumn ? "MOVED_TASK" : "UPDATED_TASK";

    const createdActivity = await tx.activityLog.create({
      data: {
        workspaceId,
        userId,
        action,
        entityTitle: updatedTask.title,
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

    return { task: updatedTask, activity: createdActivity };
  });

  emitToWorkspace(workspaceId, SOCKET_EVENTS.TASK_UPDATED, {
    boardId: targetBoardId,
    workspaceId,
    previousColumnId: existingTask.columnId,
    task,
  });
  emitToWorkspace(workspaceId, SOCKET_EVENTS.ACTIVITY_CREATED, activity);

  return task;
};

export const deleteTask = async (taskId: string, userId: string) => {
  const existingTask = await prisma.task.findUnique({
    where: { id: taskId },
    select: {
      id: true,
      title: true,
      order: true,
      columnId: true,
      assigneeId: true,
      column: {
        select: {
          boardId: true,
          board: {
            select: {
              workspaceId: true,
            },
          },
        },
      },
    },
  });

  if (!existingTask) {
    throw AppError.notFound("Task not found");
  }

  const workspaceId = existingTask.column.board.workspaceId;
  const userRole = await assertWorkspaceMember(userId, workspaceId);

  const canDelete =
    userRole === WorkspaceRole.ADMIN ||
    userRole === WorkspaceRole.MANAGER ||
    existingTask.assigneeId === userId;

  if (!canDelete) {
    throw AppError.forbidden(
      "Only workspace ADMIN, MANAGER, or the task assignee can delete this task"
    );
  }

  const activity = await prisma.$transaction(async (tx) => {
    await tx.task.delete({
      where: { id: taskId },
    });

    await tx.task.updateMany({
      where: {
        columnId: existingTask.columnId,
        order: { gt: existingTask.order },
      },
      data: {
        order: { decrement: 1 },
      },
    });

    return tx.activityLog.create({
      data: {
        workspaceId,
        userId,
        action: "DELETED_TASK",
        entityTitle: existingTask.title,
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
  });

  emitToWorkspace(workspaceId, SOCKET_EVENTS.TASK_DELETED, {
    taskId,
    columnId: existingTask.columnId,
    boardId: existingTask.column.boardId,
    workspaceId,
  });
  emitToWorkspace(workspaceId, SOCKET_EVENTS.ACTIVITY_CREATED, activity);

  return {
    deletedTaskId: taskId,
    columnId: existingTask.columnId,
  };
};

export const logTaskTime = async (
  taskId: string,
  userId: string,
  input: LogTimeInput
) => {
  const existingTask = await prisma.task.findUnique({
    where: { id: taskId },
    select: {
      id: true,
      title: true,
      columnId: true,
      column: {
        select: {
          boardId: true,
          board: {
            select: {
              workspaceId: true,
            },
          },
        },
      },
    },
  });

  if (!existingTask) {
    throw AppError.notFound("Task not found");
  }

  const workspaceId = existingTask.column.board.workspaceId;
  await assertWorkspaceMember(userId, workspaceId);

  const roundedHours = Math.round(input.hours * 100) / 100;

  const { task, activity } = await prisma.$transaction(async (tx) => {
    const updatedTask = await tx.task.update({
      where: { id: taskId },
      data: {
        loggedHours: { increment: roundedHours },
      },
      include: TASK_INCLUDE,
    });

    const createdActivity = await tx.activityLog.create({
      data: {
        workspaceId,
        userId,
        action: "LOGGED_TIME",
        entityTitle: `+${roundedHours}h on ${updatedTask.title}`,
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

    return { task: updatedTask, activity: createdActivity };
  });

  emitToWorkspace(workspaceId, SOCKET_EVENTS.TASK_UPDATED, {
    boardId: existingTask.column.boardId,
    workspaceId,
    previousColumnId: existingTask.columnId,
    task,
  });
  emitToWorkspace(workspaceId, SOCKET_EVENTS.ACTIVITY_CREATED, activity);

  return task;
};

export const getTaskComments = async (taskId: string, userId: string) => {
  const existingTask = await prisma.task.findUnique({
    where: { id: taskId },
    select: {
      id: true,
      column: {
        select: {
          board: {
            select: {
              workspaceId: true,
            },
          },
        },
      },
    },
  });

  if (!existingTask) {
    throw AppError.notFound("Task not found");
  }

  await assertWorkspaceMember(userId, existingTask.column.board.workspaceId);

  return prisma.taskComment.findMany({
    where: { taskId },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      content: true,
      taskId: true,
      userId: true,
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
};

export const createTaskComment = async (
  taskId: string,
  userId: string,
  input: CreateTaskCommentInput
) => {
  const existingTask = await prisma.task.findUnique({
    where: { id: taskId },
    select: {
      id: true,
      title: true,
      column: {
        select: {
          boardId: true,
          board: {
            select: {
              workspaceId: true,
            },
          },
        },
      },
    },
  });

  if (!existingTask) {
    throw AppError.notFound("Task not found");
  }

  const workspaceId = existingTask.column.board.workspaceId;
  await assertWorkspaceMember(userId, workspaceId);

  const { comment, activity } = await prisma.$transaction(async (tx) => {
    const createdComment = await tx.taskComment.create({
      data: {
        content: input.content,
        taskId,
        userId,
      },
      select: {
        id: true,
        content: true,
        taskId: true,
        userId: true,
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

    const createdActivity = await tx.activityLog.create({
      data: {
        workspaceId,
        userId,
        action: "COMMENTED_TASK",
        entityTitle: existingTask.title,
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

    return { comment: createdComment, activity: createdActivity };
  });

  emitToWorkspace(workspaceId, SOCKET_EVENTS.TASK_COMMENTED, {
    workspaceId,
    boardId: existingTask.column.boardId,
    taskId,
    comment,
  });
  emitToWorkspace(workspaceId, SOCKET_EVENTS.ACTIVITY_CREATED, activity);

  return comment;
};

