import { repositories } from '@/data/repositories';
import type { UserProfile } from '@/types/user.types';
import type { UUID } from '@/types/common.types';
import {
  avgOf,
  distribution,
  gradeEntriesAvg,
  inDateRange,
  periodTrend,
  pct,
  subjectStats,
} from './stats';
import { accessibleClasses, isAnalyticsStaff } from './schoolAnalytics';
import type { AnalyticsFilters, ClassAnalytics } from './types';

/**
 * ClassAnalyticsService — detailed per-class analytics. The class must be
 * inside the caller's accessible set (own classes for teachers, all classes
 * for oversight roles); anything else returns null so the UI shows a proper
 * access/empty state instead of leaking data.
 */

export async function collectClassAnalytics(
  user: UserProfile,
  classId: UUID,
  filters: AnalyticsFilters = {},
): Promise<ClassAnalytics | null> {
  if (!isAnalyticsStaff(user)) return null;
  const accessible = await accessibleClasses(user);
  const cls = accessible.find((c) => c.id === classId) ?? null;
  if (!cls) return null;

  const [assignments, exams, grades] = await Promise.all([
    repositories.education.listAssignments(classId),
    repositories.education.listExams(classId),
    repositories.education.listGradebook(classId),
  ]);

  const fAssignments = assignments.filter((a) => inDateRange(a.createdAt, filters));
  const fExams = exams.filter((e) => inDateRange(e.scheduledAt ?? e.createdAt, filters));
  const fGrades = grades.filter((g) => inDateRange(g.gradedAt, filters));

  const directory = await repositories.users.listSchoolDirectory(user.schoolId).catch(() => [] as UserProfile[]);
  const teacherNames = cls.teacherIds
    .map((id) => directory.find((u) => u.id === id)?.displayName)
    .filter((n): n is string => !!n);

  const assignmentRows = await Promise.all(
    fAssignments.map(async (a) => {
      const subs = await repositories.education.listSubmissions(a.id);
      const inClass = subs.filter((s) => cls.studentIds.includes(s.studentId));
      const scorePcts = inClass
        .map((s) => (s.grade !== undefined && a.maxPoints > 0 ? (s.grade / a.maxPoints) * 100 : null))
        .filter((v): v is number => v !== null);
      return {
        id: a.id,
        title: a.title,
        dueAt: a.dueAt,
        status: a.status,
        maxPoints: a.maxPoints,
        submitted: inClass.length,
        graded: inClass.filter((s) => s.grade !== undefined).length,
        avgScorePercent: avgOf(scorePcts.map((v) => Math.round(v * 10) / 10)),
        completionRate:
          cls.studentIds.length > 0
            ? Math.round((inClass.length / cls.studentIds.length) * 1000) / 10
            : null,
      };
    }),
  );

  const examRows = await Promise.all(
    fExams.slice(0, 12).map(async (e) => {
      const attempts = (await repositories.education.listExamAttempts(e.id)).filter((a) =>
        cls.studentIds.includes(a.studentId),
      );
      const done = attempts.filter((a) => a.status === 'submitted' || a.status === 'graded');
      const avgs = done
        .map((a) => (a.maxScore > 0 && a.totalScore !== undefined ? (a.totalScore / a.maxScore) * 100 : null))
        .filter((v): v is number => v !== null);
      return {
        id: e.id,
        title: e.title,
        status: e.status,
        scheduledAt: e.scheduledAt,
        attempts: attempts.length,
        submitted: done.length,
        avgPercent: avgOf(avgs.map((v) => Math.round(v * 10) / 10)),
      };
    }),
  );

  const subjectFor = () => cls.field || 'عمومی';
  const subjects = subjectStats(fGrades, subjectFor);

  // Weak topics: grade titles with >=2 entries averaging below 60%.
  const topicMap = new Map<string, { sum: number; count: number }>();
  for (const g of fGrades) {
    const p = pct(g.score, g.maxScore);
    if (p === null) continue;
    const t = topicMap.get(g.title) ?? { sum: 0, count: 0 };
    t.sum += p;
    t.count += 1;
    topicMap.set(g.title, t);
  }
  const commonWeakTopics = [...topicMap.entries()]
    .filter(([, v]) => v.count >= 2 && v.sum / v.count < 60)
    .map(([topic, v]) => ({
      topic,
      occurrences: v.count,
      avgPercent: Math.round((v.sum / v.count) * 10) / 10,
    }))
    .sort((a, b) => a.avgPercent - b.avgPercent)
    .slice(0, 8);

  // Students needing support: avg < 60 with >=2 graded items.
  const byStudent = new Map<UUID, { name: string; pcts: number[] }>();
  for (const g of fGrades) {
    const p = pct(g.score, g.maxScore);
    if (p === null) continue;
    const s = byStudent.get(g.studentId) ?? { name: g.studentName, pcts: [] };
    s.pcts.push(p);
    byStudent.set(g.studentId, s);
  }
  const studentsNeedingSupport = [...byStudent.entries()]
    .map(([studentId, s]) => ({
      studentId,
      studentName: s.name,
      avgPercent: avgOf(s.pcts),
      gradedCount: s.pcts.length,
    }))
    .filter((s) => s.gradedCount >= 2 && (s.avgPercent ?? 100) < 60)
    .sort((a, b) => (a.avgPercent ?? 101) - (b.avgPercent ?? 101))
    .slice(0, 10);

  const warnings: string[] = [];
  if (fGrades.length === 0) warnings.push('نمره‌ای در این کلاس/محدوده ثبت نشده است.');
  if (cls.studentIds.length === 0) warnings.push('لیست دانش‌آموزان این کلاس خالی است.');

  return {
    classId: cls.id,
    name: cls.name,
    gradeLevel: cls.gradeLevel,
    field: cls.field,
    studentCount: cls.studentIds.length,
    teacherNames,
    avgPercent: gradeEntriesAvg(fGrades),
    gradedCount: fGrades.length,
    distribution: distribution(fGrades),
    subjects,
    assignments: assignmentRows,
    exams: examRows,
    commonWeakTopics,
    studentsNeedingSupport,
    trend: periodTrend(fGrades, 4),
    insufficientData: fGrades.length === 0,
    warnings,
  };
}
