import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers";

async function paper(page: Page, address: string): Promise<{ pages: number; millimetres: string[] }> {
  await page.goto(address);
  await expect(page.locator(".paper-sheet, .paper-roll").first()).toBeVisible();
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString("latin1");
  const boxes = [...pdf.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)];
  const toMillimetres = (points: string | undefined) => Math.round((Number(points) / 72) * 25.4);
  return {
    pages: [...pdf.matchAll(/\/Type \/Page\b(?!s)/g)].length,
    millimetres: [...new Set(boxes.map(([, w, h]) => `${toMillimetres(w)} x ${toMillimetres(h)}`))],
  };
}

test("labels fill the paper exactly, without an empty page at the end", async ({ page }) => {
  const office = await openDemo(page);
  await page.goto(`${office}/orders`);
  const order = await page.locator("main a .code").first().textContent();
  const labels = `${office}/print/labels?order=${order}&from=1&to=30`;
  expect(await paper(page, `${labels}&size=roll`)).toEqual({ pages: 30, millimetres: ["50 x 30"] });
  expect(await paper(page, `${labels}&size=sheet`)).toEqual({ pages: 2, millimetres: ["210 x 297"] });
});
