import type { GradeEntry } from '@/types/education.types';
import type { AnalyticsFilters, GradeDistributionBucket, PeriodPoint, SubjectStat } from './types';

/** Pure calculation helpers — shared by dashboard, class analytics and reports. */

export const MIN_GRADED_FOR_AVG = 1;
export const MIN_GRADED_FOR_TREND = 4;
export const MIN_GRADED_FOR_RISK = 2;

export function pct(score: number, maxScore: number): number | null {
  if (maxScore <= 0) return null;
  return Math.round((score / maxScore) * 1000) / 10;
}

export function avgOf(values: number[]): number | null {
  if (values.length === 0) return null;
  return Math.round((values.reduce((s, v) => s + v, 0) / values.length) * 10) / 10;
}

/** Weighted mean of GradeEntry rows as percents; ignores invalid rows. */
export function gradeEntriesAvg(entries: GradeEntry[]): number | null {
  const vals = entries.map((g) => pct(g.score, g.maxScore)).filter((v): v is number => v !== null);
  return avgOf(vals);
}

/** Trend: later-half avg minus earlier-half avg (needs >= MIN_GRADED_FOR_TREND). */
export function gradeTrend(entries: GradeEntry[]): number {
  const valid = entries
    .map((g) => ({ p: pct(g.score, g.maxScore), at: Date.parse(g.gradedAt) }))
    .filter((e): e is { p: number; at: number } => e.p !== null)
    .sort((a, b) => a.at - b.at);
  if (valid.length < MIN_GRADED_FOR_TREND) return 0;
  const mid = Math.floor(valid.length / 2);
  const earlier = avgOf(valid.slice(0, mid).map((e) => e.p));
  const later = avgOf(valid.slice(mid).map((e) => e.p));
  if (earlier === null || later === null) return 0;
  return Math.round((later - earlier) * 10) / 10;
}

export function distribution(entries: GradeEntry[]): GradeDistributionBucket[] {
  const buckets: GradeDistributionBucket[] = [
    { label: 'عالی (۸۰+)', count: 0 },
    { label: 'خوب (۶۰–۸۰)', count: 0 },
    { label: 'متوسط (۴۰–۶۰)', count: 0 },
    { label: 'ضعیف (<۴۰)', count: 0 },
  ];
  for (const g of entries) {
    const p = pct(g.score, g.maxScore);
    if (p === null) continue;
    if (p >= 80) buckets[0]!.count += 1;
    else if (p >= 60) buckets[1]!.count += 1;
    else if (p >= 40) buckets[2]!.count += 1;
    else buckets[3]!.count += 1;
  }
  return buckets;
}

/** Split graded entries into chronological buckets for trend charts. */
export function periodTrend(entries: GradeEntry[], buckets = 4): PeriodPoint[] {
  const valid = entries
    .map((g) => ({ p: pct(g.score, g.maxScore), at: Date.parse(g.gradedAt) }))
    .filter((e): e is { p: number; at: number } => e.p !== null && !Number.isNaN(e.at))
    .sort((a, b) => a.at - b.at);
  if (valid.length === 0) return [];
  const min = valid[0]!.at;
  const max = valid[valid.length - 1]!.at;
  const span = Math.max(1, max - min);
  const points: PeriodPoint[] = [];
  for (let i = 0; i < buckets; i += 1) {
    const lo = min + (span * i) / buckets;
    const hi = i === buckets - 1 ? max + 1 : min + (span * (i + 1)) / buckets;
    const slice = valid.filter((e) => e.at >= lo && e.at < hi);
    points.push({
      label: `${i + 1}`,
      avgPercent: avgOf(slice.map((e) => e.p)),
      gradedCount: slice.length,
    });
  }
  return points;
}

export function inDateRange(iso: string | undefined, f: AnalyticsFilters): boolean {
  if (!iso) return true;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return true;
  if (f.from && t < Date.parse(`${f.from}T00:00:00`)) return false;
  if (f.to && t > Date.parse(`${f.to}T23:59:59`)) return false;
  return true;
}

export function subjectStats(entries: GradeEntry[], subjectFor: (classId: string) => string): SubjectStat[] {
  const map = new Map<string, GradeEntry[]>();
  for (const g of entries) {
    const s = subjectFor(g.classId);
    const list = map.get(s) ?? [];
    list.push(g);
    map.set(s, list);
  }
  return [...map.entries()]
    .map(([subject, list]) => ({
      subject,
      gradedCount: list.length,
      avgPercent: gradeEntriesAvg(list),
      trend: gradeTrend(list),
    }))
    .sort((a, b) => (a.avgPercent ?? 101) - (b.avgPercent ?? 101));
}

/** Completion rate 0-100 of `submitted / (assignments * enrolled)`; null when no assignments. */
export function submissionRate(assignments: { submitted: number }[], enrolledPerAssignment: number): number | null {
  if (assignments.length === 0 || enrolledPerAssignment <= 0) return null;
  const expected = assignments.length * enrolledPerAssignment;
  const got = assignments.reduce((s, a) => s + a.submitted, 0);
  return Math.round((got / expected) * 1000) / 10;
}
