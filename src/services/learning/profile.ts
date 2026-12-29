import type { GradeEntry, ScheduleSlot, SchoolClass } from '@/types/education.types';
import type { UUID } from '@/types/common.types';
import type { LearningProfile, SubjectPerformance, WeakTopic } from './types';

/**
 * StudentLearningProfileService — derives a structured learning profile from
 * graded work only. Never invents data: subjects with <2 graded items land in
 * `insufficientData`, not in strengths/weaknesses.
 */

const MIN_ITEMS = 2;
const STRENGTH_THRESHOLD = 80;
const WEAK_THRESHOLD = 60;

interface BucketEntry {
  pct: number;
  at: number;
}

function resolveSubject(
  grade: GradeEntry,
  classById: Map<UUID, SchoolClass>,
  lessonByClass: Map<UUID, string>,
): string {
  const cls = classById.get(grade.classId);
  if (cls?.field) return cls.field;
  return lessonByClass.get(grade.classId) ?? 'عمومی';
}

function avgPct(entries: BucketEntry[]): number {
  if (entries.length === 0) return 0;
  return Math.round((entries.reduce((s, e) => s + e.pct, 0) / entries.length) * 10) / 10;
}

/** laterHalfAvg - earlierHalfAvg; 0 when fewer than 4 entries (trend needs data). */
function trendOf(entries: BucketEntry[]): number {
  if (entries.length < 4) return 0;
  const sorted = [...entries].sort((a, b) => a.at - b.at);
  const mid = Math.floor(sorted.length / 2);
  return Math.round((avgPct(sorted.slice(mid)) - avgPct(sorted.slice(0, mid))) * 10) / 10;
}

export function buildLearningProfile(input: {
  studentId: UUID;
  gradeLevel?: string;
  grades: GradeEntry[];
  classes: SchoolClass[];
  schedule?: ScheduleSlot[];
}): LearningProfile {
  const { studentId, grades, classes, schedule = [] } = input;
  const classById = new Map(classes.map((c) => [c.id, c]));
  const lessonByClass = new Map<UUID, string>();
  for (const s of schedule) {
    if (!lessonByClass.has(s.classId)) lessonByClass.set(s.classId, s.lessonName);
  }

  const scored = grades.filter((g) => g.maxScore > 0);
  const subjectBuckets = new Map<string, BucketEntry[]>();
  const topicBuckets = new Map<string, { subject: string; title: string; sum: number; count: number }>();

  for (const g of scored) {
    const pct = (g.score / g.maxScore) * 100;
    const subject = resolveSubject(g, classById, lessonByClass);
    const at = new Date(g.gradedAt).getTime();

    const list = subjectBuckets.get(subject) ?? [];
    list.push({ pct, at });
    subjectBuckets.set(subject, list);

    const topicKey = `${subject}::${g.title}`;
    const t = topicBuckets.get(topicKey) ?? { subject, title: g.title, sum: 0, count: 0 };
    t.sum += pct;
    t.count += 1;
    topicBuckets.set(topicKey, t);
  }

  const subjects: SubjectPerformance[] = [...subjectBuckets.entries()]
    .map(([subject, entries]) => ({
      subject,
      gradedCount: entries.length,
      avgPercent: avgPct(entries),
      trend: trendOf(entries),
    }))
    .sort((a, b) => a.avgPercent - b.avgPercent);

  const strengths = subjects
    .filter((s) => s.gradedCount >= MIN_ITEMS && s.avgPercent >= STRENGTH_THRESHOLD)
    .map((s) => s.subject);
  const weaknesses = subjects
    .filter((s) => s.gradedCount >= MIN_ITEMS && s.avgPercent < WEAK_THRESHOLD)
    .map((s) => s.subject);
  const insufficientData = subjects.filter((s) => s.gradedCount < MIN_ITEMS).map((s) => s.subject);

  // A "weak topic" needs repeated evidence (>=2 graded items on it) below threshold.
  const weakTopics: WeakTopic[] = [...topicBuckets.values()]
    .filter((t) => t.count >= MIN_ITEMS && t.sum / t.count < WEAK_THRESHOLD)
    .map((t) => ({
      subject: t.subject,
      topic: t.title,
      occurrences: t.count,
      avgPercent: Math.round((t.sum / t.count) * 10) / 10,
    }))
    .sort((a, b) => a.avgPercent - b.avgPercent)
    .slice(0, 8);

  const goals: string[] = [];
  for (const w of weaknesses.slice(0, 2)) goals.push(`تقویت ${w} تا میانگین بالای ${STRENGTH_THRESHOLD}٪`);
  for (const t of weakTopics.slice(0, 2)) goals.push(`تمرین بیشتر روی «${t.topic}»`);

  return {
    studentId,
    generatedAt: new Date().toISOString(),
    gradeLevel: input.gradeLevel,
    totalGraded: scored.length,
    subjects,
    strengths,
    weaknesses,
    insufficientData,
    weakTopics,
    goals,
  };
}
