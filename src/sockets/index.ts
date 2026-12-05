import { Server as HttpServer } from "http";
import { Server, Socket } from "socket.io";
import { env } from "../config/env";
import { prisma } from "../config/prisma";
import { AuthenticatedUser } from "../types/express";
import { verifyAccessToken } from "../utils";
import {
  getWorkspaceRoom,
  SOCKET_EVENTS,
  SocketEventName,
} from "./events";

interface SocketData {
  user: AuthenticatedUser;
}

interface WorkspaceAck {
  success: boolean;
  workspaceId?: string;
  onlineUserIds?: string[];
  error?: string;
}

let ioInstance: Server | null = null;

// Active presence state:
// - workspaceOnlineUsers: Map<workspaceId, Set<userId>>
// - workspaceUserSockets: Map<workspaceId, Map<userId, Set<socketId>>> (handles multi-tab safely)
// - socketWorkspaces: Map<socketId, Set<workspaceId>> (O(1) disconnect cleanup)
const workspaceOnlineUsers = new Map<string, Set<string>>();
const workspaceUserSockets = new Map<string, Map<string, Set<string>>>();
const socketWorkspaces = new Map<string, Set<string>>();

const getOnlineUserIds = (workspaceId: string): string[] => {
  const users = workspaceOnlineUsers.get(workspaceId);
  return users ? Array.from(users) : [];
};

const addPresence = (
  workspaceId: string,
  userId: string,
  socketId: string
): string[] => {
  let userSocketMap = workspaceUserSockets.get(workspaceId);
  if (!userSocketMap) {
    userSocketMap = new Map<string, Set<string>>();
    workspaceUserSockets.set(workspaceId, userSocketMap);
  }

  let socketsForUser = userSocketMap.get(userId);
  if (!socketsForUser) {
    socketsForUser = new Set<string>();
    userSocketMap.set(userId, socketsForUser);
  }
  socketsForUser.add(socketId);

  let onlineUsers = workspaceOnlineUsers.get(workspaceId);
  if (!onlineUsers) {
    onlineUsers = new Set<string>();
    workspaceOnlineUsers.set(workspaceId, onlineUsers);
  }
  onlineUsers.add(userId);

  let joinedWorkspaces = socketWorkspaces.get(socketId);
  if (!joinedWorkspaces) {
    joinedWorkspaces = new Set<string>();
    socketWorkspaces.set(socketId, joinedWorkspaces);
  }
  joinedWorkspaces.add(workspaceId);

  return Array.from(onlineUsers);
};

const removePresence = (
  workspaceId: string,
  userId: string,
  socketId: string
): string[] => {
  const userSocketMap = workspaceUserSockets.get(workspaceId);
  if (userSocketMap) {
    const socketsForUser = userSocketMap.get(userId);
    if (socketsForUser) {
      socketsForUser.delete(socketId);
      if (socketsForUser.size === 0) {
        userSocketMap.delete(userId);
        const onlineUsers = workspaceOnlineUsers.get(workspaceId);
        if (onlineUsers) {
          onlineUsers.delete(userId);
          if (onlineUsers.size === 0) {
            workspaceOnlineUsers.delete(workspaceId);
          }
        }
      }
    }
    if (userSocketMap.size === 0) {
      workspaceUserSockets.delete(workspaceId);
    }
  }

  const joinedWorkspaces = socketWorkspaces.get(socketId);
  if (joinedWorkspaces) {
    joinedWorkspaces.delete(workspaceId);
    if (joinedWorkspaces.size === 0) {
      socketWorkspaces.delete(socketId);
    }
  }

  return getOnlineUserIds(workspaceId);
};

const broadcastPresence = (workspaceId: string): void => {
  const onlineUserIds = getOnlineUserIds(workspaceId);
  emitToWorkspace(workspaceId, SOCKET_EVENTS.PRESENCE_UPDATE, {
    workspaceId,
    onlineUserIds,
  });
};

const extractWorkspaceIdPayload = (payload: unknown): string | undefined => {
  if (typeof payload === "string" && payload.trim().length > 0) {
    return payload.trim();
  }

  if (
    typeof payload === "object" &&
    payload !== null &&
    "workspaceId" in payload &&
    typeof (payload as { workspaceId?: unknown }).workspaceId === "string"
  ) {
    const id = (payload as { workspaceId: string }).workspaceId.trim();
    return id.length > 0 ? id : undefined;
  }

  return undefined;
};

const extractSocketToken = (socket: Socket): string | undefined => {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === "string" && authToken.trim().length > 0) {
    return authToken.startsWith("Bearer ")
      ? authToken.slice(7).trim()
      : authToken.trim();
  }

  const authHeader = socket.handshake.headers.authorization;
  if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }

  return undefined;
};

