import type { Metadata } from "next";
import Image from "next/image";
import { getLocale, getTranslations } from "next-intl/server";
import { product } from "@/config/product";
import { currentUser } from "@/server/access";
import { LinkButton } from "@/ui/button";
import { OpenDemo } from "@/ui/open-demo";
import { Mark } from "@/ui/status";
import { TrySkipping } from "@/ui/try-skipping";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("landing");
  const title = `${product.name}: ${t("meta_title")}`;
  const description = t("meta_description");
  return { title: { absolute: title }, description, openGraph: { title, description, type: "website" } };
}

const QUESTIONS = [
  { key: "q1", shot: "board" },
  { key: "q2", shot: "station" },
  { key: "q3", shot: "lot" },
  { key: "q4", shot: "offline" },
] as const;
const NEEDS = ["n1", "n2", "n3"] as const;

export default async function HomePage() {
  const t = await getTranslations("landing");
  const locale = await getLocale();
  const user = await currentUser();
  return (
    <>
      <section className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-14 *:min-w-0 lg:grid-cols-[1fr_1.05fr] lg:py-24">
        <div>
          <h1 className="text-5xl font-bold sm:text-6xl xl:text-7xl">{t("title")}</h1>
          <p className="mt-6 max-w-[56ch] text-lg text-ink-2">{t("lead", { product: product.name })}</p>
          <div className="mt-8 flex flex-wrap items-start gap-3">
            <OpenDemo note />
            {!user && (
              <LinkButton href="/sign-up" look="line" className="min-h-13 px-6 text-lg">
                {t("sign_up")}
              </LinkButton>
            )}
          </div>
        </div>
        <div>
          <h2 className="text-2xl">{t("try.title")}</h2>
          <p className="mt-1 mb-4 max-w-[60ch] text-ink-2">{t("try.note")}</p>
          <TrySkipping />
        </div>
      </section>

      <section className="border-y border-rule bg-panel">
        <div className="mx-auto max-w-7xl px-5 py-14 lg:py-20">
          <h2 className="max-w-[18ch] text-4xl sm:text-5xl">{t("questions.title")}</h2>
          <dl className="mt-10 grid gap-x-12 gap-y-14 md:grid-cols-2">
            {QUESTIONS.map(({ key, shot }) => (
              <div key={key} className="flex flex-col">
                <dt className="border-t-2 border-ink pt-4 font-head text-2xl font-semibold">
                  {t(`questions.${key}.q`)}
                </dt>
                <dd className="mt-2 flex flex-1 flex-col justify-between gap-5">
                  <p className="max-w-[58ch] text-ink-2">{t(`questions.${key}.a`)}</p>
                  <Image
                    src={`/shots/${locale}/${shot}.webp`}
                    alt={t(`shots.${shot}`)}
                    width={1280}
                    height={800}
                    unoptimized
                    className="h-auto w-full rounded border border-ink"
                  />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-12 px-5 py-14 lg:grid-cols-[1.4fr_1fr] lg:py-20">
        <div>
          <h2 className="text-3xl">{t("needs.title")}</h2>
          <ul className="mt-5 flex flex-col gap-4">
            {NEEDS.map((key) => (
              <li key={key} className="flex max-w-[62ch] gap-3">
                <Mark tone="pass" className="mt-2 text-pass" />
                {t(`needs.${key}`)}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="text-3xl">{t("scope.title")}</h2>
          <p className="mt-5 text-ink-2">{t("scope.body")}</p>
        </div>
      </section>
    </>
  );
}
