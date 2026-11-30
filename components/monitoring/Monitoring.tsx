'use client';

import { useEffect } from 'react';
import {
  CF_WEB_ANALYTICS_BEACON_SRC,
  cfWebAnalyticsToken,
  sentryDsn,
} from '@/lib/monitoring/config';
import { scrubBreadcrumb, scrubEvent } from '@/lib/monitoring/scrub';

/**
 * Loads error monitoring and analytics only when configured at build time.
 * With neither variable set (the default) this renders nothing and loads
 * nothing: the Sentry SDK is a separate chunk fetched only when a DSN exists.
 */
export function Monitoring() {
  useEffect(() => {
    const dsn = sentryDsn();
    if (dsn) {
      void import('@sentry/browser').then((Sentry) => {
        Sentry.init({
          dsn,
          sendDefaultPii: false,
          tracesSampleRate: 0,
          // No Session Replay: the integration is never added.
          beforeSend: (event) => scrubEvent(event),
          beforeBreadcrumb: (crumb) => scrubBreadcrumb(crumb),
        });
      });
    }

    const token = cfWebAnalyticsToken();
    if (token && !document.querySelector('script[data-cf-beacon]')) {
      const script = document.createElement('script');
      script.defer = true;
      script.src = CF_WEB_ANALYTICS_BEACON_SRC;
      script.dataset.cfBeacon = JSON.stringify({ token, spa: true });
      document.body.appendChild(script);
    }
  }, []);

  return null;
}
