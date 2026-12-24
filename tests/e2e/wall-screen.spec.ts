import { type AddressInfo, connect, createServer, type Socket } from "node:net";
import { expect, test } from "@playwright/test";
import {
  connectStation,
  createExampleWorkshop,
  pairDevice,
  releaseExampleOrder,
  scan,
  signInAtStation,
  signUp,
} from "./helpers";

/** A connection to the server that can be cut. Offline mode of the browser keeps streams alive that are already open. */
async function layCable(server: string) {
  const { port } = new URL(server);
  const open = new Set<Socket>();
  let whole = true;
  const cable = createServer((near) => {
    if (!whole) return near.destroy();
    const far = connect(Number(port), "localhost");
    for (const [from, to] of [
      [near, far],
      [far, near],
    ] as const) {
      open.add(from);
      from.pipe(to);
      from.on("error", () => to.destroy());
      from.on("close", () => {
        open.delete(from);
        to.destroy();
      });
    }
  });
  cable.unref();
  await new Promise<void>((resolve) => cable.listen(0, "localhost", resolve));
  return {
    address: `http://localhost:${(cable.address() as AddressInfo).port}`,
    cut() {
      whole = false;
      for (const socket of open) socket.destroy();
    },
    mend() {
      whole = true;
    },
  };
}

test("a wall screen follows the line without a login, recovers, and can be disconnected", async ({
  page,
  browser,
  baseURL,
}) => {
  test.slow();
  test.skip(new URL(baseURL!).protocol === "https:", "the cable can only be cut in front of a local server");
  const cable = await layCable(baseURL!);
  await signUp(page);
  const office = await createExampleWorkshop(page, "Wall Works");
  const order = await releaseExampleOrder(page, office, 3);
  await page.goto(`${office}/floor`);
  const wall = await pairDevice(
    browser,
    page,
    page.getByRole("button", { name: "Connect a wall screen" }),
    cable.address,
  );
  const assembly = await pairDevice(browser, page, connectStation(page, "ASM-1"));
  await expect(wall.getByText("Live", { exact: true })).toBeVisible();

  const orderStarted = async () => {
    await signInAtStation(assembly, "Test Visitor");
    await scan(assembly, `ORDER:${order}`);
    await expect(assembly.getByText("Order started").first()).toBeVisible();
  };

  await test.step("notice a lost connection and say how old the figures are", async () => {
    cable.cut();
    await expect(wall.getByText(/No connection. Figures from/)).toBeVisible({ timeout: 15_000 });
    await orderStarted();
    cable.mend();
    await expect(wall.getByText("Live", { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(wall.getByText("0 of 3")).toBeVisible();
  });

  await test.step("open again after a restart of the screen", async () => {
    await wall.reload();
    await expect(wall.getByText("Live", { exact: true })).toBeVisible();
  });

  await test.step("disconnect it in the office", async () => {
    await page.reload();
    const boards = page.getByText("Wall screens").locator("..");
    await boards.getByRole("button", { name: "Disconnect" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Disconnect" }).click();
    await expect(boards.getByRole("button", { name: "Disconnect" })).toHaveCount(0);
    await expect(wall.getByRole("heading", { name: "This screen was disconnected" })).toBeVisible({
      timeout: 60_000,
    });
  });
});
