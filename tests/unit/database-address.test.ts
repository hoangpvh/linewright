import { describe, expect, it } from "vitest";
import { appAddress, assertOwnerAddress } from "../../scripts/database-address.ts";

const direct = "postgresql://owner:pw@ep-one.example.com/neondb?sslmode=require&channel_binding=require";

describe("the address of a hosted database", () => {
  it("is accepted when it is direct, and refused when it is pooled or incomplete", () => {
    expect(() => assertOwnerAddress(direct)).not.toThrow();
    expect(() => assertOwnerAddress(direct.replace("ep-one", "ep-one-pooler"))).toThrow(/pooled/);
    expect(() => assertOwnerAddress("postgresql://ep-one.example.com/neondb")).toThrow(/not the full/);
  });

  it("gives the app its own role and a verified connection", () => {
    expect(appAddress(direct, "secret")).toBe(
      "postgresql://linewright_app:secret@ep-one.example.com/neondb?sslmode=verify-full",
    );
  });
});
