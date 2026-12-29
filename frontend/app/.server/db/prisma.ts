import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  storeOsPrisma?: PrismaClient;
};

export type DatabaseClient = PrismaClient;

export const prisma: DatabaseClient =
  globalForPrisma.storeOsPrisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.storeOsPrisma = prisma;
}
