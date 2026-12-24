import { getTranslations } from "next-intl/server";
import { currentUser, findAccess, inAccess } from "@/server/access";
import { csv, csvResponse } from "@/server/csv";
import { withinLimit } from "@/server/rate-limit";
import { traceLot, unitsWithLot } from "@/server/services/trace";

export async function GET(_request: Request, { params }: RouteContext<"/w/[slug]/lots/[code]/csv">) {
  const { slug, code } = await params;
  const user = await currentUser();
  const access = user && (await findAccess(user.id, slug));
  if (!access) return new Response(null, { status: 404 });
  if (!(await withinLimit("export", user.id))) return new Response(null, { status: 429 });
  const units = await inAccess(access, async (tx) => {
    const lot = await traceLot(tx, decodeURIComponent(code));
    return lot && unitsWithLot(tx, lot.id);
  });
  if (!units) return new Response(null, { status: 404 });
  const t = await getTranslations("common");
  const lots = await getTranslations("lots");
  return csvResponse(
    `lot-${code}`,
    csv(
      [t("serial"), t("status"), t("order"), t("product"), lots("station"), lots("at")],
      units.map((u) => [
        u.serial,
        t(`unit_status.${u.status}`),
        u.orderCode,
        u.itemCode,
        u.station,
        new Date(u.at).toISOString(),
      ]),
    ),
  );
}
