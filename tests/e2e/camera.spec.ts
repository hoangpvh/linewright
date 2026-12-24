import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import bwip from "bwip-js/node";
import { connectStation, createExampleWorkshop, signUp } from "./helpers";

const BADGE = "OP-CAMERA";

/** A video of a printed badge, which Chromium plays instead of a camera. */
function filmOf(text: string): string {
  const [width, height, scale] = [640, 480, 8];
  const symbol = bwip.raw({ bcid: "qrcode", text })[0] as { pixs: number[]; pixx: number; pixy: number };
  const picture = Buffer.alloc((width * height * 3) / 2, 128).fill(235, 0, width * height);
  const left = Math.floor((width - symbol.pixx * scale) / 2);
  const top = Math.floor((height - symbol.pixy * scale) / 2);
  for (let y = 0; y < symbol.pixy * scale; y++) {
    for (let x = 0; x < symbol.pixx * scale; x++) {
      const dark = symbol.pixs[Math.floor(y / scale) * symbol.pixx + Math.floor(x / scale)];
      if (dark) picture[(top + y) * width + left + x] = 16;
    }
  }
  const frame = Buffer.concat([Buffer.from("FRAME\n"), picture]);
  const file = path.join(tmpdir(), "linewright-badge.y4m");
  writeFileSync(
    file,
    Buffer.concat([Buffer.from(`YUV4MPEG2 W${width} H${height} F10:1 Ip A1:1 C420\n`), frame, frame]),
  );
  return file;
}

test.use({
  permissions: ["camera"],
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      `--use-file-for-fake-video-capture=${filmOf(`BADGE:${BADGE}`)}`,
    ],
  },
});

test("the camera of a tablet reads a printed badge", async ({ page }) => {
  await signUp(page);
  const office = await createExampleWorkshop(page, "Camera Works");
  await page.goto(`${office}/people`);
  await page.getByRole("button", { name: "Add person", exact: true }).click();
  await page.getByRole("dialog").getByLabel("Name").fill("Cam Operator");
  await page.getByRole("dialog").getByLabel("Badge code").fill(BADGE);
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(BADGE)).toBeVisible();
  await page.goto(`${office}/floor`);
  await connectStation(page, "PAK-1").click();
  await page.getByRole("dialog").getByRole("button", { name: "Use this device" }).click();
  await expect(page.getByText("Scan your badge")).toBeVisible();
  await page.getByRole("button", { name: "Camera", exact: true }).click();
  await expect(page.getByRole("button", { name: "Cam Operator" })).toBeVisible({ timeout: 20_000 });
});
