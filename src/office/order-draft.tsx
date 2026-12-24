import { useFormatter, useTranslations } from "next-intl";
import type { Requirement } from "@/domain/bom";
import type { ReleaseProblem, RouteStep } from "@/server/services/orders";
import { LinkButton } from "@/ui/button";
import { Code, Panel } from "@/ui/layout";
import { RouteRail } from "@/ui/route-rail";
import { Notice } from "@/ui/status";

export type NamedRequirement = Requirement & { code: string; name: string; unit: string };

function useProblemText() {
  const t = useTranslations("orders.problems");
  return (problem: ReleaseProblem): string => {
    if (problem.kind === "no_routing") return t("no_routing");
    if (problem.kind === "step_without_station") return t("step_without_station", { step: problem.step });
    if (problem.kind === "material_not_in_bom")
      return t("material_not_in_bom", { step: problem.step, code: problem.code });
    const found = problem.problem;
    if (found.problem === "no_bom") return t("no_bom", { code: found.code });
    if (found.problem === "cycle") return t("cycle", { path: found.path.join(" → ") });
    return t("too_deep");
  };
}

export function ReleaseCheck({ problems, productHref }: { problems: ReleaseProblem[]; productHref: string }) {
  const t = useTranslations("orders");
  const text = useProblemText();
  if (!problems.length) return <Notice tone="pass" title={t("ready")} />;
  return (
    <Notice tone="wait" title={t("not_ready")}>
      <ul className="mt-1 list-[square] pl-5">
        {problems.map((problem) => (
          <li key={text(problem)}>{text(problem)}</li>
        ))}
      </ul>
      <LinkButton href={productHref} look="line" size="sm" className="mt-3">
        {t("problems.fix")}
      </LinkButton>
    </Notice>
  );
}

export function NeedTable({ needs, qty }: { needs: NamedRequirement[]; qty: number }) {
  const t = useTranslations("items.need");
  const common = useTranslations("common");
  const format = useFormatter();
  const number = (value: number) => format.number(value, { maximumFractionDigits: 4 });
  return (
    <table className="data">
      <thead>
        <tr>
          <th>{common("material")}</th>
          <th className="num">{t("exact")}</th>
          <th className="num">{t("rounded")}</th>
          <th>{common("unit")}</th>
        </tr>
      </thead>
      <tbody>
        {needs.map((need) => (
          <tr key={need.itemId}>
            <td>
              <Code>{need.code}</Code>
              <span className="ml-3 text-ink-2">{need.name}</span>
            </td>
            <td className="num text-ink-2">{number(Number(need.qtyPerUnit) * qty)}</td>
            <td className="num font-semibold">{number(Number(need.qtyRequired))}</td>
            <td>{need.unit}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function RoutePreview({ steps }: { steps: RouteStep[] }) {
  const t = useTranslations("orders");
  return (
    <Panel title={t("route")}>
      <div className="overflow-x-auto pb-1">
        <RouteRail
          label={t("route")}
          steps={steps.map((s) => ({ ...s, below: <Code>{s.stations.map((x) => x.code).join(", ")}</Code> }))}
        />
      </div>
    </Panel>
  );
}
