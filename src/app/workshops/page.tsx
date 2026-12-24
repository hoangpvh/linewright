import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { listWorkspaces, requireUser } from "@/server/access";
import { LinkButton } from "@/ui/button";
import { Icon } from "@/ui/icons";
import { PageHead, Panel } from "@/ui/layout";
import { Notice } from "@/ui/status";
import { CreateWorkshop } from "./create-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("workshops"))("title") };
}

export default async function WorkshopsPage() {
  const user = await requireUser();
  const t = await getTranslations("workshops");
  const common = await getTranslations("common");
  const account = await getTranslations("account");
  const auth = await getTranslations("auth");
  const workshops = await listWorkspaces(user.id);
  return (
    <>
      <PageHead
        title={workshops.length ? t("title") : t("empty_title")}
        note={workshops.length ? undefined : t("empty")}
      />
      {workshops.length > 0 && (
        <ul className="flex flex-col gap-2">
          {workshops.map((w) => (
            <li key={w.id}>
              <Link
                href={`/w/${w.slug}`}
                className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded border border-rule bg-panel px-5 py-4 no-underline hover:border-ink hover:bg-sheet"
              >
                <span className="mr-auto font-head text-2xl font-semibold">{w.name}</span>
                <span className="text-ink-2">{w.isDemo ? t("demo_note") : common(`roles.${w.role}`)}</span>
                <Icon name="right" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {user.isAnonymous ? (
        <Notice tone="info" title={account("demo_title")}>
          <p>{account("demo_body")}</p>
          <LinkButton href="/sign-up" className="mt-3" size="sm">
            {auth("sign_up.button")}
          </LinkButton>
        </Notice>
      ) : (
        <Panel title={workshops.length ? t("new") : undefined}>
          <CreateWorkshop />
        </Panel>
      )}
    </>
  );
}
