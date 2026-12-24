type Monitor = typeof import("@sentry/nextjs");

let monitor: Promise<Monitor> | null = null;

/** The library is loaded only where error reporting is switched on, so that others do not download it. */
export function startMonitoring(options: { dsn: string; environment?: string; release?: string }): void {
  monitor = Promise.all([import("@sentry/nextjs"), import("./options")]).then(
    ([sentry, { quietOptions }]) => {
      sentry.init({ ...options, ...quietOptions });
      return sentry;
    },
  );
  monitor.catch(() => {});
}

export function reportError(error: unknown): void {
  void monitor?.then((sentry) => sentry.captureException(error)).catch(() => {});
}
