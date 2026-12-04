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
  });

  const adapter = new PrismaPg(pool);
  const client = new PrismaClient({
    adapter,
    log:
      env.NODE_ENV === "development"
        ? ["query", "warn", "error"]
        : ["warn", "error"],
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

