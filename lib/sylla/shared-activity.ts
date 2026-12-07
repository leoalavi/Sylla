import { getAuthCookieOptions } from '@/lib/supabase/cookie-options';

// Tells Syllabus Sync the student is active here, so its inactivity timer
// doesn't end the shared session mid-conversation. Holds only a timestamp.
// Read by Syllabus Sync: lib/utils/sharedActivity.ts.
export const ACTIVITY_COOKIE = 'ss-last-active';
const SHARE_EVERY_MS = 5_000;
const EVENTS = ['pointerdown', 'pointermove', 'keydown', 'scroll', 'touchstart'] as const;

export function shareActivity(): () => void {
  let sharedAt = 0;
  const share = () => {
    const now = Date.now();
    if (now - sharedAt < SHARE_EVERY_MS) return;
    sharedAt = now;
    const domain = getAuthCookieOptions()?.domain;
    const scope = domain ? `; Domain=${domain}; Secure` : '';
    document.cookie = `${ACTIVITY_COOKIE}=${now}; Path=/; Max-Age=3600; SameSite=Lax${scope}`;
  };
  // Capture: scrolling happens inside panels, and scroll events don't bubble.
  const options = { passive: true, capture: true };
  EVENTS.forEach((e) => window.addEventListener(e, share, options));
  return () => EVENTS.forEach((e) => window.removeEventListener(e, share, options));
}
