import { repositories } from '@/data/repositories';
import type { UserProfile } from '@/types/user.types';
import type { UUID } from '@/types/common.types';
import { avgOf, inDateRange, pct } from './stats';
import { accessibleClasses, isAnalyticsStaff, isOversightRole } from './schoolAnalytics';
import type { AnalyticsFilters, TeacherInsight } from './types';

/**
 * TeacherInsightsService — evidence-based per-teacher insights.
 * Deliberately NOT a ranking: every row carries its sample size, missing-data
 * notes and conditions so small/uneven classes are not judged unfairly.
 * School-wide view is oversight-only; teachers receive their own classes.
 */

export async function collectTeacherInsights(
  user: UserProfile,
  filters: AnalyticsFilters = {},
): Promise<TeacherInsight[]> {
  if (!isAnalyticsStaff(user)) return [];
  const oversight = isOversightRole(user.role);

  const classes = (await accessibleClasses(user)).filter(
    (c) =>
      (!filters.gradeLevel || c.gradeLevel === filters.gradeLevel) &&
      (!filters.classId || c.id === filters.classId) &&
      (!filters.subject || c.field === filters.subject),
  );

  const directory = await repositories.users.listSchoolDirectory(user.schoolId).catch(() => [] as UserProfile[]);
  const nameOf = (id: UUID) => directory.find((u) => u.id === id)?.displayName ?? 'نامشخص';

  // teacherId -> aggregate
  const agg = new Map<UUID, {
    classIds: Set<UUID>;
    classNames: string[];
    studentIds: Set<UUID>;
    gradePcts: number[];
    gradedCount: number;
    ungradedBacklog: number;
    supportCount: number;
    supportTotal: number;
  }>();

  const bucket = (tid: UUID) => {
    const b = agg.get(tid) ?? {
      classIds: new Set<UUID>(), classNames: [], studentIds: new Set<UUID>(),
      gradePcts: [], gradedCount: 0, ungradedBacklog: 0, supportCount: 0, supportTotal: 0,
    };
    agg.set(tid, b);
    return b;
  };

  for (const cls of classes) {
    const teacherIds = oversight ? cls.teacherIds : cls.teacherIds.filter((t) => t === user.id);
    if (teacherIds.length === 0) continue;

    const [grades, assignments] = await Promise.all([
      repositories.education.listGradebook(cls.id),
      repositories.education.listAssignments(cls.id),
    ]);
    const fGrades = grades.filter((g) => inDateRange(g.gradedAt, filters));

    // Per-student averages for the support ratio.
    const byStudent = new Map<UUID, number[]>();
    for (const g of fGrades) {
      const p = pct(g.score, g.maxScore);
      if (p === null) continue;
      const list = byStudent.get(g.studentId) ?? [];
      list.push(p);
      byStudent.set(g.studentId, list);
    }
    let supportCount = 0;
    for (const pcts of byStudent.values()) {
      if (pcts.length >= 2) {
        const a = avgOf(pcts);
        if (a !== null && a < 60) supportCount += 1;
      }
    }

    // Grading backlog: ungraded submissions on closed assignments.
    let backlog = 0;
    for (const a of assignments.filter((x) => x.status === 'closed')) {
      const subs = await repositories.education.listSubmissions(a.id);
      backlog += subs.filter((s) => s.grade === undefined).length;
    }

    for (const tid of teacherIds) {
      const b = bucket(tid);
      b.classIds.add(cls.id);
      b.classNames.push(cls.name);
      cls.studentIds.forEach((sid) => b.studentIds.add(sid));
      for (const g of fGrades) {
        const p = pct(g.score, g.maxScore);
        if (p === null) continue;
        b.gradePcts.push(p);
        b.gradedCount += 1;
      }
      b.ungradedBacklog += backlog;
      b.supportCount += supportCount;
      b.supportTotal += byStudent.size;
    }
  }

  const insights: TeacherInsight[] = [...agg.entries()].map(([tid, b]) => {
    const avg = avgOf(b.gradePcts);
    const supportRatio = b.supportTotal > 0 ? Math.round((b.supportCount / b.supportTotal) * 1000) / 10 : null;
    const notes: string[] = [];
    if (b.gradedCount < 5) notes.push('حجم داده‌ی ارزیابی کم است؛ نتیجه شاخص نیست.');
    if (b.ungradedBacklog > 0) notes.push(`${b.ungradedBacklog} تکلیف تصحیح‌نشده در تکالیف بسته.`);
    if (supportRatio !== null && supportRatio > 30) notes.push('بخش قابل‌توجهی از دانش‌آموزان نیازمند حمایت‌اند.');
    return {
      teacherId: tid,
      teacherName: nameOf(tid),
      classCount: b.classIds.size,
      classNames: b.classNames,
      studentCount: b.studentIds.size,
      gradedCount: b.gradedCount,
      avgPercent: avg,
      ungradedBacklog: b.ungradedBacklog,
      supportRatio,
      note: notes.join(' ') || 'داده‌ی کافی برای ارزیابی کلی موجود است.',
    };
  });

  insights.sort((a, b) => b.gradedCount - a.gradedCount);
  return insights;
}
