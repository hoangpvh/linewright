import { execFileSync } from "node:child_process";
import { Client } from "pg";

const OWNER =
  process.env.TEST_DATABASE_OWNER_URL ?? "postgres://linewright_owner:owner@127.0.0.1:5643/linewright";
const DATABASE = process.env.TEST_DATABASE_NAME ?? "linewright_test";

export function databaseUrl(base: string, user?: { name: string; password: string }): string {
  const url = new URL(base);
  url.pathname = `/${DATABASE}`;
  if (user) Object.assign(url, { username: user.name, password: user.password });
  return url.toString();
}

export default async function setup() {
  const client = new Client({ connectionString: OWNER });
  await client.connect();
  await client.query(`drop database if exists ${DATABASE} with (force)`);
  await client.query(`create database ${DATABASE}`);
  await client.query(`alter database ${DATABASE} set synchronous_commit = off`);
  await client.end();

  process.env.DATABASE_URL = databaseUrl(OWNER, { name: "linewright_app", password: "app" });
  process.env.TEST_OWNER_URL = databaseUrl(OWNER);
  Object.assign(process.env, {
    APP_URL: "http://localhost:3400",
    APP_ENV: "test",
    AUTH_SECRET: "integration-tests-only-0123456789abcdef",
    SMTP_URL: "smtp://127.0.0.1:1",
    MAIL_FROM: "test@example.com",
    CONTACT_EMAIL: "test@example.com",
    LIVE_STREAMS_PER_MONTH: "40",
    MAILS_PER_DAY: "2",
    CRON_SECRET: "housekeeping-tests-only",
  });
  execFileSync("node", ["scripts/migrate.ts"], {
    env: { ...process.env, DATABASE_OWNER_URL: process.env.TEST_OWNER_URL, DATABASE_APP_PASSWORD: "app" },
    stdio: "inherit",
  });
}
