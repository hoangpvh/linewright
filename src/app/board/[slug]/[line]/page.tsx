import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { LiveBoard } from "@/board/live-board";
import { ClientMessages } from "@/i18n/client-messages";
import { enterWorkspace } from "@/server/access";
import { lineByCode } from "@/server/office-board";
import { boardSnapshot } from "@/server/services/board";
import { wakeDemo } from "@/server/services/demo";

export async function generateMetadata({ params }: PageProps<"/board/[slug]/[line]">): Promise<Metadata> {
  const t = await getTranslations("board");
  return { title: t("title", { line: decodeURIComponent((await params).line) }), robots: { index: false } };
}

export default async function BoardPage({ params }: PageProps<"/board/[slug]/[line]">) {
  const { slug, line } = await params;
  const access = await enterWorkspace(slug);
  const lineId = await lineByCode(access, decodeURIComponent(line));
  if (!lineId) notFound();
  if (access.workspace.isDemo) await wakeDemo(access.workspace.id, lineId);
  const board = await boardSnapshot(access.workspace.id, lineId);
  if (!board) notFound();
  return (
    <ClientMessages of={["common", "board"]}>
      <LiveBoard initial={board} source={`/board/${slug}/${line}/stream`} officeHref={`/w/${slug}`} />
    </ClientMessages>
  );
}
