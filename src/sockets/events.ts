export const SOCKET_EVENTS = {
  // Client -> Server
  WORKSPACE_JOIN: "workspace:join",
  WORKSPACE_LEAVE: "workspace:leave",

  // Server -> Client
  WORKSPACE_JOINED: "workspace:joined",
  WORKSPACE_LEFT: "workspace:left",
  BOARD_UPDATED: "board:updated",
  BOARD_REFRESHED: "board:refreshed",
  COLUMN_UPDATED: "column:updated",
  TASK_CREATED: "task:created",
  TASK_UPDATED: "task:updated",
  TASK_MOVED: "task:moved",
  TASK_DELETED: "task:deleted",
  ACTIVITY_CREATED: "activity:created",
  AI_GENERATION_COMPLETED: "ai:generation_completed",
  PRESENCE_UPDATE: "presence:update",
  MEMBER_ROLE_UPDATED: "member:role_updated",
  SOCKET_ERROR: "socket:error",
} as const;

export type SocketEventName =
  (typeof SOCKET_EVENTS)[keyof typeof SOCKET_EVENTS];

export const getWorkspaceRoom = (workspaceId: string): string =>
  `workspace:${workspaceId}`;

