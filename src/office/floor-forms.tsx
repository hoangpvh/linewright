"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  removeShift,
  retireDefectCode,
  retireLine,
  retireStation,
  storeDefectCode,
  storeLine,
  storeShift,
  storeStation,
} from "@/app/w/[slug]/floor/actions";
import type { Shift } from "@/domain/shift";
import type { LineRow, StationRow } from "@/server/services/listings";
import type { DefectCodeRow } from "@/server/services/master";
import { ActionButton } from "@/ui/action-button";
import { TextField } from "@/ui/form";
import { EditDialog } from "./edit-dialog";

const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export function LineDialog({ slug, line }: { slug: string; line?: LineRow }) {
  const t = useTranslations("floor");
  const common = useTranslations("common");
  const title = line ? t("edit_line") : t("new_line");
  return (
    <EditDialog
      button={line ? common("edit") : title}
      title={title}
      look={line ? "line" : "solid"}
      size={line ? "sm" : "md"}
      action={(values) => storeLine(slug, line?.id ?? null, values)}
    >
      <TextField name="code" label={common("code")} code maxLength={32} defaultValue={line?.code} />
      <TextField name="name" label={t("line_name")} maxLength={60} defaultValue={line?.name} />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField
          name="shiftTarget"
          label={t("target")}
          hint={t("target_hint")}
          type="number"
          min={1}
          defaultValue={line?.shiftTarget ?? 200}
        />
        <TextField
          name="stallMinutes"
          label={t("stall")}
          hint={t("stall_hint")}
          type="number"
          min={1}
          max={240}
          defaultValue={line?.stallMinutes ?? 5}
        />
      </div>
    </EditDialog>
  );
}

export function ArchiveLine({ slug, line }: { slug: string; line: LineRow }) {
  const t = useTranslations("floor");
  const router = useRouter();
  return (
    <ActionButton
      size="sm"
      action={() => retireLine(slug, line.id)}
      onDone={() => router.refresh()}
      confirm={{
        title: t("archive_line_title", { code: line.code }),
        body: t("archive_line_body"),
        button: t("archive_line"),
      }}
    >
      {t("archive_line")}
    </ActionButton>
  );
}

export function StationDialog({
  slug,
  lineId,
  station,
}: {
  slug: string;
  lineId: string;
  station?: StationRow;
}) {
  const t = useTranslations("floor");
  const common = useTranslations("common");
  const title = station ? t("edit_station") : t("new_station");
  return (
    <EditDialog
      button={station ? common("edit") : title}
      title={title}
      look={station ? "bare" : "line"}
      size="sm"
      action={(values) => storeStation(slug, station?.id ?? null, { ...values, lineId })}
    >
      <TextField name="code" label={common("code")} code maxLength={32} defaultValue={station?.code} />
      <TextField name="name" label={t("station_name")} maxLength={60} defaultValue={station?.name} />
    </EditDialog>
  );
}

export function ArchiveStation({ slug, station }: { slug: string; station: StationRow }) {
  const t = useTranslations("floor");
  const router = useRouter();
  return (
    <ActionButton
      size="sm"
      look="bare"
      action={() => retireStation(slug, station.id)}
      onDone={() => router.refresh()}
      confirm={{
        title: t("archive_station_title", { code: station.code }),
        body: t("archive_station_body"),
        button: t("archive_station"),
      }}
    >
      {t("archive_station")}
    </ActionButton>
  );
}

export function ShiftDialog({ slug, shift }: { slug: string; shift?: Shift }) {
  const t = useTranslations("floor");
  const common = useTranslations("common");
  const title = shift ? t("edit_shift") : t("new_shift");
  return (
    <EditDialog
      button={shift ? common("edit") : title}
      title={title}
      look={shift ? "bare" : "line"}
      size="sm"
      action={(values) => storeShift(slug, shift?.id ?? null, values)}
    >
      <TextField name="name" label={t("shift_name")} maxLength={40} defaultValue={shift?.name} />
      <div className="grid grid-cols-2 gap-5">
        <TextField
          name="startMinute"
          label={t("start")}
          type="time"
          defaultValue={shift && clock(shift.startMinute)}
        />
        <TextField
          name="endMinute"
          label={t("end")}
          type="time"
          defaultValue={shift && clock(shift.endMinute)}
        />
        <TextField
          name="breakStartMinute"
          label={`${t("break_start")} (${common("optional")})`}
          type="time"
          defaultValue={shift && shift.breakStartMinute !== null ? clock(shift.breakStartMinute) : ""}
        />
        <TextField
          name="breakMinutes"
          label={t("break_minutes")}
          type="number"
          min={0}
          max={240}
          defaultValue={shift?.breakMinutes ?? 0}
        />
      </div>
    </EditDialog>
  );
}

export function DeleteShift({ slug, shift }: { slug: string; shift: Shift }) {
  const t = useTranslations("floor");
  const common = useTranslations("common");
  const router = useRouter();
  return (
    <ActionButton
      size="sm"
      look="bare"
      action={() => removeShift(slug, shift.id)}
      onDone={() => router.refresh()}
      confirm={{
        title: t("delete_shift_title", { name: shift.name }),
        body: t("delete_shift_body"),
        button: common("delete"),
      }}
    >
      {common("delete")}
    </ActionButton>
  );
}

export function DefectDialog({ slug, defect }: { slug: string; defect?: DefectCodeRow }) {
  const t = useTranslations("floor");
  const common = useTranslations("common");
  const title = defect ? t("edit_defect") : t("new_defect");
  return (
    <EditDialog
      button={defect ? common("edit") : title}
      title={title}
      look={defect ? "bare" : "line"}
      size="sm"
      action={(values) => storeDefectCode(slug, defect?.id ?? null, values)}
    >
      <TextField name="code" label={common("code")} code maxLength={32} defaultValue={defect?.code} />
      <TextField name="name" label={common("name")} maxLength={60} defaultValue={defect?.name} />
    </EditDialog>
  );
}

export function ArchiveDefect({ slug, defect }: { slug: string; defect: DefectCodeRow }) {
  const t = useTranslations("floor");
  const router = useRouter();
  return (
    <ActionButton
      size="sm"
      look="bare"
      action={() => retireDefectCode(slug, defect.id)}
      onDone={() => router.refresh()}
      confirm={{
        title: t("archive_defect_title", { code: defect.code }),
        body: t("archive_defect_body"),
        button: t("archive_station"),
      }}
    >
      {t("archive_station")}
    </ActionButton>
  );
}
