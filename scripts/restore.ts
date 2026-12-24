import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { describeTables, type Manifest, runTool } from "./database-copy.ts";

/**
 * Usage: node scripts/restore.ts <folder>. Restores into the empty database at DATABASE_OWNER_URL and compares
 * every table with the manifest. Afterwards `pnpm db:migrate` gives the app role its password.
 */
const [folder] = process.argv.slice(2);
const target = process.env.DATABASE_OWNER_URL;
if (!folder || !target) throw new Error("Give a folder and set DATABASE_OWNER_URL");

const client = new Client({ connectionString: target });
await client.connect();
try {
  const { rows: existing } = await client.query(
    "select 1 from pg_tables where schemaname = 'public' limit 1",
  );
  if (existing.length) throw new Error("The target database is not empty. Nothing was changed.");
  const { rows: role } = await client.query("select 1 from pg_roles where rolname = 'linewright_app'");
  if (!role.length) await client.query("create role linewright_app login nobypassrls");

  await runTool("pg_restore", target, [
    "--no-owner",
    "--exit-on-error",
    "--single-transaction",
    `--dbname=${new URL(target).pathname.slice(1)}`,
    `${folder}/database.dump`,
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
}
