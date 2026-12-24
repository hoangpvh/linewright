import "server-only";
import { attachDatabasePool } from "@vercel/functions";
import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "../env";
import { withoutValues } from "./query-error";
import * as schema from "./schema";

type Database = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

const shared = globalThis as unknown as { linewrightPool?: Pool };

export function pool(): Pool {
  if (!shared.linewrightPool) {
    shared.linewrightPool = new Pool({
      connectionString: env().DATABASE_URL,
      max: 10,
      idleTimeoutMillis: 3_000,
      connectionTimeoutMillis: 10_000,
      // A process suspended in the middle of a transaction would keep its locks.
      idle_in_transaction_session_timeout: 60_000,
    });
    shared.linewrightPool.on("error", () => {});
    attachDatabasePool(shared.linewrightPool);
  }
  return shared.linewrightPool;
}

export function db(): Database {
  return drizzle(pool(), { schema, casing: "snake_case" });
}

async function transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    return await db().transaction(work);
  } catch (error) {
    throw withoutValues(error);
  }
}

/** Runs in a transaction that sees one workshop. Without it, row-level security hides every tenant row. */
export function inWorkspace<T>(workspaceId: string, work: (tx: Tx) => Promise<T>): Promise<T> {
  return transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.workspace_id', ${workspaceId}, true)`);
    return work(tx);
  });
}

/** Runs in a transaction that sees only the memberships of one signed-in person. */
export function asUser<T>(userId: string, work: (tx: Tx) => Promise<T>): Promise<T> {
  return transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
    return work(tx);
  });
}

export async function rows<T>(tx: Tx, query: ReturnType<typeof sql>): Promise<T[]> {
  const result = await tx.execute(query);
  return result.rows as T[];
}
