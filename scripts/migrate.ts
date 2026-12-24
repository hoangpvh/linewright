import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client, escapeLiteral } from "pg";

const ownerUrl = process.env.DATABASE_OWNER_URL;
const appPassword = process.env.DATABASE_APP_PASSWORD;
if (!ownerUrl || !appPassword) throw new Error("DATABASE_OWNER_URL and DATABASE_APP_PASSWORD are required");

const client = new Client({ connectionString: ownerUrl });
await client.connect();
try {
  await client.query("select pg_advisory_lock(727001)");
  const { rowCount } = await client.query("select 1 from pg_roles where rolname = 'linewright_app'");
  await client.query(
    `${rowCount ? "alter" : "create"} role linewright_app login nobypassrls password ${escapeLiteral(appPassword)}`,
  );
  await migrate(drizzle(client), { migrationsFolder: "db/migrations" });
  console.log("Database is up to date");
} finally {
  await client.end();
}
