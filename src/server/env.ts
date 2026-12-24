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
  /** Empty: the site is open. Read in the proxy. */
  BASIC_AUTH: z
    .string()
    .regex(/^([^:]+:.{12,})?$/, "Write it as name:password, with at least 12 characters in the password")
    .default(""),
  APP_RELEASE: z.string().default("local"),
  /** How long one live connection lasts. Must be shorter than the time limit of the host. */
  STREAM_SECONDS: z.coerce.number().int().min(20).default(900),
  /** Zero: no limit. Beyond it, boards refresh every half minute until the month is over. */
  LIVE_STREAMS_PER_MONTH: z.coerce.number().int().min(0).default(0),
  /** Zero: no limit. Beyond it, whoever needs a mail is asked to come back tomorrow. */
  MAILS_PER_DAY: z.coerce.number().int().min(0).default(0),
  /** Set where the host calls /api/housekeeping. Otherwise the server cleans up on a timer of its own. */
  CRON_SECRET: z.string().default(""),
});

let parsed: z.infer<typeof schema> | null = null;

/** Read on first use, not on import, so that the image can be built without secrets. */
export function env(): z.infer<typeof schema> {
  parsed ??= schema.parse(process.env);
  return parsed;
}
