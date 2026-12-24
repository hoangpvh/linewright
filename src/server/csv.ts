const BYTE_ORDER_MARK = "\uFEFF";
const STARTS_FORMULA = /^[=+\-@\t\r]/;

function cell(value: string): string {
  const safe = STARTS_FORMULA.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** Excel needs the mark to read UTF-8, and would run a text that starts like a formula. */
export function csv(header: string[], lines: string[][]): string {
  return BYTE_ORDER_MARK + [header, ...lines].map((line) => line.map(cell).join(",")).join("\r\n");
}

export function csvResponse(name: string, body: string): Response {
  return new Response(body, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${name.replace(/[^\w.-]/g, "_")}.csv"`,
      "cache-control": "no-store",
    },
  });
}
