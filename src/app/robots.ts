import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { env } from "@/server/env";

export default async function robots(): Promise<MetadataRoute.Robots> {
  await connection();
  const { APP_ENV } = env();
  return {
    rules: {
      userAgent: "*",
      disallow: APP_ENV === "production" ? ["/api/", "/board/", "/t/", "/w/"] : "/",
    },
  };
}
