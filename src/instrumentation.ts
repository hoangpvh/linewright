import type { Instrumentation } from "next";

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { env } = await import("@/server/env");
  const { SENTRY_DSN, APP_ENV, APP_RELEASE } = env();
  if (SENTRY_DSN) {
    const sentry = await import("@sentry/nextjs");
    const { quietOptions } = await import("@/monitoring/options");
    const { reportErrorsTo } = await import("@/server/log");
    sentry.init({ dsn: SENTRY_DSN, environment: APP_ENV, release: APP_RELEASE, ...quietOptions });
    reportErrorsTo((error, event, fields) =>
      sentry.captureException(error, { tags: { event }, extra: fields }),
    );
  }
  const { startHousekeeping } = await import("@/server/services/housekeeping");
  startHousekeeping();
}

export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  const { log } = await import("@/server/log");
  const { withoutSecrets } = await import("@/monitoring/options");
  log.error("request.failed", error, { path: withoutSecrets(request.path), route: context.routePath });
};
