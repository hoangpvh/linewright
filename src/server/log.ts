import { withoutValues } from "./db/query-error";

type Fields = Record<string, unknown>;
type Reporter = (error: unknown, event: string, fields: Fields) => void;

let reporter: Reporter | null = null;

/** Set when the server starts, if error reporting is switched on. Every logged error is then reported as well. */
export function reportErrorsTo(target: Reporter): void {
  reporter = target;
}

function write(level: "info" | "warn" | "error", event: string, fields: Fields): void {
  const line = JSON.stringify({ at: new Date().toISOString(), level, event, ...fields });
  process[level === "error" ? "stderr" : "stdout"].write(`${line}\n`);
}

export const log = {
  info: (event: string, fields: Fields = {}) => write("info", event, fields),
  warn: (event: string, fields: Fields = {}) => write("warn", event, fields),
  error: (event: string, failure: unknown, fields: Fields = {}) => {
    const error = withoutValues(failure);
    write("error", event, {
      ...fields,
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });
    reporter?.(error, event, fields);
  },
};
