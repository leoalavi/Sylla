'use client';

import { AlertTriangle, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { getLegalUrls } from '@/lib/sylla/config';
import { useAIStatus } from '@/lib/sylla/use-ai-status';
import { useSignInUrl } from '@/lib/sylla/use-sign-in-url';

/** Says what kind of reply this visitor gets, and asks before any live AI. */
export function LiveAiNotice() {
  const { status, refresh } = useAIStatus();
  const signInUrl = useSignInUrl();
  const [adult, setAdult] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  if (!status || status.access === 'live') return null;

  if (status.access === 'consent') {
    const legal = getLegalUrls();
    const provider = status.provider ?? 'our AI provider';
    const agree = async () => {
      setSaving(true);
      setFailed(false);
      try {
        const res = await fetch('/api/sylla/consent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ adult: true, version: status.consentVersion }),
        });
        if (!res.ok) throw new Error('refused');
        await refresh();
      } catch {
        setFailed(true);
      } finally {
        setSaving(false);
      }
    };
    return (
      <section
        aria-labelledby="live-ai-title"
        className="mx-auto flex w-full max-w-md flex-col gap-3 rounded-xl border border-border bg-card p-4 text-sm"
      >
        <h2 id="live-ai-title" className="flex items-center gap-2 font-semibold">
          <ShieldCheck size={16} aria-hidden /> Before you use live AI
        </h2>
        <p>
          Your messages, the text of files you attach, and your Syllabus Sync units, deadlines and
          to-dos are sent to {provider} to write each reply. Don&apos;t include anything private, or
          files you don&apos;t have the right to share.{' '}
          <a href={legal.privacy} target="_blank" rel="noreferrer" className="underline underline-offset-2">
            Privacy policy
          </a>
          {' · '}
          <a href={legal.terms} target="_blank" rel="noreferrer" className="underline underline-offset-2">
            Terms
          </a>
        </p>
        <p>
          Replies can be wrong. Check anything important with your unit guide or teaching staff, and
          follow your university&apos;s rules on using AI. Sylla won&apos;t write work for you to hand in.
          You can turn this off in Settings.
        </p>
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            className="mt-1"
            checked={adult}
            onChange={(e) => setAdult(e.target.checked)}
          />
          I&apos;m 18 or older, and I agree to this and to the terms.
        </label>
        <button
          type="button"
          disabled={!adult || saving}
          onClick={() => void agree()}
          className="w-fit rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-primary-hover disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Turn on live AI'}
        </button>
        {failed && (
          <p role="alert" className="text-destructive">
            That didn&apos;t save. Please try again.
          </p>
        )}
        <p className="text-xs text-faint">Until then, replies are fixed sample text.</p>
      </section>
    );
  }

  return (
    <p
      role="status"
      className="mx-auto flex w-fit items-center gap-2 rounded-xl border border-warning/40 bg-warning/10 px-3 py-1.5 text-xs text-warning"
    >
      <AlertTriangle size={13} aria-hidden />
      {status.access === 'sign_in' ? (
        <span>
          AI preview mode: replies are fixed sample text.{' '}
          <a href={signInUrl} className="underline underline-offset-2">
            Sign in
          </a>{' '}
          to use live AI.
        </span>
      ) : (
        <>
          AI preview mode: replies are fixed sample text, not AI-generated. Live AI is switched off
          for now.
        </>
      )}
    </p>
  );
}
