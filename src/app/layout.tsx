import type { Metadata, Viewport } from "next";
import { Barlow, Barlow_Condensed, JetBrains_Mono } from "next/font/google";
import { getLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { product } from "@/config/product";
import { ClientMessages } from "@/i18n/client-messages";
import "./globals.css";

const barlow = Barlow({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-barlow",
});
const barlowCondensed = Barlow_Condensed({
  subsets: ["latin", "vietnamese"],
  weight: ["500", "600", "700"],
  variable: "--font-barlow-condensed",
});
const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["500", "700"],
  variable: "--font-jetbrains",
});

export const metadata: Metadata = {
  title: { default: product.name, template: `%s · ${product.name}` },
  applicationName: product.name,
};
export const viewport: Viewport = { themeColor: "#1c2823", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang={await getLocale()}
      className={`${barlow.variable} ${barlowCondensed.variable} ${jetbrains.variable}`}
    >
      <body>
        <ClientMessages of={["common"]}>{children}</ClientMessages>
      </body>
    </html>
  );
}
