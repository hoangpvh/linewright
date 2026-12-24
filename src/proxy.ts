import { type NextRequest, NextResponse } from "next/server";
import { askForLogin, isLockedOut } from "@/server/site-lock";

function contentSecurityPolicy(nonce: string): string {
  const development = process.env.NODE_ENV === "development";
  const sentry = process.env.SENTRY_DSN ? new URL(process.env.SENTRY_DSN).origin : "";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'${development ? " 'unsafe-eval'" : ""}`,
    // React writes style attributes for bar lengths and rail positions. They cannot run code.
    `style-src 'self' ${development ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self' ${sentry}`.trim(),
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export function proxy(request: NextRequest) {
  if (isLockedOut(request, process.env.BASIC_AUTH ?? "")) return askForLogin();
  const policy = contentSecurityPolicy(Buffer.from(crypto.randomUUID()).toString("base64"));
  const headers = new Headers(request.headers);
  headers.set("content-security-policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("content-security-policy", policy);
  return response;
}

export const config = {
  matcher: [
    {
      source:
        "/((?!api/(?:health|ready|housekeeping)$|_next/static/|_next/image|wasm/|icon\\.svg$|sw\\.js$).*)",
    },
  ],
};
