import { expect, test } from "@playwright/test";
import {
  connectStation,
  createExampleWorkshop,
  releaseExampleOrder,
  scan,
  signInAtStation,
  signUp,
} from "./helpers";

test("a station without a network opens again, keeps scanning and delivers in order", async ({
  page,
  context,
}) => {
  await signUp(page);
  const office = await createExampleWorkshop(page, "Smart Plug Works");
  const order = await releaseExampleOrder(page, office, 5);
  const unit = (n: number) => `${order}-000${n}`;

  await page.goto(`${office}/lots`);
  const lotCodes = page.locator("main tbody td:first-child");
  await expect(lotCodes.first()).toBeVisible();
  const lots = await lotCodes.allTextContents();

  await page.goto(`${office}/floor`);
  await connectStation(page, "ASM-1").click();
  await page.getByRole("dialog").getByRole("button", { name: "Use this device" }).click();
  await page.waitForURL(/\/t\//);
  const panel = page.getByRole("main");

  await signInAtStation(page, "Test Visitor");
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

  await test.step("the server answers late", async () => {
    await page.route("**/api/scans", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 4000));
      await route.continue();
    });
    await scan(page, unit(4));
    await expect(panel.getByText("Saved here")).toBeVisible();
    await expect(panel.getByText("Passed")).toBeVisible();
    await expect(panel.getByText("0004", { exact: true })).toBeVisible();
    await page.unroute("**/api/scans");
  });

  await page.goto(`${office}/orders/${order}`);
  await expect(page.getByText("On the line")).toHaveCount(4 + 1);
  for (const [n, count] of [
    [1, 1],
    [2, 1],
    [3, 1],
  ] as const) {
    await page.goto(`${office}/units/${unit(n)}`);
    await expect(page.getByText("sent later")).toHaveCount(count);
  }
});
