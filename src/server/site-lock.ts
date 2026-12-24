import { createHash, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

const digest = (text: string) => createHash("sha256").update(text).digest();

/**
 * One name and password in front of the whole site, as "name:password". Empty: the site is open.
 *
 * Paired devices are let through to their own check. They run for months without anybody who could type a password,
 * and a tablet takes a 401 as "disconnected for good". Server actions answer on every path, so they are not let through.
 */
export function isLockedOut(request: NextRequest, login: string): boolean {
  if (!login) return false;
  if (request.nextUrl.pathname.startsWith("/t/") && !request.headers.has("next-action")) return false;
  const [scheme, value = ""] = (request.headers.get("authorization") ?? "").split(" ");
  const given = scheme?.toLowerCase() === "basic" ? Buffer.from(value, "base64").toString("utf8") : "";
  return !timingSafeEqual(digest(given), digest(login));
}

export function askForLogin(): Response {
  return new Response("This site asks for a name and a password.\nTrang này cần tên và mật khẩu.\n", {
    status: 401,
    headers: {
      "www-authenticate": 'Basic realm="Linewright", charset="UTF-8"',
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
