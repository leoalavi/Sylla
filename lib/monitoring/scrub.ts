/**
 * Privacy filter for Sentry events from Sylla. Rules (docs/monitoring.md):
 * never send chat messages, AI replies, uploaded documents, student context,
 * cookies, auth headers, URL query strings or anything identifying beyond an
 * opaque user id. Pure functions so they can be unit-tested without Sentry.
 */

// Structural types: only the fields we touch, so this file needs no SDK import.
type Breadcrumb = {
  category?: string;
  message?: string;
  data?: Record<string, unknown>;
};
type SentryEventLike = {
  request?: {
    url?: string;
    data?: unknown;
    cookies?: unknown;
    headers?: unknown;
    query_string?: unknown;
  };
  user?: { id?: string | number } & Record<string, unknown>;
  extra?: unknown;
  breadcrumbs?: Breadcrumb[];
};

export function stripUrlQuery(url: string): string {
  const cut = url.search(/[?#]/);
  return cut === -1 ? url : url.slice(0, cut);
}

/** Keeps a breadcrumb's shape but never its payload. Returns null to drop it. */
export function scrubBreadcrumb<T extends Breadcrumb>(crumb: T): T | null {
  // Console output and typed input can contain message text: drop entirely.
  if (crumb.category === 'console' || crumb.category === 'ui.input') return null;
  if (crumb.category === 'fetch' || crumb.category === 'xhr') {
    const data = crumb.data ?? {};
    return {
      ...crumb,
      data: {
        method: data.method,
        status_code: data.status_code,
        url: typeof data.url === 'string' ? stripUrlQuery(data.url) : undefined,
      },
    };
  }
  if (crumb.category === 'navigation') {
    const data = crumb.data ?? {};
    return {
      ...crumb,
      data: {
        from: typeof data.from === 'string' ? stripUrlQuery(data.from) : undefined,
        to: typeof data.to === 'string' ? stripUrlQuery(data.to) : undefined,
      },
    };
  }
  // Clicks keep the element selector only (no text content).
  const { data: _omit, ...rest } = crumb;
  void _omit;
  return rest as T;
}

export function scrubEvent<T extends SentryEventLike>(event: T): T {
  if (event.request) {
    delete event.request.data; // chat messages and uploaded documents
    delete event.request.cookies;
    delete event.request.headers;
    delete event.request.query_string;
    if (event.request.url) event.request.url = stripUrlQuery(event.request.url);
  }
  if (event.user) event.user = event.user.id !== undefined ? { id: event.user.id } : {};
  delete event.extra;
  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs
      .map((c) => scrubBreadcrumb(c))
      .filter((c): c is Breadcrumb => c !== null);
  }
  return event;
}
