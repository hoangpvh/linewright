import { expect, test } from "@playwright/test";
import { scan, signUp } from "./helpers";

test("a station without a network opens again, keeps scanning and delivers in order", async ({
  page,
  context,
}) => {
  await signUp(page);
  await page.getByLabel("Workshop name").fill("Smart Plug Works");
  await page.getByRole("button", { name: "Create workshop" }).click();
  await page.getByRole("button", { name: "Load an example product" }).click();
  await expect(page.getByText("L1").first()).toBeVisible();
  const office = new URL(page.url()).pathname;

  await page.goto(`${office}/orders/new`);
  await page.getByLabel("Product").selectOption({ index: 1 });
  await page.getByLabel("Line").selectOption({ index: 1 });
  await page.getByLabel("Quantity").fill("5");
  await page.getByLabel("Due").fill("2030-01-31");
  await page.getByRole("button", { name: "Create draft" }).click();
  await page.getByRole("button", { name: "Release order" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Release order" }).click();
  await expect(page.getByRole("link", { name: "Print labels" }).first()).toBeVisible();
  const order = new URL(page.url()).pathname.split("/").at(-1)!;
  const unit = (n: number) => `${order}-000${n}`;

  await page.goto(`${office}/lots`);
  const lots = await page.locator("main tbody td:first-child").allTextContents();

  await page.goto(`${office}/floor`);
  await page.getByRole("row", { name: /ASM-1/ }).getByRole("button", { name: "Connect" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Use this device" }).click();
  await page.waitForURL(/\/t\//);
  const panel = page.getByRole("main");

  await page.getByRole("button", { name: "Choose your name" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Test Visitor" }).click();
  await scan(page, `ORDER:${order}`);
  await expect(panel.getByText("Order started")).toBeVisible();
  for (const lot of lots) await scan(page, `LOT:${lot.trim()}`);
  await expect(page.getByText("Scan a lot")).toHaveCount(0);
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByText("This station also opens without a network.")).toBeVisible();
  await page.keyboard.press("Escape");

  await test.step("scan while the network is away", async () => {
    await context.setOffline(true);
    await scan(page, unit(3));
    await expect(panel.getByText("Saved here")).toBeVisible();
    await scan(page, unit(1));
    await expect(panel.getByText("0001", { exact: true })).toBeVisible();
    await scan(page, unit(1));
    await expect(panel.getByText("0001", { exact: true })).toBeVisible();
    await expect(page.getByText(/2 scans waiting to be sent/)).toBeVisible();
  });

  await test.step("restart the tablet, still without a network", async () => {
    await page.reload();
    await expect(page.getByText(/2 scans waiting to be sent/)).toBeVisible();
    await scan(page, unit(2));
    await expect(page.getByText(/3 scans waiting to be sent/)).toBeVisible();
  });

  await test.step("the network returns", async () => {
    await context.setOffline(false);
    await expect(page.getByText("Online", { exact: true })).toBeVisible({ timeout: 40_000 });
    await expect(page.getByText(/waiting to be sent/i)).toHaveCount(0);
  });

  await page.goto(`${office}/orders/${order}`);
  await expect(page.getByText("On the line")).toHaveCount(3 + 1);
  for (const [n, count] of [
    [1, 1],
    [2, 1],
    [3, 1],
  ] as const) {
    await page.goto(`${office}/units/${unit(n)}`);
    await expect(page.getByText("sent later")).toHaveCount(count);
  }
});
