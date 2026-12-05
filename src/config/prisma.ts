import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { Pool } from "pg";
import { env } from "./env";

const globalForPrisma = globalThis as unknown as {
  pgPool?: Pool;
  prisma?: PrismaClient;
};

const createPrismaClient = (): { pool: Pool; client: PrismaClient } => {
  const pool = new Pool({
    connectionString: env.DATABASE_URL,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
  });

  const adapter = new PrismaPg(pool);
  const client = new PrismaClient({
    adapter,
    log: ["warn", "error"],
  });

  return { pool, client };
};

const instance =
  globalForPrisma.prisma && globalForPrisma.pgPool
    ? { pool: globalForPrisma.pgPool, client: globalForPrisma.prisma }
    : createPrismaClient();

if (env.NODE_ENV !== "production") {
  globalForPrisma.pgPool = instance.pool;
  globalForPrisma.prisma = instance.client;
}

export const prisma = instance.client;

export const disconnectPrisma = async (): Promise<void> => {
  await prisma.$disconnect();
  await instance.pool.end();
};

