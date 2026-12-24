"use client";

import { useRouter } from "next/navigation";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { connectHere, disconnect, requestCode } from "@/app/w/[slug]/floor/actions";
import type { DeviceTarget } from "@/server/services/floor";
import type { DeviceRow } from "@/server/services/listings";
import { ActionButton } from "@/ui/action-button";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Icon } from "@/ui/icons";
import { Notice, Status } from "@/ui/status";
import { useTime } from "@/ui/when";

/** Two ways to turn a device into a station: this browser, or another one that types a short code. */
export function ConnectDevice({
  slug,
  target,
  code,
  address,
  zone,
}: {
  slug: string;
  target: DeviceTarget;
  code: string;
  address: string;
  zone: string;
}) {
  const t = useTranslations("floor");
  const common = useTranslations("common");
  const time = useTime(zone);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [issued, setIssued] = useState<{ code: string; expiresAt: string; symbol: string } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const board = target.kind === "board";

  useEffect(() => {
    if (!issued) return;
    const timer = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(timer);
  }, [issued, router]);

  const run = (work: () => Promise<{ ok: false; message: string } | { ok: true }>) =>
    startTransition(async () => {
      setFailure(null);
      const result = await work().catch(() => null);
      if (!result?.ok) setFailure(result?.message ?? common("network_error"));
    });
  const pairHere = () =>
    run(async () => {
      const result = await connectHere(slug, target);
      if (result.ok) window.location.assign(result.data);
      return result;
    });
  const showCode = () =>
    run(async () => {
      const result = await requestCode(slug, target);
      if (result.ok) setIssued(result.data);
      return result;
    });
  const close = () => {
    setOpen(false);
    setIssued(null);
    setFailure(null);
  };

  return (
    <>
      <Button size="sm" look={board ? "line" : "solid"} onClick={() => setOpen(true)}>
        <Icon name={board ? "screen" : "tablet"} size={18} />
        {board ? t("connect_board") : t("connect")}
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title={board ? t("connect_board_title", { code }) : t("connect_title", { code })}
      >
        <div className="flex flex-col gap-6">
          {failure && (
            <Notice tone="stop" role="alert">
              <p className="text-ink">{failure}</p>
            </Notice>
          )}
          <section className="flex flex-col items-start gap-3">
            <div>
              <h3 className="text-xl">{t("this_device")}</h3>
              <p className="text-ink-2">{board ? t("this_board_note") : t("this_device_note")}</p>
            </div>
            <Button disabled={pending} onClick={pairHere}>
              {t("this_device")}
            </Button>
          </section>
          <section className="flex flex-col items-start gap-3 border-t border-rule pt-5">
            <div>
              <h3 className="text-xl">{t("other_device")}</h3>
              <p className="text-ink-2">
                {t.rich("other_device_note", {
                  address: () => <strong className="font-code text-ink">{address}</strong>,
                })}
              </p>
            </div>
            {issued ? (
              <div aria-live="polite" className="flex flex-wrap items-center gap-5">
                {/* biome-ignore lint/performance/noImgElement: the drawing is inside the address */}
                <img src={issued.symbol} alt="" className="size-36 bg-white p-2" />
                <div>
                  <p className="font-code text-4xl font-bold tracking-widest">{issued.code}</p>
                  <p className="mt-1 text-sm text-ink-2">{t("scan_qr")}</p>
                  <p className="text-sm text-ink-2">
                    {t("code_valid", { time: time(issued.expiresAt, "clock") })}
                  </p>
                </div>
              </div>
            ) : (
              <Button look="line" disabled={pending} onClick={showCode}>
                {t("get_code")}
              </Button>
            )}
          </section>
        </div>
      </Dialog>
    </>
  );
}

export function DeviceList({
  slug,
  kind,
  devices,
  mayManage,
}: {
  slug: string;
  kind: "station" | "board";
  devices: DeviceRow[];
  mayManage: boolean;
}) {
  const t = useTranslations("floor");
  const format = useFormatter();
  const now = useNow();
  const router = useRouter();
  if (!devices.length) return <span className="text-sm text-ink-3">{t("no_device")}</span>;
  return (
    <ul className="flex flex-col">
      {devices.map((device) => (
        <li key={device.id} className="flex flex-wrap items-center gap-x-3">
          <Status tone={device.online ? "pass" : "idle"}>
            {device.online || !device.seenAt
              ? t("online")
              : t("seen", { when: format.relativeTime(new Date(device.seenAt), now) })}
          </Status>
          <span className="text-sm text-ink-2">{device.name}</span>
          {mayManage && (
            <ActionButton
              size="sm"
              look="bare"
              action={() => disconnect(slug, device.id)}
              onDone={() => router.refresh()}
              confirm={{
                title: t("revoke_title", { name: device.name }),
                body: t(kind === "board" ? "revoke_board_body" : "revoke_body"),
                button: t("revoke"),
              }}
            >
              {t("revoke")}
            </ActionButton>
          )}
        </li>
      ))}
    </ul>
  );
}
