import { expect, type Page, test } from "@playwright/test";
import { connectStation, pairDevice, scan, signUp } from "./helpers";

async function fillDialog(page: Page, open: string, values: Record<string, string>, submit = "Save") {
  await page.getByRole("button", { name: open, exact: true }).first().click();
  const dialog = page.getByRole("dialog");
  for (const [label, value] of Object.entries(values)) {
    const field = dialog.getByLabel(label, { exact: true });
    if ((await field.evaluate((element) => element.tagName)) === "SELECT")
      await field.selectOption({ label: value });
    else await field.fill(value);
  }
  await dialog.getByRole("button", { name: submit, exact: true }).click();
  await expect(dialog).toBeHidden();
}

test("a stranger sets up a workshop and follows one unit from order to trace", async ({ page, browser }) => {
  test.slow();
  await signUp(page);

  await test.step("create a workshop", async () => {
    await page.getByLabel("Workshop name").fill("Night Light Works");
    await page.getByRole("button", { name: "Create workshop" }).click();
    await expect(page).toHaveURL(/\/w\//);
  });
  const office = new URL(page.url()).pathname;

  await test.step("describe the shop floor", async () => {
    await page.goto(`${office}/floor`);
    await fillDialog(page, "Add line", { Code: "L1", "Line name": "Bench line", "Units per shift": "40" });
    await fillDialog(page, "Add station", { Code: "ASM", "Station name": "Assembly" });
    await expect(page.getByRole("row", { name: /ASM/ })).toBeVisible();
    await fillDialog(page, "Add station", { Code: "TEST", "Station name": "Light test" });
    await expect(page.getByRole("row", { name: /TEST/ })).toBeVisible();
    if (!(await page.getByRole("row", { name: /DARK/ }).count()))
      await fillDialog(page, "Add defect code", { Code: "DARK", Name: "Does not light up" });
  });

  await test.step("describe the product", async () => {
    await page.goto(`${office}/items`);
    await fillDialog(page, "New item", { Type: "Material", Code: "LED-W", Name: "White LED" }, "Add item");
    await page.goto(`${office}/items`);
    await fillDialog(page, "New item", { Type: "Product", Code: "LAMP", Name: "Night light" }, "Add item");
    await page.goto(`${office}/items`);
    await page.getByRole("link", { name: "LAMP" }).click();
    await page.getByRole("button", { name: "Add component" }).click();
    await page.getByLabel("Component, 1").selectOption({ label: "LED-W – White LED" });
    await page.getByLabel("Quantity per piece, 1").fill("3");
    await page.getByRole("button", { name: "Save as version 1" }).first().click();
    await expect(page.getByText("Version 1 is now active.").first()).toBeVisible();
    await page.getByRole("button", { name: "Add step" }).click();
    await page.getByRole("button", { name: "Add step" }).click();
    const [first, second] = [
      page.getByRole("group", { name: "Step 1" }),
      page.getByRole("group", { name: "Step 2" }),
    ];
    await first.getByLabel("Step name").fill("Fit the LEDs");
    await first.getByText("ASM", { exact: true }).click();
    await first.getByText("LED-W", { exact: true }).click();
    await second.getByLabel("Step name").fill("Light test");
    await second.getByLabel("Type").selectOption({ label: "Inspection" });
    await second.getByText("TEST", { exact: true }).click();
    await page.getByRole("button", { name: "Save as version 1" }).click();
    await expect(page.getByText("Version 1 is now active.").last()).toBeVisible();
  });

  await test.step("register a lot and a person", async () => {
    await page.goto(`${office}/lots`);
    await fillDialog(
      page,
      "Register a lot",
      { Material: "LED-W – White LED", Lot: "LED-2401", "Quantity (pcs)": "500" },
      "Register lot",
    );
    await expect(page.getByRole("heading", { name: "LED-2401" })).toBeVisible();
    await page.goto(`${office}/people`);
    await fillDialog(page, "Add person", { Name: "Lan Bench", "Badge code": "OP-LAN" });
    await expect(page.getByText("OP-LAN")).toBeVisible();
  });

  const order = await test.step("release an order", async () => {
    await page.goto(`${office}/orders/new`);
    await page.getByLabel("Product").selectOption({ label: "LAMP – Night light" });
    await page.getByLabel("Line").selectOption({ index: 1 });
    await page.getByLabel("Quantity").fill("2");
    await page.getByLabel("Due").fill("2030-01-31");
    await page.getByRole("button", { name: "Create draft" }).click();
    await page.getByRole("button", { name: "Release order" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Release order" }).click();
    await expect(page.getByRole("link", { name: "Print labels" }).first()).toBeVisible();
    return new URL(page.url()).pathname.split("/").at(-1)!;
  });
  const [first, second] = [`${order}-0001`, `${order}-0002`];

  await page.goto(`${office}/floor`);
  const assembly = await pairDevice(browser, page, connectStation(page, "ASM"));
  const inspection = await pairDevice(browser, page, connectStation(page, "TEST"));
  const board = await page.context().newPage();
  await board.goto(`/board/${office.split("/").at(-1)}/L1`);
  await expect(board.getByText("Live", { exact: true })).toBeVisible();

  await test.step("assemble both units", async () => {
    await scan(assembly, "BADGE:OP-LAN");
    await expect(assembly.getByText("Start an order")).toBeVisible();
    await scan(assembly, `ORDER:${order}`);
    await expect(assembly.getByText("Order started").first()).toBeVisible();
    await scan(assembly, first);
    await expect(assembly.getByRole("main")).toContainText(/lot|material/i);
    await scan(assembly, "LOT:LED-2401");
    await expect(assembly.getByText("LED-2401 is now used for LED-W.")).toBeVisible();
    for (const serial of [first, second]) {
      await scan(assembly, serial);
      await expect(assembly.getByRole("main").getByText("Passed")).toBeVisible();
      await expect(assembly.getByText("Next: Light test, at TEST")).toBeVisible();
      await expect(assembly.getByRole("main").getByText(serial.slice(-4), { exact: true })).toBeVisible();
    }
    await scan(assembly, first);
    await expect(assembly.getByRole("main").getByText("Already done here")).toBeVisible();
  });

  await test.step("test them: one passes, one fails", async () => {
    await scan(inspection, "BADGE:OP-LAN");
    await scan(inspection, `ORDER:${order}`);
    await expect(inspection.getByText("Order started").first()).toBeVisible();
    await scan(inspection, first);
    await inspection.getByRole("main").getByRole("button", { name: "Pass", exact: true }).click();
    await expect(inspection.getByText("Finished. This was the last step.")).toBeVisible();
    await scan(inspection, second);
    await inspection.getByRole("main").getByRole("button", { name: "Does not light up" }).click();
    await expect(inspection.getByText("Defect recorded")).toBeVisible();
  });

  await test.step("the board shows it without a reload", async () => {
    await expect(board.getByText("Finished this shift").locator("..")).toContainText(/^Finished this shift1/);
    await expect(board.getByText("Does not light up")).toBeVisible();
  });

  await test.step("repair the second unit and finish the order", async () => {
    await page.goto(`${office}/repair`);
    await page.getByLabel("What was wrong, and what was done?").fill("Replaced one LED");
    await page.getByRole("button", { name: "Send back to the line" }).click();
    await expect(page.getByText("Nothing waits for repair")).toBeVisible();
    await scan(inspection, second);
    await inspection.getByRole("main").getByRole("button", { name: "Pass", exact: true }).click();
    await expect(inspection.getByText("Finished. This was the last step.")).toBeVisible();
    await page.goto(`${office}/orders/${order}`);
    await expect(page.getByText("2 of 2").first()).toBeVisible();
  });

  await test.step("trace the unit and the lot", async () => {
    await page.goto(`${office}/trace?q=${second}`);
    await expect(page.getByRole("heading", { name: second })).toBeVisible();
    await expect(page.getByText("Replaced one LED")).toBeVisible();
    await expect(page.getByRole("link", { name: "LED-2401" })).toBeVisible();
    await page.getByRole("link", { name: "LED-2401" }).click();
    await expect(page.getByText("2 units contain this lot")).toBeVisible();
  });
});
