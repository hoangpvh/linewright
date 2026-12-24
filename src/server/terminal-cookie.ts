import "server-only";
import { cookies } from "next/headers";
import type { PairedDevice } from "./services/floor";

const YEAR = 365 * 86_400;

const cookieName = (terminalId: string) => `lw_t_${terminalId}`;

/** Each station lives under its own path, so one browser can hold several stations without mixing them up. */
export async function rememberTerminal({ terminalId, token }: PairedDevice): Promise<string> {
  const path = `/t/${terminalId}`;
  (await cookies()).set(cookieName(terminalId), token, {
    path,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.APP_URL?.startsWith("https:"),
    maxAge: YEAR,
  });
  return path;
}

export async function terminalToken(terminalId: string): Promise<string | undefined> {
  return (await cookies()).get(cookieName(terminalId))?.value;
}
