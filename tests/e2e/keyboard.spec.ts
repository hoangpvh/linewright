import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers";

const focused = (page: Page) => page.locator(":focus");

async function tabTo(page: Page, name: string) {
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("Tab");
    const matches = await focused(page).evaluate(
      (element, text) => (element.getAttribute("aria-label") ?? element.textContent)?.trim() === text,
      name,
    );
    if (matches) return;
  }
  throw new Error(`${name} cannot be reached with the Tab key`);
}

test("the office works without a mouse", async ({ page }) => {
  const office = await openDemo(page);
  await page.goto(`${office}/people`);

  await test.step("jump over the menu", async () => {
    await page.keyboard.press("Tab");
    await expect(focused(page)).toHaveText("Skip to content");
    await page.keyboard.press("Enter");
    await tabTo(page, "Add person");
    const outline = await focused(page).evaluate((element) => getComputedStyle(element).outlineStyle);
    expect(outline).not.toBe("none");
  });

  await test.step("fill in a dialog, make a mistake and correct it", async () => {
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Name")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(dialog.getByLabel("Name")).toHaveAttribute("aria-invalid", "true");
    await expect(dialog.getByLabel("Name")).toBeFocused();
    await page.keyboard.type("Kay Board");
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Kay Board")).toBeVisible();
    await expect(page.getByRole("button", { name: "Add person", exact: true })).toBeFocused();
  });

  await test.step("leave a dialog with Escape", async () => {
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(page.getByRole("button", { name: "Add person", exact: true })).toBeFocused();
  });
});
