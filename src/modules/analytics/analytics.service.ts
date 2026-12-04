import { TaskPriority } from "@prisma/client";
import { prisma } from "../../config/prisma";

const PRIORITY_ORDER: TaskPriority[] = [
  TaskPriority.LOW,
  TaskPriority.MEDIUM,
  TaskPriority.HIGH,
  TaskPriority.URGENT,
];

const isDoneColumn = (title: string): boolean =>
  title.trim().toLowerCase() === "done";

export interface MemberWorkloadMetric {
  userId: string;
  name: string;
  avatarUrl: string | null;
  totalTasks: number;
  completedTasks: number;
  totalEstimatedHours: number;
}

export interface OverdueTaskItem {
  id: string;
  title: string;
  priority: TaskPriority;
  estimatedHours: number;
  dueDate: Date;
  columnId: string;
  columnTitle: string;
  boardId: string;
  boardTitle: string;
  assignee: {
    id: string;
    name: string;
    email: string;
    avatarUrl: string | null;
  } | null;
}

export const getWorkspaceAnalytics = async (workspaceId: string) => {
  const [members, boards] = await Promise.all([
    prisma.workspaceMember.findMany({
      where: { workspaceId },
      orderBy: { joinedAt: "asc" },
      select: {
        user: {
          select: {
            id: true,
            name: true,
            avatarUrl: true,
          },
        },
      },
    }),
    prisma.board.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        title: true,
        columns: {
          orderBy: { order: "asc" },
          select: {
            id: true,
            title: true,
            tasks: {
              select: {
                id: true,
                title: true,
                priority: true,
                estimatedHours: true,
                dueDate: true,
                assigneeId: true,
                assignee: {
                  select: {
                    id: true,
                    name: true,
                    email: true,
                    avatarUrl: true,
                  },
                },
              },
            },
          },
        },
      },
    }),
  ]);

  const now = new Date();

  const statusCountMap = new Map<string, number>();
  const priorityCountMap = new Map<TaskPriority, number>(
    PRIORITY_ORDER.map((priority) => [priority, 0])
  );
  const memberWorkloadMap = new Map<string, MemberWorkloadMetric>(
    members.map((member) => [
      member.user.id,
      {
        userId: member.user.id,
        name: member.user.name,
        avatarUrl: member.user.avatarUrl,
        totalTasks: 0,
        completedTasks: 0,
        totalEstimatedHours: 0,
      },
    ])
  );

  const overdueTasks: OverdueTaskItem[] = [];
  let totalTasks = 0;
  let completedTasks = 0;

  for (const board of boards) {
    for (const column of board.columns) {
      const statusKey = column.title.trim();
      const taskCount = column.tasks.length;
      statusCountMap.set(statusKey, (statusCountMap.get(statusKey) ?? 0) + taskCount);

      const columnIsDone = isDoneColumn(column.title);

      for (const task of column.tasks) {
        totalTasks += 1;
        if (columnIsDone) {
          completedTasks += 1;
        }

        priorityCountMap.set(
          task.priority,
          (priorityCountMap.get(task.priority) ?? 0) + 1
        );

        if (task.assigneeId) {
          const memberMetric = memberWorkloadMap.get(task.assigneeId);
          if (memberMetric) {
            memberMetric.totalTasks += 1;
            if (columnIsDone) {
              memberMetric.completedTasks += 1;
            }
            memberMetric.totalEstimatedHours =
              Math.round(
                (memberMetric.totalEstimatedHours + task.estimatedHours) * 10
              ) / 10;
          }
        }

        if (!columnIsDone && task.dueDate && task.dueDate < now) {
          overdueTasks.push({
            id: task.id,
            title: task.title,
            priority: task.priority,
            estimatedHours: task.estimatedHours,
            dueDate: task.dueDate,
            columnId: column.id,
            columnTitle: column.title,
            boardId: board.id,
            boardTitle: board.title,
            assignee: task.assignee,
          });
        }
      }
    }
  }

  overdueTasks.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());

  const tasksByStatus = Array.from(statusCountMap.entries()).map(
    ([status, count]) => ({
      status,
      count,
    })
  );

  const tasksByPriority = PRIORITY_ORDER.map((priority) => ({
    priority,
    count: priorityCountMap.get(priority) ?? 0,
  }));

  const memberWorkload = Array.from(memberWorkloadMap.values());
  const completionRate =
    totalTasks > 0
      ? Math.round((completedTasks / totalTasks) * 1000) / 10
      : 0;

  return {
    workspaceId,
    summary: {
      totalTasks,
      completedTasks,
      activeTasks: totalTasks - completedTasks,
      overdueCount: overdueTasks.length,
      completionRate,
    },
    tasksByStatus,
    tasksByPriority,
    memberWorkload,
    overdueTasks,
  };
};