export const initializeSocket = (httpServer: HttpServer): Server => {
  const allowedOrigins = Array.from(
    new Set([
      "http://localhost:3000",
      "http://127.0.0.1:3000",
      ...env.CLIENT_URL.split(",")
        .map((origin) => origin.trim().replace(/\/+$/, ""))
        .filter(Boolean),
    ])
  );

  const io = new Server(httpServer, {
    cors: {
      origin: allowedOrigins,
      credentials: true,
      methods: ["GET", "POST"],
    },
    pingTimeout: 60000,
    pingInterval: 25000,
  });

  // Authenticate every incoming socket connection via JWT
  io.use(async (socket, next) => {
    try {
      const token = extractSocketToken(socket);
      if (!token) {
        return next(new Error("Authentication token required"));
      }

      const payload = verifyAccessToken(token);
      const user = await prisma.user.findUnique({
        where: { id: payload.sub },
        select: { id: true, email: true, name: true },
      });

      if (!user) {
        return next(new Error("User account no longer exists"));
      }

      (socket.data as SocketData).user = user;
      return next();
    } catch {
      return next(new Error("Invalid or expired authentication token"));
    }
  });

  io.on("connection", (socket: Socket) => {
    const { user } = socket.data as SocketData;

    if (env.NODE_ENV === "development") {
      console.log(`[Socket] Connected: ${socket.id} (user: ${user.id})`);
    }

    socket.on(
      SOCKET_EVENTS.WORKSPACE_JOIN,
      async (
        payload: unknown,
        ack?: (response: WorkspaceAck) => void
      ) => {
        try {
          const workspaceId = extractWorkspaceIdPayload(payload);
          if (!workspaceId) {
            const error = "Invalid workspaceId";
            ack?.({ success: false, error });
            socket.emit(SOCKET_EVENTS.SOCKET_ERROR, { message: error });
            return;
          }

          const membership = await prisma.workspaceMember.findUnique({
            where: {
              userId_workspaceId: {
                userId: user.id,
                workspaceId,
              },
            },
            select: { id: true },
          });

          if (!membership) {
            const error = "Forbidden: you are not a member of this workspace";
            ack?.({ success: false, error });
            socket.emit(SOCKET_EVENTS.SOCKET_ERROR, { message: error });
            return;
          }

          const room = getWorkspaceRoom(workspaceId);
          await socket.join(room);

          const onlineUserIds = addPresence(workspaceId, user.id, socket.id);

          ack?.({ success: true, workspaceId, onlineUserIds });
          socket.emit(SOCKET_EVENTS.WORKSPACE_JOINED, {
            workspaceId,
            onlineUserIds,
          });
          broadcastPresence(workspaceId);
        } catch (err) {
          console.error("[Socket] Failed to join workspace room:", err);
          const error = "Failed to join workspace room";
          ack?.({ success: false, error });
          socket.emit(SOCKET_EVENTS.SOCKET_ERROR, { message: error });
        }
      }
    );

    socket.on(
      SOCKET_EVENTS.WORKSPACE_LEAVE,
      async (
        payload: unknown,
        ack?: (response: WorkspaceAck) => void
      ) => {
        const workspaceId = extractWorkspaceIdPayload(payload);
        if (!workspaceId) {
          ack?.({ success: false, error: "Invalid workspaceId" });
          return;
        }

        const room = getWorkspaceRoom(workspaceId);
        await socket.leave(room);

        const onlineUserIds = removePresence(workspaceId, user.id, socket.id);

        ack?.({ success: true, workspaceId, onlineUserIds });
        socket.emit(SOCKET_EVENTS.WORKSPACE_LEFT, { workspaceId });
        broadcastPresence(workspaceId);
      }
    );

    socket.on("disconnect", (reason) => {
      const joined = socketWorkspaces.get(socket.id);
      if (joined && joined.size > 0) {
        const affectedWorkspaceIds = Array.from(joined);
        for (const workspaceId of affectedWorkspaceIds) {
          removePresence(workspaceId, user.id, socket.id);
          broadcastPresence(workspaceId);
        }
      }

      if (env.NODE_ENV === "development") {
        console.log(
          `[Socket] Disconnected: ${socket.id} (user: ${user.id}, reason: ${reason})`
        );
      }
    });
  });

  ioInstance = io;
  return io;
};

export const getIO = (): Server => {
  if (!ioInstance) {
    throw new Error("Socket.io server has not been initialized");
  }
  return ioInstance;
};

export const emitToWorkspace = <T>(
  workspaceId: string,
  event: SocketEventName,
  payload: T
): void => {
  if (!ioInstance) {
    return;
  }
  ioInstance.to(getWorkspaceRoom(workspaceId)).emit(event, payload);
};

export const closeSocket = async (): Promise<void> => {
  workspaceOnlineUsers.clear();
  workspaceUserSockets.clear();
  socketWorkspaces.clear();

  if (!ioInstance) {
    return;
  }

  await new Promise<void>((resolve) => {
    ioInstance?.close(() => resolve());
  });
  ioInstance = null;
};

export { SOCKET_EVENTS, getWorkspaceRoom } from "./events";
