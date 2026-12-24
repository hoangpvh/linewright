import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { labelText } from "@/domain/codes";
import { Card } from "@/print/sheet";
import { PrintHead } from "@/print/toolbar";
import { listPeople } from "@/server/services/people";
import { openPage } from "@/server/web";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("print"))("badges_title") };
}

export default async function BadgesPage({ params }: PageProps<"/w/[slug]/print/badges">) {
  const { base, access, can, read } = await openPage(params);
  if (!can("people.manage") && !can("devices.manage")) notFound();
  const t = await getTranslations("print");
  const common = await getTranslations("common");
  const people = (await read(listPeople)).filter((person) => person.active);
  return (
    <>
      <PrintHead title={t("badges_title")} note={t("badges_note")} back={`${base}/people`} />
      {people.length ? (
        <div className="flex flex-wrap gap-[4mm]">
          {people.map((person) => (
            <Card
              key={person.id}
              text={labelText.badge(person.badgeCode)}
              title={person.name}
              note={
                <>
                  {common(`roles.${person.role}`)}
                  <br />
                  {access.workspace.name}
                </>
              }
            />
          ))}
        </div>
      ) : (
        <p>{t("nobody")}</p>
      )}
    </>
  );
}
