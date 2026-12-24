"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { storeRoute } from "@/app/w/[slug]/items/actions";
import type { StepKind } from "@/server/db/schema";
import type { RouteStep } from "@/server/services/orders";
import { Button } from "@/ui/button";
import { cx } from "@/ui/cx";
import { Icon } from "@/ui/icons";
import { RouteRail } from "@/ui/route-rail";
import { Notice } from "@/ui/status";
import { IconButton } from "./icon-button";
import { moved } from "./list";

type Named = { id: string; code: string; name: string };
type Step = {
  key: number;
  name: string;
  kind: StepKind;
  cycleSeconds: string;
  stationIds: string[];
  materialIds: string[];
};

export function RouteEditor({
  slug,
  itemId,
  lineId,
  version,
  saved,
  stations,
  materials,
}: {
  slug: string;
  itemId: string;
  lineId: string;
  version: number;
  saved: RouteStep[];
  stations: Named[];
  materials: Named[];
}) {
  const t = useTranslations("items.route");
  const common = useTranslations("common");
  const router = useRouter();
  const nextKey = useRef(saved.length);
  const usable = new Set(stations.map((s) => s.id));
  const known = new Set(materials.map((m) => m.id));
  const [steps, setSteps] = useState<Step[]>(
    saved.map((s, key) => ({
      key,
      name: s.name,
      kind: s.kind,
      cycleSeconds: String(s.cycleSeconds),
      stationIds: s.stations.map((x) => x.id).filter((id) => usable.has(id)),
      materialIds: s.materials.map((x) => x.id).filter((id) => known.has(id)),
    })),
  );
  const [dirty, setDirty] = useState(false);
  const [done, setDone] = useState<number | null>(null);
  const [failure, setFailure] = useState<{ message: string; fields: Record<string, string> } | null>(null);
  const [pending, startTransition] = useTransition();

  const change = (next: Step[]) => {
    setSteps(next);
    setDirty(true);
    setDone(null);
  };
  const edit = (index: number, part: Partial<Step>) =>
    change(steps.map((s, i) => (i === index ? { ...s, ...part } : s)));
  const toggle = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  const save = () =>
    startTransition(async () => {
      const result = await storeRoute(slug, {
        itemId,
        lineId,
        steps: steps.map(({ key: _, ...step }) => step),
      }).catch(() => null);
      if (!result?.ok) {
        setFailure(result ?? { message: common("network_error"), fields: {} });
        return;
      }
      setFailure(null);
      setDirty(false);
      setDone(result.data);
      router.refresh();
    });

  const codeOf = new Map(stations.map((s) => [s.id, s.code]));
  return (
    <div className="flex flex-col gap-5">
      {steps.length > 0 && (
        <div className="overflow-x-auto pb-1">
          <RouteRail
            label={t("title")}
            steps={steps.map((s, i) => ({
              seq: s.key,
              name: s.name || t("step", { n: i + 1 }),
              kind: s.kind,
              below: s.stationIds.map((id) => codeOf.get(id)).join(", ") || "–",
            }))}
          />
        </div>
      )}
      {failure && (
        <Notice tone="stop" role="alert">
          <p className="text-ink">{failure.message}</p>
        </Notice>
      )}
      <ol className="flex flex-col gap-3">
        {steps.map((step, index) => {
          const errorOf = (field: string) => failure?.fields[`steps.${index}.${field}`];
          const id = (field: string) => `step-${step.key}-${field}`;
          const field = (name: "name" | "cycleSeconds") => ({
            id: id(name),
            "aria-invalid": Boolean(errorOf(name)),
            "aria-describedby": errorOf(name) ? `${id(name)}-error` : undefined,
          });
          const errorText = (name: string) =>
            errorOf(name) && (
              <p id={`${id(name)}-error`} className="mt-1 text-sm font-semibold text-stop">
                {errorOf(name)}
              </p>
            );
          return (
            <li key={step.key} className="rounded border border-rule bg-sheet">
              <fieldset className="px-4 pt-3 pb-4">
                <legend className="sr-only">{t("step", { n: index + 1 })}</legend>
                <div className="mb-3 flex items-center justify-between">
                  <span className="font-head text-xl font-semibold">{t("step", { n: index + 1 })}</span>
                  <div className="flex">
                    <IconButton
                      icon="up"
                      label={t("up")}
                      disabled={index === 0}
                      onClick={() => change(moved(steps, index, -1))}
                    />
                    <IconButton
                      icon="down"
                      label={t("down")}
                      disabled={index === steps.length - 1}
                      onClick={() => change(moved(steps, index, 1))}
                    />
                    <IconButton
                      icon="cross"
                      label={t("remove")}
                      onClick={() => change(steps.filter((_, i) => i !== index))}
                    />
                  </div>
                </div>
                <div className="grid gap-4 md:grid-cols-[2fr_1fr_1fr]">
                  <div>
                    <label htmlFor={id("name")} className="mb-1.5 block text-sm font-semibold">
                      {t("name")}
                    </label>
                    <input
                      className="control"
                      maxLength={60}
                      value={step.name}
                      onChange={(e) => edit(index, { name: e.target.value })}
                      {...field("name")}
                    />
                    {errorText("name")}
                  </div>
                  <div>
                    <label htmlFor={id("kind")} className="mb-1.5 block text-sm font-semibold">
                      {t("kind")}
                    </label>
                    <select
                      id={id("kind")}
                      className="control"
                      value={step.kind}
                      onChange={(e) => edit(index, { kind: e.target.value as StepKind })}
                    >
                      <option value="process">{common("step_kind.process")}</option>
                      <option value="inspect">{common("step_kind.inspect")}</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor={id("cycleSeconds")} className="mb-1.5 block text-sm font-semibold">
                      {t("cycle")}
                    </label>
                    <input
                      className="control"
                      inputMode="numeric"
                      value={step.cycleSeconds}
                      onChange={(e) => edit(index, { cycleSeconds: e.target.value })}
                      {...field("cycleSeconds")}
                    />
                    {errorText("cycleSeconds")}
                  </div>
                </div>
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  <Chips
                    label={t("stations")}
                    options={stations}
                    chosen={step.stationIds}
                    onToggle={(x) => edit(index, { stationIds: toggle(step.stationIds, x) })}
                  />
                  {materials.length ? (
                    <Chips
                      label={t("materials")}
                      hint={t("materials_hint")}
                      options={materials}
                      chosen={step.materialIds}
                      disabled={steps.flatMap((s, i) => (i === index ? [] : s.materialIds))}
                      onToggle={(x) => edit(index, { materialIds: toggle(step.materialIds, x) })}
                    />
                  ) : (
                    <p className="text-sm text-ink-3">{t("materials_none")}</p>
                  )}
                </div>
              </fieldset>
            </li>
          );
        })}
      </ol>
      {!steps.length && <p className="text-ink-2">{t("empty")}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          look="line"
          onClick={() =>
            change([
              ...steps,
              {
                key: nextKey.current++,
                name: "",
                kind: "process",
                cycleSeconds: "60",
                stationIds: [],
                materialIds: [],
              },
            ])
          }
        >
          <Icon name="plus" size={18} />
          {t("add")}
        </Button>
        <Button disabled={!dirty || pending || !steps.length} onClick={save}>
          {pending ? common("saving") : t("save", { n: version + 1 })}
        </Button>
        <p aria-live="polite" className="text-sm font-semibold">
          {dirty && <span className="text-wait">{common("unsaved")}</span>}
          {done !== null && <span className="text-pass">{t("saved", { n: done })}</span>}
        </p>
      </div>
    </div>
  );
}

function Chips({
  label,
  hint,
  options,
  chosen,
  disabled = [],
  onToggle,
}: {
  label: string;
  hint?: string;
  options: Named[];
  chosen: string[];
  disabled?: string[];
  onToggle: (id: string) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-semibold">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((option) => {
          const on = chosen.includes(option.id);
          const off = disabled.includes(option.id);
          return (
            <label
              key={option.id}
              title={option.name}
              className={cx(
                "flex min-h-9 items-center gap-2 rounded border px-2.5 font-code text-sm has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus",
                on ? "border-ink bg-ink text-white" : "border-rule-2 bg-white",
                off && "cursor-not-allowed opacity-40",
              )}
            >
              <input
                type="checkbox"
                className="sr-only"
                checked={on}
                disabled={off}
                onChange={() => onToggle(option.id)}
              />
              {on && <Icon name="check" size={14} strokeWidth={3} />}
              {option.code}
            </label>
          );
        })}
      </div>
      {hint && <p className="mt-1.5 text-sm text-ink-3">{hint}</p>}
    </fieldset>
  );
}
