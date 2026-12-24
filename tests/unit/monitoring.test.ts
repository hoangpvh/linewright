import type { ErrorEvent } from "@sentry/nextjs";
import { describe, expect, it } from "vitest";
import { scrub, withoutSecrets } from "@/monitoring/options";

describe("error reports", () => {
  it("removes invitation and reset links and everything after the path", () => {
    expect(withoutSecrets("https://x.test/invite/abc123?next=1")).toBe("https://x.test/invite/[removed]");
    expect(withoutSecrets("GET /reset-password/tok-1")).toBe("GET /reset-password/[removed]");
    expect(withoutSecrets("/pair#K7Q2M9XT")).toBe("/pair");
    expect(withoutSecrets("/w/shop/orders/WO2612-001")).toBe("/w/shop/orders/WO2612-001");
  });
  it("sends nothing about the person", () => {
    const event = {
      user: { id: "1", email: "a@example.com" },
      request: { url: "https://x.test/invite/abc" },
      breadcrumbs: [{ data: { from: "/invite/abc", to: "/w/shop?q=1", status: 200 } }],
    } as unknown as ErrorEvent;
    expect(scrub(event)).toEqual({
      request: { url: "https://x.test/invite/[removed]" },
      breadcrumbs: [{ data: { from: "/invite/[removed]", to: "/w/shop", status: 200 } }],
    });
  });
});
