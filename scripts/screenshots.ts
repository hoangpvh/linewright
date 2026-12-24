import { mkdir, readFile, writeFile } from "node:fs/promises";
import { type BrowserContext, chromium, type Page } from "@playwright/test";

/** Takes the pictures of the home page and the README from a fresh demo: node scripts/screenshots.ts <address> */
const address = process.argv[2];
if (!address) throw new Error("Usage: node scripts/screenshots.ts <address of a running app>");

type Texts = Record<string, unknown>;
type Station = { samples: { serial: string; kind: string }[] };

async function reader(locale: string) {
  const files = new Map<string, Texts>();
  for (const name of ["floor", "landing", "lots", "station"])
    files.set(name, JSON.parse(await readFile(`src/i18n/messages/${locale}/${name}.json`, "utf8")));
  return (file: string, key: string) =>
    key.split(".").reduce<unknown>((at, part) => (at as Texts)[part], files.get(file)) as string;
}

async function scan(page: Page, code: string) {
  await Promise.all([...code, "Enter"].map((key) => page.keyboard.press(key)));
  await page.waitForTimeout(900);
}

async function photographer(context: BrowserContext, folder: string) {
  await mkdir(folder, { recursive: true });
  const darkroom = await context.newPage();
  return async (page: Page, name: string) => {
    await page.waitForTimeout(600);
    const png = (await page.screenshot()).toString("base64");
    const webp = await darkroom.evaluate(async (data) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const canvas = new OffscreenCanvas(image.width, image.height);
      canvas.getContext("2d")!.drawImage(image, 0, 0);
      const blob = await canvas.convertToBlob({ type: "image/webp", quality: 0.86 });
      return btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer())));
    }, png);
    await writeFile(`${folder}/${name}.webp`, Buffer.from(webp, "base64"));
  };
}

async function takePictures(locale: string) {
  const t = await reader(locale);
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    timezoneId: "Asia/Ho_Chi_Minh",
  });
  await context.addCookies([{ name: "lw_locale", value: locale, url: address! }]);
  const take = await photographer(context, `public/shots/${locale}`);
  const page = await context.newPage();
  await page.goto(address!);
  await page.getByRole("button", { name: t("landing", "demo") }).click();
  await page.waitForURL(/\/w\//);
  const office = page.url();

  await page.goto(`${office.replace("/w/", "/board/")}/L1`);
  await take(page, "board");

  await page.goto(`${office}/lots/CAP-6K15`);
  await page.getByRole("button", { name: t("lots", "block") }).click();
  await page
    .getByLabel(t("lots", "reason"), { exact: true })
    .fill(locale === "vi" ? "Phồng tụ" : "Bulging caps");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: t("lots", "block") })
    .click();
  await page.getByRole("button", { name: t("lots", "unblock") }).waitFor();
  await take(page, "lot");

  const openStation = async (code: string): Promise<Station> => {
    await page.goto(`${office}/floor`);
    await page
      .getByRole("row", { name: new RegExp(code) })
      .getByRole("button", { name: t("floor", "connect"), exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: t("floor", "this_device") })
      .click();
    await page.waitForURL(/\/t\//);
    await page.getByText(t("station", "missing.operator.title")).waitFor();
    const station = await (await page.request.get(`${page.url()}/api/state`)).json();
    await scan(page, `BADGE:${station.operators[1].badge}`);
    return station;
  };
  const label = (station: Station, kind: string) =>
    station.samples.find((sample) => sample.kind === kind)!.serial;

  await scan(page, label(await openStation("TST-1"), "early"));
  await take(page, "station");

  const assembly = await openStation("ASM-1");
  await context.setOffline(true);
  await scan(page, label(assembly, "ready"));
  await page.waitForTimeout(3000);
  await take(page, "offline");
  await context.close();
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
await Promise.all(["en", "vi"].map(takePictures));
await browser.close();
