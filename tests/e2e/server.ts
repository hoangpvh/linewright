import { spawn, spawnSync } from "node:child_process";
import { cpSync } from "node:fs";
import { Client } from "pg";

/** Starts the build that is deployed, on an empty database of its own. */
process.loadEnvFile(".env");
const DATABASE = "linewright_e2e";

function onTestDatabase(address: string | undefined): string {
  const url = new URL(address!);
  url.pathname = `/${DATABASE}`;
  return url.toString();
}

const owner = new Client({ connectionString: process.env.DATABASE_OWNER_URL });
await owner.connect();
await owner.query(`drop database if exists ${DATABASE} with (force)`);
await owner.query(`create database ${DATABASE}`);
await owner.end();

const env = {
  ...process.env,
  APP_ENV: "test",
  STREAM_SECONDS: "20",
  DATABASE_URL: onTestDatabase(process.env.DATABASE_URL),
  DATABASE_OWNER_URL: onTestDatabase(process.env.DATABASE_OWNER_URL),
};
const migrated = spawnSync("node", ["scripts/migrate.ts"], { env, stdio: "inherit" });
if (migrated.status) process.exit(migrated.status);

cpSync("public", ".next/standalone/public", { recursive: true });
cpSync(".next/static", ".next/standalone/.next/static", { recursive: true });
const server = spawn("node", [".next/standalone/server.js"], { env, stdio: "inherit" });
server.on("exit", (code) => process.exit(code ?? 1));
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => server.kill(signal));
