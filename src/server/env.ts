import "server-only";
import { z } from "zod";

const schema = z.object({
  APP_URL: z.url(),
  APP_ENV: z.enum(["development", "test", "staging", "production"]),
  DATABASE_URL: z.string().min(1),
  AUTH_SECRET: z.string().min(32),
  SMTP_URL: z.string().min(1),
  MAIL_FROM: z.string().min(1),
  CLIENT_IP_HEADER: z.string().default(""),
  CONTACT_EMAIL: z.email(),
  SENTRY_DSN: z.string().default(""),
  APP_RELEASE: z.string().default("local"),
});

let parsed: z.infer<typeof schema> | null = null;

/** Read on first use, not on import, so that the image can be built without secrets. */
export function env(): z.infer<typeof schema> {
  parsed ??= schema.parse(process.env);
  return parsed;
}
