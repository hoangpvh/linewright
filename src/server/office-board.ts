import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import type { Access } from "./access";
import { inAccess } from "./access";
import { line } from "./db/schema";

export async function lineByCode(access: Access, code: string): Promise<string | null> {
  const [found] = await inAccess(access, (tx) =>
    tx
      .select({ id: line.id })
      .from(line)
      .where(and(eq(line.code, code), isNull(line.archivedAt))),
  );
  return found?.id ?? null;
}
