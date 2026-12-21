import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/index.js";

// Single long-lived PrismaClient for the life of the Node process — the
// standard pattern for a traditional server (as opposed to the per-request
// construction Workers/edge runtimes require, since there's no per-isolate
// churn here and reusing one connection pool avoids exhausting Postgres).
let client;

export function buildPrismaClient() {
  if (!client) {
    const poolMax = Number(process.env.DATABASE_POOL_MAX);
    const adapter = new PrismaPg({
      connectionString: process.env.DATABASE_URL,
      ...(Number.isSafeInteger(poolMax) && poolMax > 0 ? { max: poolMax } : {}),
    });
    client = new PrismaClient({ adapter });
  }
  return client;
}
