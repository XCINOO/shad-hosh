import type { GradeEntry } from '@/types/education.types';
import type { UUID } from '@/types/common.types';
import type { ClassInsight, ClassInsightStudent, SubjectPerformance, WeakTopic } from './types';

/**
 * TeacherInsightsService — class-level aggregates for teachers. Input is the
 * gradebook the caller already received through the permission-scoped
 * repository (teachers only reach their own classes), so no extra check is
 * needed here. Output deliberately contains aggregates — never student-AI
 * conversations or unrelated private data.
 */

const SUPPORT_THRESHOLD = 60;
const MIN_ITEMS_SUPPORT = 2;

function avgPct(pcts: number[]): number {
  if (pcts.length === 0) return 0;
  return Math.round((pcts.reduce((s, p) => s + p, 0) / pcts.length) * 10) / 10;
}

export function buildClassInsights(input: {
  classId: UUID;
  className: string;
  /** All gradebook rows of the class (repo already enforced membership). */
  gradeEntries: GradeEntry[];
  /** Resolves a grade entry's subject (e.g. via its class field). */
  subjectFor?: (classId: UUID) => string | undefined;
}): ClassInsight {
  const { classId, className, gradeEntries, subjectFor } = input;

  const byStudent = new Map<UUID, { name: string; pcts: number[] }>();
  const bySubject = new Map<string, number[]>();
  const topicAgg = new Map<string, { subject: string; title: string; sum: number; count: number }>();

  for (const g of gradeEntries) {
    if (g.maxScore <= 0) continue;
    const pct = (g.score / g.maxScore) * 100;

    const st = byStudent.get(g.studentId) ?? { name: g.studentName, pcts: [] };
    st.pcts.push(pct);
    byStudent.set(g.studentId, st);

    const subject = subjectFor?.(g.classId) ?? 'عمومی';
    const sList = bySubject.get(subject) ?? [];
    sList.push(pct);
    bySubject.set(subject, sList);

    const topicKey = `${subject}::${g.title}`;
    const t = topicAgg.get(topicKey) ?? { subject, title: g.title, sum: 0, count: 0 };
    t.sum += pct;
    t.count += 1;
    topicAgg.set(topicKey, t);
  }

  const students: ClassInsightStudent[] = [...byStudent.entries()].map(([studentId, s]) => {
    const avg = avgPct(s.pcts);
    return {
      studentId,
      studentName: s.name,
      gradedCount: s.pcts.length,
      avgPercent: s.pcts.length > 0 ? avg : null,
      needsSupport: s.pcts.length >= MIN_ITEMS_SUPPORT && avg < SUPPORT_THRESHOLD,
    };
  });
  students.sort((a, b) => (a.avgPercent ?? 101) - (b.avgPercent ?? 101));

  const subjects: SubjectPerformance[] = [...bySubject.entries()].map(([subject, pcts]) => ({
    subject,
    gradedCount: pcts.length,
    avgPercent: avgPct(pcts),
    trend: 0,
  }));

  const commonWeakTopics: WeakTopic[] = [...topicAgg.values()]
    .filter((t) => t.count >= 2 && t.sum / t.count < SUPPORT_THRESHOLD)
    .map((t) => ({
      subject: t.subject,
      topic: t.title,
      occurrences: t.count,
      avgPercent: Math.round((t.sum / t.count) * 10) / 10,
    }))
    .sort((a, b) => a.avgPercent - b.avgPercent)
    .slice(0, 8);

  const supportCount = students.filter((s) => s.needsSupport).length;
  const summary =
    students.length === 0
      ? 'هنوز نمره‌ای برای این کلاس ثبت نشده است.'
      : `${students.length} دانش‌آموز، ${gradeEntries.length} رکورد نمره؛ ${supportCount} نفر نیازمند حمایت بیشتر` +
        (commonWeakTopics.length ? `؛ پرتکرارترین ضعف: ${commonWeakTopics[0]?.topic ?? ''}` : '');

  return { classId, className, students, subjects, commonWeakTopics, summary };
}
