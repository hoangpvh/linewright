import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { InviteButton, PersonDialog } from "@/office/people-forms";
import { roles } from "@/server/db/schema";
import { listPeople, type Person } from "@/server/services/people";
import { openPage } from "@/server/web";
import { LinkButton } from "@/ui/button";
import { cx } from "@/ui/cx";
import { Code, PageHead, Panel } from "@/ui/layout";
import { Status } from "@/ui/status";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("people"))("title") };
}

export default async function PeoplePage({ params }: PageProps<"/w/[slug]/people">) {
  const { slug, base, access, can, read } = await openPage(params);
  const t = await getTranslations("people");
  const common = await getTranslations("common");
  const people = await read(listPeople);
  const manage = can("people.manage");
  const showBadges = manage || can("devices.manage");
  const login = (person: Person) => {
    if (person.hasLogin) return person.email ?? t("demo_login");
    return person.invited ? t("invited") : t("no_login");
  };
  return (
    <>
      <PageHead title={t("title")} note={t("note")}>
        {showBadges && (
          <LinkButton look="line" href={`${base}/print/badges`}>
            {t("print")}
          </LinkButton>
        )}
        {manage && <PersonDialog slug={slug} />}
      </PageHead>
      <Panel flush>
        <table className="data">
          <thead>
            <tr>
              <th>{common("name")}</th>
              <th>{t("role")}</th>
              {showBadges && <th>{t("badge")}</th>}
              {manage && <th>{t("login")}</th>}
              {manage && (
                <th>
                  <span className="sr-only">{common("edit")}</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {people.map((person) => (
              <tr key={person.id} className={cx(!person.active && "text-ink-3")}>
                <td>
                  <span className="font-semibold">{person.name}</span>
                  {person.id === access.member.id && <span className="ml-2 text-ink-3">({t("you")})</span>}
                  {!person.active && (
                    <div>
                      <Status tone="idle">{t("inactive")}</Status>
                    </div>
                  )}
                </td>
                <td>{common(`roles.${person.role}`)}</td>
                {showBadges && (
                  <td>
                    <Code>{person.badgeCode}</Code>
                  </td>
                )}
                {manage && <td className="text-ink-2">{login(person)}</td>}
                {manage && (
                  <td>
                    <div className="flex justify-end gap-1">
                      <PersonDialog slug={slug} person={person} />
                      {!person.hasLogin && person.active && <InviteButton slug={slug} person={person} />}
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <Panel title={t("roles_title")}>
        <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-[auto_1fr]">
          {roles.map((role) => (
            <div key={role} className="contents">
              <dt className="font-semibold">{common(`roles.${role}`)}</dt>
              <dd className="text-ink-2">{t(`roles.${role}`)}</dd>
            </div>
          ))}
        </dl>
      </Panel>
    </>
  );
}
