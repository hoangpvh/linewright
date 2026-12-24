/**
 * Usage: node scripts/smoke.ts <address> [release]. Waits for the release, then checks what every visitor needs.
 * BASIC_AUTH holds the "name:password" of a locked site.
 */
const [address, release] = process.argv.slice(2);
if (!address) throw new Error("Give the address to check");

const WAIT_MS = 120_000;
const login = process.env.BASIC_AUTH;
const asVisitor: Record<string, string> = login
  ? { authorization: `Basic ${Buffer.from(login).toString("base64")}` }
  : {};
const get = (path: string, headers = asVisitor) =>
  fetch(new URL(path, address), { headers, signal: AbortSignal.timeout(15_000) });

function check(what: string, passed: boolean): void {
  console.log(`${passed ? "ok  " : "FAIL"} ${what}`);
  if (!passed) process.exitCode = 1;
}

async function serves(expected: string | undefined): Promise<boolean> {
  try {
    const response = await get("/api/ready");
    const { ok, release: running } = (await response.json()) as { ok: boolean; release: string };
    return ok && (!expected || running === expected);
  } catch {
    return false;
  }
}

const until = Date.now() + WAIT_MS;
let ready = await serves(release);
while (!ready && Date.now() < until) {
  await new Promise((resolve) => setTimeout(resolve, 3000));
  ready = await serves(release);
}
check(`ready${release ? ` with release ${release}` : ""}`, ready);

for (const path of ["/", "/sign-up", "/sign-in", "/pair", "/privacy", "/terms", "/sw.js"]) {
  const response = await get(path);
  check(`${path} answers 200`, response.status === 200);
}
if (login) {
  check("the site is locked", (await get("/", {})).status === 401);
  check("accounts are locked", (await get("/api/auth/get-session", {})).status === 401);
}
const home = await get("/");
check("content security policy is set", Boolean(home.headers.get("content-security-policy")));
check("transport security is set", Boolean(home.headers.get("strict-transport-security")));
check("a stranger cannot open an office", (await get("/w/unknown")).url.includes("/sign-in"));
check("a stranger cannot read a station", (await get("/t/unknown/api/state")).status === 401);

const guess = () =>
  fetch(new URL("/api/auth/sign-in/email", address), {
    method: "POST",
    headers: { ...asVisitor, "content-type": "application/json", origin: new URL(address).origin },
    body: JSON.stringify({ email: "nobody@example.com", password: "a wrong password" }),
  });
let last = await guess();
for (let i = 0; i < 9 && last.status !== 429; i++) last = await guess();
check("guessing passwords is stopped", last.status === 429);
