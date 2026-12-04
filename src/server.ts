import http from "http";
import { app } from "./app";
import { disconnectPrisma, env } from "./config";
import { closeSocket, initializeSocket } from "./sockets";

const httpServer = http.createServer(app);
initializeSocket(httpServer);

let isShuttingDown = false;

const shutdown = async (signal: string, exitCode = 0): Promise<void> => {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  console.log(`[Server] Received ${signal}. Starting graceful shutdown...`);

  const forceExitTimer = setTimeout(() => {
    console.error("[Server] Graceful shutdown timed out. Forcing exit.");
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  try {
    await closeSocket();

    await new Promise<void>((resolve, reject) => {
      httpServer.close((err) => {
        if (err) {
          reject(err);
          return;
        }
        resolve();
      });
    });

    await disconnectPrisma();
    console.log("[Server] Shutdown complete.");
    process.exit(exitCode);
  } catch (error) {
    console.error("[Server] Error during shutdown:", error);
    process.exit(1);
  }
};

process.on("SIGINT", () => {
  void shutdown("SIGINT", 0);
});

process.on("SIGTERM", () => {
  void shutdown("SIGTERM", 0);
});

process.on("unhandledRejection", (reason: unknown) => {
  console.error("[Process] Unhandled Promise Rejection:", reason);
  void shutdown("unhandledRejection", 1);
});

process.on("uncaughtException", (error: Error) => {
  console.error("[Process] Uncaught Exception:", error);
  void shutdown("uncaughtException", 1);
});

httpServer.listen(env.PORT, () => {
  console.log(
    `[Server] NexusAI backend running on port ${env.PORT} (${env.NODE_ENV})`
  );
  console.log(`[Server] Health check: http://localhost:${env.PORT}/api/health`);
});

