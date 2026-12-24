import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ExampleButton } from "@/office/example-button";
import { LineCard } from "@/office/line-card";
import { OrderProgress } from "@/office/status-tags";
import { countAttention } from "@/server/services/attention";
import { boardSnapshot } from "@/server/services/board";
import { wakeDemo } from "@/server/services/demo";
import { listLines, listOrders, openCounts } from "@/server/services/listings";
import { countSetup } from "@/server/services/master";
import { openPage } from "@/server/web";
import { LinkButton } from "@/ui/button";
import { cx } from "@/ui/cx";
import { Icon } from "@/ui/icons";
import { Code, Empty, PageHead, Panel } from "@/ui/layout";
import { Mark } from "@/ui/status";
import { Day } from "@/ui/when";

const SETUP = [
  ["stations", "/floor"],
  ["products", "/items"],
  ["boms", "/items"],
  ["routes", "/items"],
  ["released", "/orders"],
  ["scans", "/floor"],
] as const;

export default async function OverviewPage({ params }: PageProps<"/w/[slug]">) {
  const { slug, base, access, can, read } = await openPage(params);
  const t = await getTranslations("office.overview");
  const data = await read(async (tx) => ({
    setup: await countSetup(tx),
    lines: await listLines(tx),
    orders: await listOrders(tx, "open", 6),
    attention: await countAttention(tx),
    counts: await openCounts(tx),
  }));
  const { id: workspaceId, isDemo } = access.workspace;
  if (isDemo) await Promise.all(data.lines.map((line) => wakeDemo(workspaceId, line.id)));
  const boards = await Promise.all(data.lines.map((line) => boardSnapshot(workspaceId, line.id)));
  const setupDone = SETUP.filter(([key]) => data.setup[key] > 0).length;
  const untouched = data.setup.stations === 0 && data.setup.products === 0;
  const nextStep = SETUP.find(([key]) => data.setup[key] === 0)?.[0];
  const waiting = [
    { text: t("repairs", { n: data.counts.repairs }), n: data.counts.repairs, href: `${base}/repair` },
    { text: t("issues", { n: data.attention }), n: data.attention, href: `${base}/attention` },
    { text: t("blocked", { n: data.counts.blockedLots }), n: data.counts.blockedLots, href: `${base}/lots` },
  ];

  return (
    <>
      <PageHead title={t("title", { workspace: access.workspace.name })} />

      {setupDone < SETUP.length && can("master.manage") && (
        <Panel title={t("setup")} note={t("setup_note", { done: setupDone, total: SETUP.length })}>
          <ol className="grid gap-x-8 md:grid-cols-2">
            {SETUP.map(([key, path], index) => {
              const done = data.setup[key] > 0;
              return (
                <li key={key} className="border-t border-rule">
                  <Link
                    href={`${base}${path}`}
                    className="flex min-h-12 items-center gap-3 py-2 no-underline hover:underline"
                  >
                    <span
                      className={cx(
                        "flex size-6 items-center justify-center border-2 text-xs font-bold",
                        done
                          ? "border-pass bg-pass text-white"
                          : key === nextStep
                            ? "border-ink bg-wait-fill"
                            : "border-rule-2 bg-sheet",
                      )}
                    >
                      {done ? <Icon name="check" size={14} strokeWidth={3} /> : index + 1}
                    </span>
                    <span className={cx("font-medium", done && "text-ink-3")}>{t(`steps.${key}`)}</span>
                  </Link>
                </li>
              );
            })}
          </ol>
          {untouched && (
            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-rule pt-5">
              <ExampleButton slug={access.workspace.slug} />
              <p className="max-w-[60ch] flex-1 text-sm text-ink-2">{t("example_note")}</p>
            </div>
          )}
        </Panel>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[1.6fr_1fr]">
        <div className="flex min-w-0 flex-col gap-6">
          {boards.map(
            (board) =>
              board && (
                <LineCard key={board.line.id} board={board} href={`/board/${slug}/${board.line.code}`} />
              ),
          )}
          {!data.lines.length && (
            <Panel>
              <Empty
                title={t("no_lines")}
                action={
                  can("floor.manage") && <LinkButton href={`${base}/floor`}>{t("add_line")}</LinkButton>
                }
              >
                {t("no_lines_note")}
              </Empty>
            </Panel>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <Panel title={t("waiting")} flush>
            <ul>
              {waiting.map(({ text, n, href }) => (
                <li key={href} className="border-t border-rule">
                  <Link
                    href={href}
                    className="flex min-h-12 items-center gap-3 px-5 py-2 no-underline hover:bg-sheet"
                  >
                    <Mark tone={n ? "wait" : "pass"} className={n ? "text-wait" : "text-pass"} />
                    <span className={cx("flex-1", n > 0 && "font-semibold")}>{text}</span>
                    <Icon name="right" size={18} />
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel
            title={t("open_orders")}
            flush
            actions={
              <Link href={`${base}/orders`} className="text-sm font-semibold underline">
                {t("all_orders")}
              </Link>
            }
          >
            {data.orders.length ? (
              <table className="data">
                <tbody>
                  {data.orders.map((order) => (
                    <tr key={order.id} className="border-t border-rule">
                      <td>
                        <Link
                          href={`${base}/orders/${order.code}`}
                          className="row-link font-semibold no-underline"
                        >
                          <Code>{order.code}</Code>
                        </Link>
                        <p className="text-sm text-ink-2">{order.itemName}</p>
                      </td>
                      <td>
                        <OrderProgress {...order} />
                      </td>
                      <td className="text-sm whitespace-nowrap">
                        <Day day={order.dueDate} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="border-t border-rule px-5 py-4 text-ink-2">{t("no_orders")}</p>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
