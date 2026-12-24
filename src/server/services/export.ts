import "server-only";
import { sql } from "drizzle-orm";
import { asUser, db, inWorkspace, rows } from "../db/client";

/** Tables of a workshop, and the columns that are secrets or only make sense inside this system. */
const TABLES: Record<string, string[]> = {
  workspace: [],
  member: ["user_id"],
  shift: [],
  line: [],
  station: [],
  item: [],
  bom: [],
  bom_line: [],
  routing: [],
  routing_step: [],
  routing_step_station: [],
  routing_step_material: [],
  defect_code: [],
  lot: [],
  work_order: [],
  work_order_material: [],
  work_order_step: [],
  work_order_step_station: [],
  unit: [],
  unit_event: [],
  unit_material: [],
  defect: [],
  terminal: ["token_hash"],
  station_lot: [],
  scan_event: [],
  audit_log: [],
};

export const exportedTables = Object.keys(TABLES);
const PAGE = 2000;

/** Streams one JSON document. All tables are read from the same snapshot, so the references in it fit together. */
export function exportWorkspace(workspaceId: string): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  const write = (text: string) => writer.write(encoder.encode(text));
  void inWorkspace(workspaceId, async (tx) => {
    await write(`{"format":"linewright-export-1","exportedAt":${JSON.stringify(new Date().toISOString())}`);
    for (const [table, hidden] of Object.entries(TABLES)) {
      await write(`,\n${JSON.stringify(table)}:[`);
      for (let offset = 0; ; offset += PAGE) {
        const page = await rows<{ row: unknown }>(
          tx,
          sql`
          select to_jsonb(t) - ${`{${hidden.join(",")}}`}::text[] as row from ${sql.identifier(table)} t order by t limit ${PAGE} offset ${offset}`,
        );
        await write(page.map(({ row }, i) => `${offset + i ? ",\n" : "\n"}${JSON.stringify(row)}`).join(""));
        if (page.length < PAGE) break;
      }
      await write("]");
    }
    await write("\n}\n");
  }).then(
    () => writer.close(),
    (error) => writer.abort(error),
  );
  return readable;
}

export async function exportAccount(userId: string) {
  const own = await db().transaction((tx) =>
    rows<{ profile: unknown; sessions: unknown }>(
      tx,
      sql`
      select jsonb_build_object('name', name, 'email', email, 'emailVerified', email_verified, 'language', locale, 'createdAt', created_at) as profile,
        coalesce((select jsonb_agg(jsonb_build_object('createdAt', s.created_at, 'expiresAt', s.expires_at, 'ipAddress', s.ip_address, 'userAgent', s.user_agent))
          from session s where s.user_id = u.id), '[]') as sessions
      from "user" u where u.id = ${userId}`,
    ),
  );
  const memberships = await asUser(userId, (tx) =>
    rows(
      tx,
      sql`
      select w.name as workspace, m.name, m.role, m.badge_code as "badgeCode", m.active, m.created_at as "joinedAt"
      from member m join workspace w on w.id = m.workspace_id where m.user_id = ${userId}`,
    ),
  );
  return { format: "linewright-account-1", exportedAt: new Date().toISOString(), ...own[0], memberships };
}
