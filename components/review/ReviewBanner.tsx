"use client";

import { ArrowRight, ShieldCheck } from "lucide-react";
import { useAIConfigured } from "@/lib/sylla/use-ai-status";
import { SYLLA_REVIEW_DISCLAIMER } from "@/lib/sylla/config";
import { UNIVERSITY_CONTENT_STATEMENT } from "@/lib/sylla/university-content-policy";

/**
 * Banner for the private University review deployment
 * (NEXT_PUBLIC_REVIEW_ENVIRONMENT=true); renders nothing anywhere else.
 * Same wording and links as the Syllabus Sync and Campus Navigation review
 * banners. English-only (lang="en"): its audience is the University's
 * reviewers. Not shown in /embed, which sits inside Syllabus Sync's own banner.
 */

function origin(value: string | undefined): string | null {
  try {
    return value ? new URL(value).origin : null;
  } catch {
    return null;
  }
}

const LINKS = [
  {
    name: "Syllabus Sync",
    url: origin(process.env.NEXT_PUBLIC_SYLLABUS_SYNC_URL),
    current: false,
  },
  {
    name: "Sylla",
    url: origin(process.env.NEXT_PUBLIC_SYLLA_URL),
    current: true,
  },
  {
    name: "Campus Navigation",
    url: origin(process.env.NEXT_PUBLIC_CAMPUS_NAV_WEB_URL),
    current: false,
  },
];

export function isReviewEnvironment(
  value = process.env.NEXT_PUBLIC_REVIEW_ENVIRONMENT,
): boolean {
  return ["true", "1", "yes", "on"].includes(value?.trim().toLowerCase() ?? "");
}

export function ReviewBanner() {
  // Outside the review build nothing renders and no status request is made.
  if (!isReviewEnvironment()) return null;
  return <ReviewBannerContent />;
}

function ReviewBannerContent() {
  const aiConfigured = useAIConfigured();
  const guide = origin(process.env.NEXT_PUBLIC_SYLLABUS_SYNC_URL);

  // Same layout as the Syllabus Sync review banner: badge, one-line
  // statement, product pills, primary "Reviewer guide" button.
  return (
    <aside
      lang="en"
      aria-label="University review environment"
      data-testid="review-environment-banner"
      className="shrink-0 border-b border-border bg-card text-xs"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5 md:px-6 lg:flex-nowrap">
        <div className="flex min-w-0 basis-full flex-wrap items-center gap-x-3 gap-y-1 lg:flex-1 lg:basis-auto">
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 font-semibold text-primary">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            University review
          </span>
          {aiConfigured === false && (
            <span className="inline-flex shrink-0 items-center rounded-full border border-warning/40 bg-warning/10 px-2.5 py-1 font-semibold text-warning">
              AI preview mode: replies are sample text
            </span>
          )}
          <p className="min-w-0 text-muted-foreground">
            <span className="font-medium text-foreground">
              Synthetic data only.
            </span>{" "}
            {UNIVERSITY_CONTENT_STATEMENT} {SYLLA_REVIEW_DISCLAIMER}
          </p>
        </div>
        <nav
          aria-label="Review products"
          className="flex shrink-0 flex-wrap items-center gap-1.5"
        >
          {LINKS.filter((l) => l.url).map((l) => (
            <a
              key={l.name}
              href={l.url!}
              aria-current={l.current ? "page" : undefined}
              className="rounded-full border border-border px-2.5 py-1 font-medium text-foreground transition-colors hover:bg-hover aria-[current=page]:border-primary/40 aria-[current=page]:text-primary"
            >
              {l.name}
            </a>
          ))}
          {guide && (
            <a
              href={`${guide}/review`}
              className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
            >
              Reviewer guide
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </a>
          )}
        </nav>
      </div>
    </aside>
  );
}
