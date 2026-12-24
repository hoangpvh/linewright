import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { LiveBoard } from "@/board/live-board";
import { ClientMessages } from "@/i18n/client-messages";
import { currentDevice } from "@/server/device";
import { boardSnapshot } from "@/server/services/board";
import { Station } from "@/terminal/station";
import { LinkButton } from "@/ui/button";
import { Narrow } from "@/ui/narrow";

export const metadata: Metadata = { robots: { index: false } };

/** A station is rendered without anything that changes, because a tablet without a network opens the stored copy of this page. */
export default async function TerminalPage({ params }: PageProps<"/t/[terminalId]">) {
  const { terminalId } = await params;
  const device = await currentDevice(terminalId);
  if (!device) {
    const t = await getTranslations("station.unknown");
    const revoked = await getTranslations("station.revoked");
    return (
      <Narrow>
        <h1 className="text-4xl">{t("title")}</h1>
        <p className="mt-4 mb-6 text-ink-2">{t("body")}</p>
        <LinkButton href="/pair">{revoked("button")}</LinkButton>
      </Narrow>
    );
  }
  if (device.kind === "board") {
    const board = await boardSnapshot(device.workspaceId, device.lineId);
    if (!board) notFound();
    return (
      <ClientMessages of={["common", "board"]}>
        <LiveBoard initial={board} source={`/t/${terminalId}/api/board`} />
      </ClientMessages>
    );
  }
  return (
    <ClientMessages of={["common", "station", "scan"]}>
      <Station terminalId={terminalId} />
    </ClientMessages>
  );
}
