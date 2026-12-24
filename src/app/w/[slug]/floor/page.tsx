import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ConnectDevice, DeviceList } from "@/office/devices";
import {
  ArchiveDefect,
  ArchiveLine,
  ArchiveStation,
  DefectDialog,
  DeleteShift,
  LineDialog,
  ShiftDialog,
  StationDialog,
} from "@/office/floor-forms";
import { env } from "@/server/env";
import { listShifts } from "@/server/services/floor";
import { listLines } from "@/server/services/listings";
import { listDefectCodes } from "@/server/services/master";
import { openPage } from "@/server/web";
import { LinkButton } from "@/ui/button";
import { Code, Empty, PageHead, Panel } from "@/ui/layout";

const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("floor"))("title") };
}

export default async function FloorPage({ params }: PageProps<"/w/[slug]/floor">) {
  const { slug, base, zone, can, read } = await openPage(params);
  const t = await getTranslations("floor");
  const common = await getTranslations("common");
  const { lines, shifts, defects } = await read(async (tx) => ({
    lines: await listLines(tx),
    shifts: await listShifts(tx),
    defects: await listDefectCodes(tx),
  }));
  const manage = can("floor.manage");
  const connect = can("devices.manage");
  const address = `${new URL(env().APP_URL).host}/pair`;
  return (
    <>
      <PageHead title={t("title")} note={t("note")}>
        {manage && lines.length > 0 && <LineDialog slug={slug} />}
      </PageHead>
      {!lines.length && (
        <Panel>
          <Empty title={t("empty")} action={manage && <LineDialog slug={slug} />}>
            {t("empty_note")}
          </Empty>
        </Panel>
      )}
      {lines.map((line) => (
        <Panel
          key={line.id}
          flush
          title={
            <>
              <Code className="mr-2 text-xl">{line.code}</Code>
              {line.name}
            </>
          }
          note={t("line_facts", { target: line.shiftTarget, stall: line.stallMinutes })}
          actions={
            manage && (
              <>
                <ArchiveLine slug={slug} line={line} />
                <LineDialog slug={slug} line={line} />
                <StationDialog slug={slug} lineId={line.id} />
              </>
            )
          }
        >
          {line.stations.length ? (
            <table className="data">
              <thead>
                <tr>
                  <th>{common("station")}</th>
                  <th>{t("running")}</th>
                  <th>{t("device")}</th>
                  {(manage || connect) && (
                    <th>
                      <span className="sr-only">{common("edit")}</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {line.stations.map((station) => (
                  <tr key={station.id}>
                    <td>
                      <Code className="font-bold">{station.code}</Code>
                      <p className="text-sm text-ink-2">{station.name}</p>
                    </td>
                    <td>{station.order ? <Code>{station.order}</Code> : "–"}</td>
                    <td>
                      <DeviceList slug={slug} kind="station" devices={station.devices} mayManage={connect} />
                    </td>
                    {(manage || connect) && (
                      <td>
                        <div className="flex justify-end gap-1">
                          {manage && (
                            <>
                              <ArchiveStation slug={slug} station={station} />
                              <StationDialog slug={slug} lineId={line.id} station={station} />
                            </>
                          )}
                          {connect && (
                            <ConnectDevice
                              slug={slug}
                              target={{ kind: "station", stationId: station.id }}
                              code={station.code}
                              address={address}
                              zone={zone}
                            />
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="border-t border-rule px-5 py-6 text-ink-2">{t("no_stations")}</p>
          )}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-rule px-5 py-3">
            <h3 className="font-body text-sm font-semibold">{t("boards")}</h3>
            <div className="flex-1">
              <DeviceList slug={slug} kind="board" devices={line.boards} mayManage={connect} />
            </div>
            {connect && (
              <ConnectDevice
                slug={slug}
                target={{ kind: "board", lineId: line.id }}
                code={line.code}
                address={address}
                zone={zone}
              />
            )}
          </div>
        </Panel>
      ))}
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Panel
          title={t("shifts")}
          note={t("shifts_note", { timezone: zone.replaceAll("_", " ") })}
          flush
          actions={manage && <ShiftDialog slug={slug} />}
        >
          <table className="data">
            <thead>
              <tr>
                <th>{common("name")}</th>
                <th>{t("start")}</th>
                <th>{t("end")}</th>
                <th>{t("break_start")}</th>
                {manage && (
                  <th>
                    <span className="sr-only">{common("edit")}</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {shifts.map((shift) => (
                <tr key={shift.id}>
                  <td className="font-semibold">{shift.name}</td>
                  <td>{clock(shift.startMinute)}</td>
                  <td>{clock(shift.endMinute)}</td>
                  <td>
                    {shift.breakStartMinute === null
                      ? t("no_break")
                      : t("break_value", {
                          start: clock(shift.breakStartMinute),
                          minutes: shift.breakMinutes,
                        })}
                  </td>
                  {manage && (
                    <td>
                      <div className="flex justify-end">
                        {shifts.length > 1 && <DeleteShift slug={slug} shift={shift} />}
                        <ShiftDialog slug={slug} shift={shift} />
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <Panel
          title={t("defects")}
          note={t("defects_note")}
          flush
          actions={
            <>
              {defects.length > 0 && (
                <LinkButton look="line" size="sm" href={`${base}/print/cards`}>
                  {t("cards")}
                </LinkButton>
              )}
              {manage && <DefectDialog slug={slug} />}
            </>
          }
        >
          {defects.length ? (
            <table className="data">
              <thead>
                <tr>
                  <th>{common("code")}</th>
                  <th>{common("name")}</th>
                  {manage && (
                    <th>
                      <span className="sr-only">{common("edit")}</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {defects.map((defect) => (
                  <tr key={defect.id}>
                    <td>
                      <Code className="font-bold">{defect.code}</Code>
                    </td>
                    <td>{defect.name}</td>
                    {manage && (
                      <td>
                        <div className="flex justify-end">
                          <ArchiveDefect slug={slug} defect={defect} />
                          <DefectDialog slug={slug} defect={defect} />
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="border-t border-rule px-5 py-6 text-ink-2">{t("no_defects")}</p>
          )}
        </Panel>
      </div>
    </>
  );
}
