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
  TASK_COMMENTED: "task:commented",
  ACTIVITY_CREATED: "activity:created",
  ACTIVITY_DELETED: "activity_deleted",
  ACTIVITIES_CLEARED: "activities_cleared",
  AI_GENERATION_COMPLETED: "ai:generation_completed",
  PRESENCE_UPDATE: "presence:update",
  WORKSPACE_UPDATED: "workspace:updated",
  WORKSPACE_DELETED: "workspace_deleted",
  MEMBER_ROLE_UPDATED: "member:role_updated",
  MEMBER_REMOVED: "member:removed",
  SOCKET_ERROR: "socket:error",
} as const;

export type SocketEventName =
  (typeof SOCKET_EVENTS)[keyof typeof SOCKET_EVENTS];

export const getWorkspaceRoom = (workspaceId: string): string =>
  `workspace:${workspaceId}`;

