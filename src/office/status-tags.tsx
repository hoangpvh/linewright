import { useTranslations } from "next-intl";
import type { OrderStatus, UnitStatus } from "@/server/db/schema";
import { Status, type Tone } from "@/ui/status";

const UNIT_TONES: Record<UnitStatus, Tone> = {
  waiting: "idle",
  in_process: "info",
  in_repair: "wait",
  completed: "pass",
  scrapped: "stop",
  voided: "idle",
};
const ORDER_TONES: Record<OrderStatus, Tone> = {
  draft: "idle",
  released: "info",
  completed: "pass",
  closed: "idle",
};

export function UnitStatusTag({ status }: { status: UnitStatus }) {
  const t = useTranslations("common.unit_status");
  return <Status tone={UNIT_TONES[status]}>{t(status)}</Status>;
}

export function OrderStatusTag({ status }: { status: OrderStatus }) {
  const t = useTranslations("common.order_status");
  return <Status tone={ORDER_TONES[status]}>{t(status)}</Status>;
}

/** Finished and scrapped units of an order as one bar, with the numbers written next to it. */
export function OrderProgress({
  qty,
  completed,
  scrapped,
}: {
  qty: number;
  completed: number;
  scrapped: number;
}) {
  const t = useTranslations("orders");
  const share = (n: number) => `${(100 * n) / qty}%`;
  return (
    <div className="min-w-44">
      <p className="text-sm">
        {t("done_count", { done: completed, qty })}
        {scrapped > 0 && <span className="text-stop"> · {t("scrapped", { n: scrapped })}</span>}
      </p>
      <div aria-hidden="true" className="mt-1 flex h-2 gap-0.5 bg-rule">
        {completed > 0 && <span className="bg-pass" style={{ width: share(completed) }} />}
        {scrapped > 0 && <span className="bg-stop" style={{ width: share(scrapped) }} />}
      </div>
    </div>
  );
}
