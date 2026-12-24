import { spawn } from "node:child_process";
import { type ClientBase, escapeIdentifier } from "pg";

/** Rows and content of every table, so that a restored copy can be compared with its source exactly. */
export type Manifest = Record<string, { rows: number; hash: string }>;

export async function describeTables(client: ClientBase): Promise<Manifest> {
  await client.query("set datestyle = 'ISO'; set timezone = 'UTC'; set extra_float_digits = 3");
  const { rows: tables } = await client.query<{ name: string }>(
    "select table_name as name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1",
  );
  const manifest: Manifest = {};
  for (const { name } of tables) {
    const { rows } = await client.query<{ rows: number; hash: string }>(
      `select count(*)::int as rows, md5(coalesce(string_agg(md5(t::text), '' order by md5(t::text)), '')) as hash
       from public.${escapeIdentifier(name)} t`,
    );
    manifest[name] = rows[0]!;
  }
  return manifest;
}

/** Runs a PostgreSQL client program. The address goes through the environment, never through the process list. */
export function runTool(program: string, address: string, args: string[]): Promise<void> {
  const url = new URL(address);
  const connection = {
    PGHOST: url.hostname,
    PGPORT: url.port || "5432",
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: url.pathname.slice(1),
    PGSSLMODE: url.searchParams.get("sslmode") ?? "prefer",
  };
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, { env: { ...process.env, ...connection }, stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${program} ended with ${code}`))));
  });
}
