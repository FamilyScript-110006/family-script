import { PrismaClient } from "@prisma/client";

import { env } from "./env";

// A2: Construct Prisma through one singleton so hot reloads do not create extra database connections.
const prismaClientSingleton = () => {
  return new PrismaClient({
    log:
      env.NODE_ENV === "production"
        ? ["warn", "error"]
        : ["query", "warn", "error"],
  });
};

const globalForPrisma = globalThis as typeof globalThis & {
  prisma?: ReturnType<typeof prismaClientSingleton>;
};

// Hot reload can retain a client created before the tree connection model existed.
const cached = globalForPrisma.prisma;
const prisma = cached?.treeConnection ? cached : prismaClientSingleton();

if (env.NODE_ENV !== "production") {
  if (cached && cached !== prisma) void cached.$disconnect();
  globalForPrisma.prisma = prisma;
}

export { prisma };
