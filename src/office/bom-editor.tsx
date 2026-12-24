"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { storeBom } from "@/app/w/[slug]/items/actions";
import type { BomRow } from "@/server/services/listings";
import { Button } from "@/ui/button";
import { Icon } from "@/ui/icons";
import { Code } from "@/ui/layout";
import { Notice } from "@/ui/status";
import { IconButton } from "./icon-button";
import { moved } from "./list";

type Choice = { id: string; code: string; name: string; unit: string };
type Row = { key: number; componentId: string; qtyPer: string; scrapPct: string };

export function BomEditor({
  slug,
  itemId,
  version,
  saved,
  choices,
}: {
  slug: string;
  itemId: string;
  version: number;
  saved: BomRow[];
  choices: Choice[];
}) {
  const t = useTranslations("items.bom");
  const common = useTranslations("common");
  const router = useRouter();
  const nextKey = useRef(saved.length);
  const [rows, setRows] = useState<Row[]>(saved.map((line, key) => ({ key, ...line })));
  const [dirty, setDirty] = useState(false);
  const [done, setDone] = useState<number | null>(null);
  const [failure, setFailure] = useState<{ message: string; fields: Record<string, string> } | null>(null);
  const [pending, startTransition] = useTransition();
  const unitOf = new Map(choices.map((c) => [c.id, c.unit]));

  const change = (next: Row[]) => {
    setRows(next);
    setDirty(true);
    setDone(null);
  };
  const edit = (index: number, part: Partial<Row>) =>
    change(rows.map((row, i) => (i === index ? { ...row, ...part } : row)));
  const save = () =>
    startTransition(async () => {
      const lines = rows.map(({ componentId, qtyPer, scrapPct }) => ({
        componentId,
        qtyPer,
        scrapPct: scrapPct.trim() || "0",
      }));
      const result = await storeBom(slug, { itemId, lines }).catch(() => null);
      if (!result?.ok) {
        setFailure(result ?? { message: common("network_error"), fields: {} });
        return;
      }
      setFailure(null);
      setDirty(false);
      setDone(result.data);
      router.refresh();
    });

  const cell = (index: number, field: "componentId" | "qtyPer" | "scrapPct", label: string) => {
    const error = failure?.fields[`lines.${index}.${field}`];
    const id = `bom-${rows[index]!.key}-${field}`;
    return {
      props: {
        id,
        "aria-label": `${label}, ${index + 1}`,
        "aria-invalid": Boolean(error),
        "aria-describedby": error ? `${id}-error` : undefined,
      },
      error: error && (
        <p id={`${id}-error`} className="mt-1 text-sm font-semibold text-stop">
          {error}
        </p>
      ),
    };
  };

  if (!choices.length) return <p className="px-5 pb-5 text-ink-2">{t("need_items")}</p>;
  return (
    <div className="flex flex-col">
      {failure && (
        <div className="px-5 pb-4">
          <Notice tone="stop" role="alert">
            <p className="text-ink">{failure.message}</p>
          </Notice>
        </div>
      )}
      {rows.length ? (
        <table className="data min-w-[44rem]">
          <thead>
            <tr>
              <th className="w-1/2">{t("component")}</th>
              <th>{t("qty")}</th>
              <th>{t("scrap")}</th>
              <th>
                <span className="sr-only">{common("edit")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const component = cell(index, "componentId", t("component"));
              const qty = cell(index, "qtyPer", t("qty"));
              const scrap = cell(index, "scrapPct", t("scrap"));
              return (
                <tr key={row.key} className="align-top">
                  <td>
                    <select
                      className="control"
                      value={row.componentId}
                      onChange={(e) => edit(index, { componentId: e.target.value })}
                      {...component.props}
                    >
                      <option value="">{t("choose")}</option>
                      {choices.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.code} – {c.name}
                        </option>
                      ))}
                    </select>
                    {component.error}
                  </td>
                  <td>
                    <div className="flex items-center gap-2">
                      <input
                        className="control w-28!"
                        inputMode="decimal"
                        value={row.qtyPer}
                        onChange={(e) => edit(index, { qtyPer: e.target.value })}
                        {...qty.props}
                      />
                      <span className="text-sm text-ink-2">{unitOf.get(row.componentId)}</span>
                    </div>
                    {qty.error}
                  </td>
                  <td>
                    <input
                      className="control w-24!"
                      inputMode="decimal"
                      value={row.scrapPct}
                      onChange={(e) => edit(index, { scrapPct: e.target.value })}
                      {...scrap.props}
                    />
                    {scrap.error}
                  </td>
                  <td>
                    <div className="flex justify-end">
                      <IconButton
                        icon="up"
                        label={t("up")}
                        disabled={index === 0}
                        onClick={() => change(moved(rows, index, -1))}
                      />
                      <IconButton
                        icon="down"
                        label={t("down")}
                        disabled={index === rows.length - 1}
                        onClick={() => change(moved(rows, index, 1))}
                      />
                      <IconButton
                        icon="cross"
                        label={t("remove", { n: index + 1 })}
                        onClick={() => change(rows.filter((_, i) => i !== index))}
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="px-5 pb-4 text-ink-2">{t("empty")}</p>
      )}
      <div className="flex flex-wrap items-center gap-3 border-t border-rule px-5 py-4">
        <Button
          look="line"
          onClick={() =>
            change([...rows, { key: nextKey.current++, componentId: "", qtyPer: "1", scrapPct: "0" }])
          }
        >
          <Icon name="plus" size={18} />
          {t("add")}
        </Button>
        <Button disabled={!dirty || pending || !rows.length} onClick={save}>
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

export function BomTable({ lines }: { lines: BomRow[] }) {
  const t = useTranslations("items.bom");
  return (
    <table className="data">
      <thead>
        <tr>
          <th>{t("component")}</th>
          <th className="num">{t("qty")}</th>
          <th className="num">{t("scrap")}</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((line) => (
          <tr key={line.componentId}>
            <td>
              <Code>{line.code}</Code>
              <span className="ml-3 text-ink-2">{line.name}</span>
            </td>
            <td className="num">
              {line.qtyPer} {line.unit}
            </td>
            <td className="num">{line.scrapPct}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
