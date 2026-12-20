import type { Metadata } from 'next';
import { HomeScreen } from '@/components/home/HomeScreen';

const SITE_URL = 'https://sylla.syllabus-sync.app';
const description =
  'Sylla helps turn your units, notes, and study goals into summaries, flashcards, quizzes, and study plans. Part of the Syllabus Sync ecosystem.';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    siteName: 'Sylla',
    url: '/',
    title: 'Sylla — the AI study assistant for Syllabus Sync',
    description,
    images: [{ url: '/apple-icon.png', width: 180, height: 180, alt: 'Sylla' }],
  },
};

// Identifiers match leoalavi.dev and info.syllabus-sync.app.
const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  '@id': `${SITE_URL}/#app`,
  name: 'Sylla',
  url: SITE_URL,
  description,
  applicationCategory: 'EducationalApplication',
  operatingSystem: 'Web',
  isPartOf: { '@id': 'https://www.syllabus-sync.app/#app' },
  creator: [
    { '@type': 'Person', '@id': 'https://www.leoalavi.dev/#person', name: 'Leo Alavi', url: 'https://www.leoalavi.dev' },
    {
      '@type': 'Person',
      '@id': 'https://info.syllabus-sync.app/#raouf-abedini',
      name: 'Mohammad Raouf Abedini',
      sameAs: 'https://github.com/Raoof128',
    },
  ],
};

export default function HomePage() {
  return (
    <>
      {/* Data only, never executed. The object is a compile-time constant. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <HomeScreen />
    </>
  );
}
