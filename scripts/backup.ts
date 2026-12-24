import { writeFile } from "node:fs/promises";
import { Client } from "pg";
import { describeTables, runTool } from "./database-copy.ts";

/** Usage: node scripts/backup.ts <folder>. Writes database.dump and manifest.json from one consistent moment. */
const [folder] = process.argv.slice(2);
const source = process.env.DATABASE_OWNER_URL;
if (!folder || !source) throw new Error("Give a folder and set DATABASE_OWNER_URL");

const client = new Client({ connectionString: source });
await client.connect();
try {
  await client.query("begin transaction isolation level repeatable read read only");
  const { rows } = await client.query<{ snapshot: string }>("select pg_export_snapshot() as snapshot");
  const manifest = await describeTables(client);
  await runTool("pg_dump", source, [
    "--format=custom",
    "--no-owner",
    `--snapshot=${rows[0]!.snapshot}`,
    `--file=${folder}/database.dump`,
  ]);
  await writeFile(`${folder}/manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`);
  const total = Object.values(manifest).reduce((sum, table) => sum + table.rows, 0);
  console.log(`Saved ${Object.keys(manifest).length} tables with ${total} rows`);
} finally {
  await client.end();
}
