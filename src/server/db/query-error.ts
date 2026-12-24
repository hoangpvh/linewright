import { DrizzleQueryError } from "drizzle-orm";
import { DatabaseError } from "pg";

const VALUES = /\nparams: [\s\S]*$/;

/** A failed query carries the values it ran with, such as names and email addresses. Logs must not show them. */
export function withoutValues<T>(error: T): T {
  for (let part: unknown = error; part instanceof Error; part = part.cause) {
    if (part instanceof DrizzleQueryError) {
      const [before, after] = [part.message, part.message.replace(VALUES, "")];
      part.message = after;
      part.stack = part.stack?.replace(before, () => after);
      part.params = [];
    }
    if (part instanceof DatabaseError) part.detail = undefined;
  }
  return error;
}
