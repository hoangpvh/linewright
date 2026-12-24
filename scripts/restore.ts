import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { Client } from "pg";
import { describeTables, type Manifest, runTool } from "./database-copy.ts";

/**
 * Usage: node scripts/restore.ts <folder>. Restores into the empty database at DATABASE_OWNER_URL and compares
 * every table with the manifest. Afterwards `pnpm db:migrate` gives the app role its password.
 */
const [folder] = process.argv.slice(2);
const target = process.env.DATABASE_OWNER_URL;
if (!folder || !target) throw new Error("Give a folder and set DATABASE_OWNER_URL");

/**
 * Lists what to restore. Hosts such as Neon set default privileges for roles of their own, which exist nowhere else
 * and may not be changed there, so only those of the owner are kept.
 */
async function contentsFor(owner: string, dump: string): Promise<string> {
  const { stdout } = await promisify(execFile)("pg_restore", ["--list", dump]);
  const isForeign = (line: string) => line.includes(" DEFAULT ACL ") && !line.endsWith(` ${owner}`);
  return stdout
    .split("\n")
    .filter((line) => !isForeign(line))
    .join("\n");
}

const dump = path.join(folder, "database.dump");
const notes = await mkdtemp(path.join(tmpdir(), "linewright-"));
const client = new Client({ connectionString: target });
await client.connect();
try {
  const { rows: existing } = await client.query(
    "select 1 from pg_tables where schemaname = 'public' limit 1",
  );
  if (existing.length) throw new Error("The target database is not empty. Nothing was changed.");
  const { rows: role } = await client.query("select 1 from pg_roles where rolname = 'linewright_app'");
  if (!role.length) await client.query("create role linewright_app login nobypassrls");

  const { rows: user } = await client.query<{ name: string }>("select current_user as name");
  const contents = path.join(notes, "contents");
  await writeFile(contents, await contentsFor(user[0]!.name, dump));
  await runTool("pg_restore", target, [
    "--no-owner",
    "--exit-on-error",
    "--single-transaction",
    `--use-list=${contents}`,
    `--dbname=${new URL(target).pathname.slice(1)}`,
    dump,
  ]);

  const expected = JSON.parse(await readFile(`${folder}/manifest.json`, "utf8")) as Manifest;
  const restored = await describeTables(client);
  const different = [...new Set([...Object.keys(expected), ...Object.keys(restored)])].filter(
    (table) => expected[table]?.hash !== restored[table]?.hash,
  );
  if (different.length) throw new Error(`These tables differ from the backup: ${different.join(", ")}`);
  console.log(`Restored ${Object.keys(restored).length} tables. Every row matches the backup.`);
} finally {
  await client.end();
  await rm(notes, { recursive: true });
}
