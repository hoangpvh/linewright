import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { Client } from "pg";
import { appAddress, assertOwnerAddress } from "./database-address.ts";

/**
 * Usage: node scripts/connect.ts <staging|production>. Asks the owner for the addresses and keys of one environment
 * and stores them at Vercel and GitHub. Nothing is written to this computer. Running it again replaces everything
 * and signs everybody out with the next release.
 */
const VERCEL = ["dlx", "vercel@69.10.0"];
const PROJECTS = { staging: "linewright-staging", production: "linewright" };

const environment = process.argv[2] as keyof typeof PROJECTS;
const project = PROJECTS[environment];
if (!project) throw new Error("Say which environment: staging or production");

function run(command: string, args: string[], input = ""): string {
  const { status, stdout, stderr } = spawnSync(command, args, { input, encoding: "utf8" });
  if (status !== 0) throw new Error(`${command} ${args.slice(0, 5).join(" ")} failed\n${stderr}`);
  return stdout;
}

let hidden = false;
const screen = new Writable({
  write(text, _encoding, done) {
    if (!hidden) process.stdout.write(text);
    done();
  },
});
const terminal = createInterface({ input: process.stdin, output: screen, terminal: true });
const ask = async (question: string) => (await terminal.question(`${question}: `)).trim();

async function askHidden(question: string): Promise<string> {
  process.stdout.write(`${question} (not shown): `);
  hidden = true;
  const answer = await terminal.question("");
  hidden = false;
  console.log();
  return answer.trim();
}

async function linkedProject(): Promise<{ projectId: string; orgId: string }> {
  const folder = await mkdtemp(path.join(tmpdir(), "linewright-"));
  try {
    run("pnpm", [...VERCEL, "link", "--yes", "--project", project, "--cwd", folder]);
    return JSON.parse(await readFile(path.join(folder, ".vercel/project.json"), "utf8"));
  } finally {
    await rm(folder, { recursive: true });
  }
}

async function checkDatabase(address: string): Promise<void> {
  const client = new Client({ connectionString: address });
  await client.connect();
  const { rows } = await client.query<{ version: number }>(
    "select current_setting('server_version_num')::int as version",
  );
  await client.end();
  if (rows[0]!.version < 180_000) throw new Error("The database must be PostgreSQL 18 or newer");
}

function createGitHubEnvironment(name: string, askBeforeRelease: boolean): void {
  const place = `repos/{owner}/{repo}/environments/${name}`;
  const owner = Number(run("gh", ["api", "user", "--jq", ".id"]));
  const rules = {
    reviewers: askBeforeRelease ? [{ type: "User", id: owner }] : [],
    deployment_branch_policy: { protected_branches: false, custom_branch_policies: true },
  };
  run("gh", ["api", "--method", "PUT", place, "--input", "-"], JSON.stringify(rules));
  const policies = `${place}/deployment-branch-policies`;
  if (!run("gh", ["api", policies, "--jq", ".branch_policies[].name"]).includes("main"))
    run("gh", ["api", "--method", "POST", policies, "--input", "-"], JSON.stringify({ name: "main" }));
}

const secret = (place: string, name: string, value: string) =>
  run("gh", ["secret", "set", name, "--env", place], value);
const variable = (name: string, value: string, place?: string) =>
  run("gh", ["variable", "set", name, "--body", value, ...(place ? ["--env", place] : [])]);
const appSetting = (name: string, value: string) =>
  run(
    "pnpm",
    [
      ...VERCEL,
      "env",
      "add",
      name,
      "--environment",
      "production",
      "--project",
      project,
      "--sensitive",
      "--force",
      "--yes",
    ],
    value,
  );

console.log(`Connecting ${environment}: Vercel project ${project}`);
const appUrl = new URL(await ask("Public address, with https://")).origin;
const ownerAddress = await askHidden("Neon: direct address of the database");
assertOwnerAddress(ownerAddress);
await checkDatabase(ownerAddress);
console.log("The database answers.");
const mailKey = await askHidden("Resend: key");
const mailFrom = await ask("Sender, such as Linewright <no-reply@mail.example.com>");
const contact = await ask("Contact address for the privacy policy");
const sentry = await ask("Sentry: DSN, or nothing");
const backupKey = environment === "production" ? await ask("Public backup key, starting with age1") : "";
const vercelToken = await askHidden(`Vercel: token for the project ${project} only`);
terminal.close();

const appPassword = randomBytes(24).toString("hex");
const { projectId, orgId } = await linkedProject();

const settings = {
  APP_URL: appUrl,
  DATABASE_URL: appAddress(ownerAddress, appPassword),
  AUTH_SECRET: randomBytes(32).toString("base64"),
  CRON_SECRET: randomBytes(24).toString("hex"),
  SMTP_URL: `smtps://resend:${encodeURIComponent(mailKey)}@smtp.resend.com:465`,
  MAIL_FROM: mailFrom,
  CONTACT_EMAIL: contact,
  ...(sentry && { SENTRY_DSN: sentry }),
};
for (const [name, value] of Object.entries(settings)) {
  appSetting(name, value);
  console.log(`Vercel: ${name}`);
}

createGitHubEnvironment(environment, environment === "production");
secret(environment, "DATABASE_OWNER_URL", ownerAddress);
secret(environment, "DATABASE_APP_PASSWORD", appPassword);
secret(environment, "VERCEL_TOKEN", vercelToken);
variable("APP_URL", appUrl, environment);
variable("VERCEL_ORG_ID", orgId, environment);
variable("VERCEL_PROJECT_ID", projectId, environment);
console.log(`GitHub: environment ${environment}`);

if (environment === "production") {
  createGitHubEnvironment("backup", false);
  secret("backup", "DATABASE_OWNER_URL", ownerAddress);
  variable("BACKUP_PUBLIC_KEY", backupKey);
  console.log("GitHub: environment backup");
}
console.log("Done. The next release uses these settings.");
