import { getStudentUnits } from '@/lib/sylla/student-units';
import type { StudyUnit } from '@/lib/sylla/types';

/**
 * SAMPLE unit data, used only for signed-out visitors. The codes and titles
 * are fictional (subject prefixes the University does not use), so no real
 * unit is shown with invented details. Every entry is marked
 * `sample: true` and the UI labels it as sample data — Sylla must never present
 * invented university information as real. Signed-in students see their own
 * Syllabus Sync units instead (lib/sylla/student-units.ts).
 */
export const SAMPLE_UNITS: StudyUnit[] = [
  {
    id: 'sample-code1100',
    code: 'CODE1100',
    name: 'Programming Foundations',
    period: 'Sample session',
    sample: true,
  },
  {
    id: 'sample-dats1170',
    code: 'DATS1170',
    name: 'Statistics for Everyday Decisions',
    period: 'Sample session',
    sample: true,
  },
  {
    id: 'sample-plan1501',
    code: 'PLAN1501',
    name: 'Money and Society',
    period: 'Sample session',
    sample: true,
  },
];

/** A unit by id: the signed-in student's own units first, then sample data. */
export function findUnit(id: string | null): StudyUnit | null {
  if (!id) return null;
  return getStudentUnits().find((u) => u.id === id) ?? SAMPLE_UNITS.find((u) => u.id === id) ?? null;
}
