import type { ErrorEvent } from "@sentry/nextjs";

const SECRET_IN_PATH = /\/(invite|reset-password)\/[^/?#\s"]+/g;

/** Addresses of invitations and password resets are secrets. They must not leave the server in an error report. */
export function withoutSecrets(text: string): string {
  return text.replace(SECRET_IN_PATH, "/$1/[removed]").replace(/[?#][^\s"]*/g, "");
}

export function scrub(event: ErrorEvent): ErrorEvent {
  if (event.request?.url) event.request.url = withoutSecrets(event.request.url);
  if (event.transaction) event.transaction = withoutSecrets(event.transaction);
  for (const crumb of event.breadcrumbs ?? []) {
    for (const key of ["url", "from", "to"])
      if (typeof crumb.data?.[key] === "string") crumb.data[key] = withoutSecrets(crumb.data[key]);
  }
  delete event.user;
  return event;
}

const VISIT_COUNTS = ["BrowserSession", "ProcessSession"];

export function withoutVisitCounts<T extends { name: string }>(integrations: T[]): T[] {
  return integrations.filter(({ name }) => !VISIT_COUNTS.includes(name));
}

/** Errors only: no traces, no session recordings, and nothing that identifies a person. */
export const quietOptions = {
  integrations: withoutVisitCounts,
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: { request: { allow: ["user-agent"] }, response: false },
    httpBodies: [],
    urlQueryParams: false,
  },
  beforeSend: scrub,
};
