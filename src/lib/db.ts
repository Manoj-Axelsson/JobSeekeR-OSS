import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function getDatabaseUrl(): string {
  let url =
    process.env.DATABASE_URL ||
    process.env.PROD_DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.LOCAL_DATABASE_URL;

  if (!url) {
    throw new Error(
      "FATAL: PostgreSQL DATABASE_URL environment variable is required. SQLite has been retired from active use."
    );
  }

  // Ensure PostgreSQL connections have adequate connect_timeout and strip parameters incompatible with Prisma Engine
  if (url.startsWith("postgres://") || url.startsWith("postgresql://")) {
    // Strip channel_binding parameter as Prisma Query Engine does not support SCRAM channel_binding over TLS
    url = url.replace(/([?&])channel_binding=[^&]*&?/g, "$1").replace(/[?&]$/, "");

    if (!url.includes("connect_timeout=")) {
      const separator = url.includes("?") ? "&" : "?";
      url = `${url}${separator}connect_timeout=30`;
    }
  } else {
    throw new Error(
      "FATAL: Invalid database protocol. PostgreSQL is the sole supported active database engine."
    );
  }

  return url;
}

const dbUrl = getDatabaseUrl();

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasources: {
      db: {
        url: dbUrl,
      },
    },
    log: process.env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
