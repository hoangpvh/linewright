import { DrizzleQueryError } from "drizzle-orm";
import { DatabaseError } from "pg";
import { expect, it } from "vitest";
import { withoutValues } from "@/server/db/query-error";

it("takes the values out of a failed query, but keeps the query and its cause", () => {
  const cause = Object.assign(new DatabaseError("duplicate key value", 0, "error"), {
    code: "23505",
    detail: "Key (email)=(lan@example.com) already exists.",
  });
  const query = 'insert into "user" (email, name) values ($1, $2)';
  const error = withoutValues(new DrizzleQueryError(query, ["lan@example.com", "Lan\nparams: x"], cause));
  const everything = JSON.stringify([error.message, error.stack, error, error.cause]);
  expect(everything).not.toContain("lan@example.com");
  expect(everything).not.toContain("Lan");
  expect(error.message).toBe(`Failed query: ${query}`);
  expect(error.stack).toContain("query-error.test.ts");
  expect(error.cause).toMatchObject({ message: "duplicate key value", code: "23505" });
});
