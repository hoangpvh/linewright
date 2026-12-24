import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { anonymous } from "better-auth/plugins";
import { product } from "@/config/product";
import { toLocale } from "@/i18n/locales";
import { db } from "./db/client";
import * as schema from "./db/schema";
import { sendLinkEmail } from "./email";
import { env } from "./env";
import { log } from "./log";
import { mailsLeftToday } from "./rate-limit";

const SENDS_MAIL = new Set(["/sign-up/email", "/request-password-reset", "/send-verification-email"]);

function create() {
  const { APP_URL, APP_ENV, AUTH_SECRET, CLIENT_IP_HEADER } = env();
  return betterAuth({
    appName: product.name,
    baseURL: APP_URL,
    secret: AUTH_SECRET,
    database: drizzleAdapter(db(), {
      provider: "pg",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
        rateLimit: schema.authRateLimit,
      },
    }),
    user: {
      additionalFields: { locale: { type: "string", required: false, defaultValue: "en", input: true } },
      deleteUser: { enabled: false },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) =>
        sendLinkEmail("reset", user.email, url, toLocale((user as { locale?: string }).locale)),
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) =>
        sendLinkEmail("verify", user.email, url, toLocale((user as { locale?: string }).locale)),
    },
    hooks: {
      before: createAuthMiddleware(async ({ path }) => {
        if (!SENDS_MAIL.has(path) || (await mailsLeftToday())) return;
        log.warn("mails_used_up", { path });
        throw new APIError("SERVICE_UNAVAILABLE", {
          code: "MAILS_USED_UP",
          message: "No more mails can be sent today",
        });
      }),
    },
    rateLimit: {
      enabled: APP_ENV !== "test",
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 8 },
        "/sign-up/email": { window: 3600, max: 10 },
        "/request-password-reset": { window: 3600, max: 5 },
        "/send-verification-email": { window: 3600, max: 5 },
        "/get-session": false,
      },
    },
    logger: {
      level: "error",
      log: (_level, message, ...details) =>
        log.error("auth", details.find((detail) => detail instanceof Error) ?? message),
    },
    advanced: {
      cookiePrefix: "lw",
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER || "x-forwarded-for"] },
    },
    plugins: [
      anonymous({ emailDomainName: "demo.invalid", disableDeleteAnonymousUser: true }),
      nextCookies(),
    ],
  });
}

let instance: ReturnType<typeof create> | null = null;

export function auth(): ReturnType<typeof create> {
  instance ??= create();
  return instance;
}
