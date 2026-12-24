import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { createExampleWorkshop, linkFromMail, mailsTo, signUp } from "./helpers";

test("people get what their role allows, and lose it at once", async ({ page, browser }) => {
  await signUp(page, "Olivia Owner");
  const office = await createExampleWorkshop(page, "Radio Works");

  const link = await test.step("invite a line leader", async () => {
    await page.goto(`${office}/people`);
    await page.getByRole("button", { name: "Add person", exact: true }).click();
    await page.getByRole("dialog").getByLabel("Name").fill("Leo Leader");
    await page.getByRole("dialog").getByLabel("Role").selectOption({ label: "Line leader" });
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    await page
      .getByRole("row", { name: /Leo Leader/ })
      .getByRole("button", { name: "Invite" })
      .click();
    return page.getByLabel("Invitation link").inputValue();
  });

  const guest = await (await browser.newContext()).newPage();
  await test.step("join with an account of one's own", async () => {
    await signUp(guest, "Leo");
    await guest.goto(link);
    await expect(guest.getByRole("heading", { name: "Join Radio Works" })).toBeVisible();
    await guest.getByRole("button", { name: "Join the workshop" }).click();
    await expect(guest).toHaveURL(new RegExp(office));
  });

  await test.step("see only what a line leader may do", async () => {
    const menu = guest.getByRole("navigation", { name: "Workshop" });
    await expect(menu.getByRole("link", { name: "Repair" })).toBeVisible();
    await menu.getByRole("link", { name: "Settings" }).click();
    await expect(guest.getByRole("heading", { name: "Audit log" })).toBeVisible();
    await expect(guest.getByRole("button", { name: "Delete this workshop" })).toHaveCount(0);
    await expect(guest.getByRole("link", { name: "Download everything" })).toHaveCount(0);
    await guest.goto(`${office}/orders/new`);
    await expect(guest.getByRole("heading", { name: "There is nothing at this address" })).toBeVisible();
    expect((await guest.request.get(`${office}/settings/export`)).status()).toBe(404);
  });

  await test.step("the link works only once", async () => {
    const other = await (await browser.newContext()).newPage();
    await signUp(other);
    await other.goto(link);
    await expect(other.getByRole("heading", { name: "This invitation no longer works" })).toBeVisible();
    await other.goto(office);
    await expect(other.getByRole("heading", { name: "There is nothing at this address" })).toBeVisible();
  });

  await test.step("switching a person off closes the door behind them", async () => {
    await page.goto(`${office}/people`);
    await page
      .getByRole("row", { name: /Leo Leader/ })
      .getByRole("button", { name: "Edit" })
      .click();
    await page.getByRole("dialog").getByLabel("Active").uncheck();
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await guest.goto(office);
    await expect(guest.getByRole("heading", { name: "There is nothing at this address" })).toBeVisible();
  });
});

test("an owner takes the data along and deletes everything", async ({ page }) => {
  const { email, password } = await signUp(page, "Dana Done");
  const office = await createExampleWorkshop(page, "Short Lived Works");

  await test.step("download the workshop", async () => {
    await page.goto(`${office}/settings`);
    const waiting = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download everything" }).click();
    const data = JSON.parse(await readFile(await (await waiting).path(), "utf8"));
    expect(JSON.stringify(data)).toContain("PLUG-W1");
    expect(JSON.stringify(data)).not.toMatch(/token_?hash/i);
  });

  await test.step("delete the workshop only after typing its name", async () => {
    await page.getByRole("button", { name: "Delete this workshop" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(/Type Short Lived Works/).fill("Something else");
    await dialog.getByRole("button", { name: "Delete this workshop" }).click();
    await expect(dialog.locator("[aria-invalid=true]")).toBeVisible();
    await dialog.getByLabel(/Type Short Lived Works/).fill("Short Lived Works");
    await dialog.getByRole("button", { name: "Delete this workshop" }).click();
    await expect(page.getByRole("heading", { name: "Set up your first workshop" })).toBeVisible();
  });

  await test.step("delete the account", async () => {
    await page.goto("/account");
    await page.getByRole("button", { name: "Delete my account" }).click();
    await page.getByRole("dialog").getByLabel("Password").fill(password);
    await page.getByRole("dialog").getByRole("button", { name: "Delete my account" }).click();
    await expect(page.getByRole("heading", { name: "Your account is deleted" })).toBeVisible();
    await page.goto("/sign-in");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByText("The email or password is not right.")).toBeVisible();
  });
});

test("an address that was not confirmed gets a new mail at the next sign-in", async ({ page }) => {
  const email = `late-${crypto.randomUUID()}@example.com`;
  const password = `pw-${crypto.randomUUID()}`;
  await page.goto("/sign-up");
  await page.getByLabel("Your name").fill("Late Visitor");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect.poll(() => mailsTo(email, "Confirm your email")).toHaveLength(1);

  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.route("**/send-verification-email", (route) =>
    route.fulfill({ status: 503, json: { code: "MAILS_USED_UP" } }),
  );
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("No more emails can be sent today")).toBeVisible();

  await page.unroute("**/send-verification-email");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect.poll(() => mailsTo(email, "Confirm your email")).toHaveLength(2);
  await page.goto(await linkFromMail(email, "Confirm your email"));
  await expect(page).toHaveURL(/\/workshops/);
});

test("a forgotten password is replaced through a link in a mail", async ({ page }) => {
  const { email, password } = await signUp(page);
  await page.context().clearCookies();
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send the link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await page.goto(await linkFromMail(email, "Set a new password"));
  await page.getByLabel("New password").fill(`${password}-2`);
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.getByRole("heading", { name: "Password changed" })).toBeVisible();
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(`${password}-2`);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/workshops/);
});
