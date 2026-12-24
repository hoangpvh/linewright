import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { DeleteWorkshop, WorkshopForm } from "@/office/settings-forms";
import { openPage } from "@/server/web";
import { buttonClass, LinkButton } from "@/ui/button";
import { Facts, PageHead, Panel } from "@/ui/layout";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("settings"))("title") };
}

export default async function SettingsPage({ params }: PageProps<"/w/[slug]/settings">) {
  const { slug, base, access, can } = await openPage(params);
  const t = await getTranslations("settings");
  const workshops = await getTranslations("workshops");
  const { name, timezone } = access.workspace;
  const manage = can("workspace.manage");
  return (
    <>
      <PageHead title={t("title")} />
      <Panel title={t("workshop")}>
        {manage ? (
          <WorkshopForm slug={slug} name={name} timezone={timezone} />
        ) : (
          <Facts
            items={[
              [workshops("name"), name],
              [workshops("timezone"), timezone.replaceAll("_", " ")],
            ]}
          />
        )}
      </Panel>
      <Panel title={t("log")} note={t("log_note")}>
        <LinkButton look="line" href={`${base}/settings/log`}>
          {t("log_open")}
        </LinkButton>
      </Panel>
      {manage && (
        <>
          <Panel title={t("export")} note={t("export_note")}>
            <a className={buttonClass("line")} href={`${base}/settings/export`} download>
              {t("export_button")}
            </a>
          </Panel>
          <Panel title={t("delete")} note={t("delete_note")}>
            <DeleteWorkshop slug={slug} name={name} />
          </Panel>
        </>
      )}
    </>
  );
}
