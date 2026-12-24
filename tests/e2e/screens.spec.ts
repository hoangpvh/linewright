import AxeBuilder from "@axe-core/playwright";
import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers";

const RULES = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const PUBLIC = ["/", "/sign-in", "/sign-up", "/forgot-password", "/pair", "/privacy", "/terms", "/nowhere"];
const OFFICE = [
  "",
  "/orders",
  "/orders?show=all",
  "/orders/new",
  "/items",
  "/lots",
  "/trace",
  "/trace?q=nothing-like-this",
  "/repair",
  "/attention",
  "/floor",
  "/people",
  "/settings",
  "/settings/log",
  "/print/badges",
  "/print/cards",
  "/nowhere",
];
/** The first link of a list leads to a detail page whose address differs in every demo. */
const DETAILS = ["/orders", "/items", "/lots", "/repair"];

async function inspect(page: Page, address: string, problems: string[]) {
  const errors: string[] = [];
  const listen = (message: { type(): string; text(): string }) => {
    if (message.type() === "error" && !message.text().includes("404")) errors.push(message.text());
  };
  page.on("console", listen);
  await page.goto(address);
  await page.waitForLoadState("networkidle").catch(() => {});
  page.off("console", listen);

  const { violations } = await new AxeBuilder({ page }).withTags(RULES).analyze();
  for (const { id, nodes } of violations)
    problems.push(`${address}: ${id} at ${nodes.map((node) => node.target.join(" ")).join(" | ")}`);
  for (const width of [1366, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow > 0) problems.push(`${address}: ${overflow} px too wide at ${width}`);
  }
  await page.setViewportSize({ width: 1366, height: 844 });
  problems.push(...errors.map((text) => `${address}: ${text}`));
}

async function inspectAll(context: BrowserContext, addresses: string[]): Promise<string[]> {
  const problems: string[] = [];
  const waiting = [...addresses];
  const work = async () => {
    const page = await context.newPage();
    for (let next = waiting.shift(); next; next = waiting.shift()) await inspect(page, next, problems);
    await page.close();
  };
  await Promise.all([work(), work(), work()]);
  return problems;
}

for (const locale of ["en", "vi"]) {
  test(`every screen is accessible, fits and has no errors in ${locale}`, async ({
    page,
    context,
    baseURL,
  }) => {
    test.slow();
    await context.addCookies([{ name: "lw_locale", value: locale, url: baseURL! }]);
    const office = await openDemo(page);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);

    const details: string[] = [];
    for (const list of DETAILS) {
      await page.goto(office + list);
      const detail = page
        .locator("main a")
        .filter({ has: page.locator(".code") })
        .first();
      await expect(detail, `a detail page from ${list}`).toHaveAttribute("href", /./);
      details.push(new URL((await detail.getAttribute("href"))!, baseURL).pathname);
    }
    const order = details[0]!.split("/").at(-1);
    const lot = details[2]!.split("/").at(-1);
    const slug = office.split("/").at(-1);
    const problems = await inspectAll(context, [
      ...PUBLIC,
      ...OFFICE.map((path) => office + path),
      ...details,
      `${office}/print/labels?order=${order}`,
      `${office}/print/order?order=${order}`,
      `${office}/print/lot?code=${lot}`,
      `/board/${slug}/L1`,
      "/workshops",
      "/account",
    ]);
    expect(problems).toEqual([]);
  });
}
