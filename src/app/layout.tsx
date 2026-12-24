import type { Metadata, Viewport } from "next";
import { Barlow, Barlow_Condensed, JetBrains_Mono } from "next/font/google";
import { connection } from "next/server";
import { getLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { product } from "@/config/product";
import { ClientMessages } from "@/i18n/client-messages";
import { env } from "@/server/env";
import "./globals.css";

// Only the listed subsets are preloaded. The browser fetches the Vietnamese ones when a page needs them.
const barlow = Barlow({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-barlow",
});
const barlowCondensed = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-barlow-condensed",
});
const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["500", "700"],
  preload: false,
  variable: "--font-jetbrains",
});

export const metadata: Metadata = {
  title: { default: product.name, template: `%s · ${product.name}` },
  applicationName: product.name,
};
export const viewport: Viewport = { themeColor: "#1c2823", width: "device-width", initialScale: 1 };

/** Read when the server runs, not when it is built: staging and production use the same image. */
function monitoring() {
  const { SENTRY_DSN, APP_ENV, APP_RELEASE } = env();
  if (!SENTRY_DSN) return {};
  return { "data-error-dsn": SENTRY_DSN, "data-environment": APP_ENV, "data-release": APP_RELEASE };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  await connection();
  return (
    <html
      {...monitoring()}
      lang={await getLocale()}
      className={`${barlow.variable} ${barlowCondensed.variable} ${jetbrains.variable}`}
    >
      <body>
        <ClientMessages of={["common"]}>{children}</ClientMessages>
      </body>
    </html>
  );
}
