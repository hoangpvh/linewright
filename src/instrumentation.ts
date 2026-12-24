import type { Instrumentation } from "next";

const FLUSH_MS = 2000;

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { env } = await import("@/server/env");
  const { SENTRY_DSN, APP_ENV, APP_RELEASE, CRON_SECRET } = env();
  if (SENTRY_DSN) {
    const sentry = await import("@sentry/nextjs");
    const { quietOptions, withoutVisitCounts } = await import("@/monitoring/options");
    const { reportErrorsTo } = await import("@/server/log");
    sentry.init({
      dsn: SENTRY_DSN,
      environment: APP_ENV,
      release: APP_RELEASE,
      ...quietOptions,
      integrations: (defaults) => [
        ...withoutVisitCounts(defaults).filter(({ name }) => name !== "Http"),
        sentry.httpIntegration({ sessions: false, disableIncomingRequestSpans: true }),
      ],
    });
    const { waitUntil } = await import("@vercel/functions");
    reportErrorsTo((error, event, fields) => {
      sentry.captureException(error, { tags: { event }, extra: fields });
      waitUntil(sentry.flush(FLUSH_MS));
    });
  }
  if (!CRON_SECRET) {
    const { startHousekeeping } = await import("@/server/services/housekeeping");
    startHousekeeping();
  }
}

export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  const { log } = await import("@/server/log");
  const { withoutSecrets } = await import("@/monitoring/options");
  log.error("request.failed", error, { path: withoutSecrets(request.path), route: context.routePath });
};
