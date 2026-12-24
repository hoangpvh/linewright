import { type Browser, expect, type Locator, type Page } from "@playwright/test";

const MAILBOX = process.env.MAILBOX_URL ?? "http://127.0.0.1:5645";

export async function mailsTo(email: string, subject: string): Promise<{ ID: string }[]> {
  const query = encodeURIComponent(`to:${email} subject:"${subject}"`);
  return (await (await fetch(`${MAILBOX}/api/v1/search?query=${query}`)).json()).messages;
}

/** Follows the link in the newest mail to an address, as a person would. */
export async function linkFromMail(email: string, subject: string): Promise<string> {
  const find = async () => (await mailsTo(email, subject))[0]?.ID;
  await expect.poll(find, { message: `"${subject}" to ${email}` }).toBeTruthy();
  const mail = await (await fetch(`${MAILBOX}/api/v1/message/${await find()}`)).json();
  return mail.Text.match(/https?:\/\/\S+/)[0];
}

export async function signUp(page: Page, name = "Test Visitor") {
  const { E2E_EMAIL, E2E_PASSWORD } = process.env;
  // No test can read a mail that a public address sends. There a person confirms one account beforehand.
  if (E2E_EMAIL && E2E_PASSWORD) return signIn(page, E2E_EMAIL, E2E_PASSWORD);
  const email = `visitor-${crypto.randomUUID()}@example.com`;
  const password = `pw-${crypto.randomUUID()}`;
  await page.goto("/sign-up");
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await page.goto(await linkFromMail(email, "Confirm your email"));
  await expect(page).toHaveURL(/\/workshops/);
  return { email, password };
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/workshops/);
  return { email, password };
}

/** Creates a workshop with the example product and returns the address of its office. */
export async function createExampleWorkshop(page: Page, name: string): Promise<string> {
  await page.getByLabel("Workshop name").fill(name);
  await page.getByRole("button", { name: "Create workshop" }).click();
  await page.getByRole("button", { name: "Load an example product" }).click();
  await expect(page.getByRole("link", { name: "Open live board" })).toBeVisible();
  return new URL(page.url()).pathname;
}

export async function releaseExampleOrder(page: Page, office: string, qty: number): Promise<string> {
  await page.goto(`${office}/orders/new`);
  await page.getByLabel("Product").selectOption({ index: 1 });
  await page.getByLabel("Line").selectOption({ index: 1 });
  await page.getByLabel("Quantity").fill(String(qty));
  await page.getByLabel("Due").fill("2030-01-31");
  await page.getByRole("button", { name: "Create draft" }).click();
  await page.getByRole("button", { name: "Release order" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Release order" }).click();
  await expect(page.getByRole("link", { name: "Print labels" }).first()).toBeVisible();
  return new URL(page.url()).pathname.split("/").at(-1)!;
}

/** Chooses a person at a station that nobody is signed in to. Without a name it is the first one of the list. */
export async function signInAtStation(station: Page, name?: string) {
  await station.getByRole("button", { name: "Choose your name" }).click();
  const person = station.getByRole("dialog").getByRole("listitem").getByRole("button", { name }).first();
  const chosen = (await person.textContent())!;
  await person.click();
  await expect(station.getByRole("banner").getByRole("button", { name: chosen })).toBeVisible();
}

export async function openDemo(page: Page): Promise<string> {
  await page.goto("/");
  await page.getByRole("button", { name: /demo/i }).first().click();
  await page.waitForURL(/\/w\//, { timeout: 60_000 });
  return new URL(page.url()).pathname;
}

const PUNCTUATION: Record<string, string> = { "-": "Minus", _: "Minus", ":": "Semicolon", ".": "Period" };

function physicalKey(character: string): string {
  if (/[A-Z]/.test(character)) return `Key${character}`;
  if (/\d/.test(character)) return `Digit${character}`;
  return PUNCTUATION[character] ?? character;
}

/**
 * Types like a USB scanner: a key every 5 ms, and Enter at the end. The time of each key is given, as hardware does.
 * Without it a busy computer would stretch the burst, and the station would take it for a person who types.
 */
export async function scan(page: Page, code: string) {
  const keyboard = await page.context().newCDPSession(page);
  const start = Date.now() / 1000;
  await Promise.all(
    [...code, "Enter"].flatMap((key, index) => {
      const press = {
        key,
        code: physicalKey(key),
        modifiers: /[A-Z:_]/.test(key) && key !== "Enter" ? 8 : 0,
        timestamp: start + index * 0.005,
      };
      return (["keyDown", "keyUp"] as const).map((type) =>
        keyboard.send("Input.dispatchKeyEvent", { type, ...press }),
      );
    }),
  );
  await keyboard.detach();
}

/** Reads a pairing code in the office and types it on another device that has no login. */
export async function pairDevice(
  browser: Browser,
  office: Page,
  connect: Locator,
  address = "",
): Promise<Page> {
  await connect.click();
  const dialog = office.getByRole("dialog");
  await dialog.getByRole("button", { name: "Show a code" }).click();
  const code = (await dialog.getByText(/^[A-Z0-9]{8}$/).textContent())!;
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const device = await context.newPage();
  await device.goto(`${address}/pair`);
  await device.getByLabel("Code").fill(code.toLowerCase());
  await device.getByRole("button", { name: "Connect" }).click();
  await expect(device).toHaveURL(/\/t\//);
  await office.keyboard.press("Escape");
  return device;
}

export const connectStation = (office: Page, station: string) =>
  office.getByRole("row", { name: new RegExp(station) }).getByRole("button", { name: "Connect" });
