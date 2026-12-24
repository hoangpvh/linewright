import { type Browser, expect, type Page } from "@playwright/test";

const MAILBOX = process.env.MAILBOX_URL ?? "http://127.0.0.1:5645";

/** Follows the link in the newest mail to an address, as a person would. */
export async function linkFromMail(email: string): Promise<string> {
  const find = async () => {
    const query = encodeURIComponent(`to:${email}`);
    const list = await (await fetch(`${MAILBOX}/api/v1/search?query=${query}`)).json();
    return list.messages[0]?.ID as string | undefined;
  };
  await expect.poll(find, { message: `mail to ${email}` }).toBeTruthy();
  const mail = await (await fetch(`${MAILBOX}/api/v1/message/${await find()}`)).json();
  return mail.Text.match(/https?:\/\/\S+/)[0];
}

export async function signUp(page: Page, name = "Test Visitor") {
  const email = `visitor-${crypto.randomUUID()}@example.com`;
  const password = `pw-${crypto.randomUUID()}`;
  await page.goto("/sign-up");
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await page.goto(await linkFromMail(email));
  await expect(page).toHaveURL(/\/workshops/);
  return { email, password };
}

export async function openDemo(page: Page): Promise<string> {
  await page.goto("/");
  await page.getByRole("button", { name: /demo/i }).first().click();
  await page.waitForURL(/\/w\//, { timeout: 60_000 });
  return new URL(page.url()).pathname;
}

/** Types like a USB scanner: the keys arrive in one burst and Enter ends them. */
export async function scan(page: Page, code: string) {
  await Promise.all([...code, "Enter"].map((key) => page.keyboard.press(key)));
}

/** Reads a pairing code in the office and types it on another device that has no login. */
export async function pairDevice(browser: Browser, office: Page, buttonName: string, rowText: string) {
  await office
    .getByRole("row")
    .filter({ hasText: rowText })
    .getByRole("button", { name: buttonName })
    .click();
  const dialog = office.getByRole("dialog");
  await dialog.getByRole("button", { name: "Show a code" }).click();
  const code = (await dialog.getByText(/^[A-Z0-9]{8}$/).textContent())!;
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const device = await context.newPage();
  await device.goto("/pair");
  await device.getByLabel("Code").fill(code.toLowerCase());
  await device.getByRole("button", { name: "Connect" }).click();
  await expect(device).toHaveURL(/\/t\//);
  await office.keyboard.press("Escape");
  return device;
}
