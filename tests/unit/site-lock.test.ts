import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { config, proxy } from "@/proxy";

const LOGIN = "xưởng:a long: password";
const basic = (login: string) => ({ authorization: `Basic ${Buffer.from(login).toString("base64")}` });
const statusOf = (path: string, headers: Record<string, string> = {}) =>
  proxy(new NextRequest(`https://x.test${path}`, { headers })).status;
const isSeen = (url: string) => unstable_doesMiddlewareMatch({ config, nextConfig: {}, url });

afterEach(() => vi.unstubAllEnvs());

describe("the lock in front of the site", () => {
  it("is open without a login", () => {
    vi.stubEnv("BASIC_AUTH", "");
    expect(statusOf("/")).toBe(200);
  });
  it("asks for the login and accepts only the right one", () => {
    vi.stubEnv("BASIC_AUTH", LOGIN);
    const refused = proxy(new NextRequest("https://x.test/sign-up"));
    expect(refused.status).toBe(401);
    expect(refused.headers.get("www-authenticate")).toContain("Basic");
    expect(statusOf("/", basic("xưởng:another password"))).toBe(401);
    expect(statusOf("/", basic(""))).toBe(401);
    expect(statusOf("/", { authorization: "Bearer abc" })).toBe(401);
    expect(statusOf("/", basic(LOGIN))).toBe(200);
  });
  it("lets paired devices through, but no server action on their paths", () => {
    vi.stubEnv("BASIC_AUTH", LOGIN);
    expect(statusOf("/t/01/api/state")).toBe(200);
    expect(statusOf("/t/01")).toBe(200);
    expect(statusOf("/t/01", { "next-action": "abc" })).toBe(401);
    expect(statusOf("/tables")).toBe(401);
  });
  it("sees every path except files and the technical addresses", () => {
    for (const path of [
      "/",
      "/pair",
      "/w/shop/orders/a.webmanifest",
      "/api/auth/sign-in/email",
      "/api/later",
      "/robots.txt",
    ])
      expect(isSeen(path), path).toBe(true);
    for (const path of [
      "/api/health",
      "/api/ready",
      "/api/housekeeping",
      "/_next/static/a.js",
      "/sw.js",
      "/icon.svg",
    ])
      expect(isSeen(path), path).toBe(false);
  });
});
