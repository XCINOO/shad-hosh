import { repositories } from '@/data/repositories';
import type { SchoolClass, GradeEntry, Assignment, Exam } from '@/types/education.types';
import type { UserProfile } from '@/types/user.types';
import type { UUID } from '@/types/common.types';
import {
  avgOf,
  gradeEntriesAvg,
  inDateRange,
  periodTrend,
  subjectStats,
  submissionRate,
} from './stats';
import type {
  AnalyticsFilters,
  ClassSummary,
  PeriodPoint,
  SchoolAnalytics,
  SubjectStat,
} from './types';

/**
 * SchoolAnalyticsService — aggregates the permission-scoped education
 * repositories into dashboard-ready statistics. The repository layer is the
 * authorization boundary: teachers only ever receive their own classes,
 * oversight roles the whole school. Missing data is reported via `warnings`,
 * never treated as zero.
 */

const OVERSIGHT_ROLES = new Set(['principal', 'education_deputy', 'student_affairs_deputy']);

export function isOversightRole(role: string | undefined): boolean {
  return OVERSIGHT_ROLES.has(role ?? '');
}

export function isAnalyticsStaff(user: UserProfile | null | undefined): boolean {
  return !!user && user.roleStatus === 'approved' && (user.role === 'teacher' || isOversightRole(user.role));
}

interface ClassBundle {
  cls: SchoolClass;
  assignments: Assignment[];
  /** assignmentId -> submission count */
  submissionCounts: Map<UUID, number>;
  /** assignmentId -> graded submission count */
  gradedCounts: Map<UUID, number>;
  exams: Exam[];
  examStats: { attempts: number; submitted: number; avgPercent: number | null }[];
  grades: GradeEntry[];
}

async function collectClassBundle(cls: SchoolClass, f: AnalyticsFilters): Promise<ClassBundle> {
  const [assignments, exams, grades] = await Promise.all([
    repositories.education.listAssignments(cls.id),
    repositories.education.listExams(cls.id),
    repositories.education.listGradebook(cls.id),
  ]);

  const filteredAssignments = assignments.filter((a) => inDateRange(a.createdAt, f));
  const filteredGrades = grades.filter((g) => inDateRange(g.gradedAt, f));
  const filteredExams = exams.filter((e) => inDateRange(e.scheduledAt ?? e.createdAt, f));

  const submissionCounts = new Map<UUID, number>();
  const gradedCounts = new Map<UUID, number>();
  await Promise.all(
    filteredAssignments.map(async (a) => {
      const subs = await repositories.education.listSubmissions(a.id);
      submissionCounts.set(a.id, subs.length);
      gradedCounts.set(a.id, subs.filter((s) => s.grade !== undefined).length);
    }),
  );

  const examStats = await Promise.all(
    filteredExams.slice(0, 10).map(async (e) => {
      const attempts = await repositories.education.listExamAttempts(e.id);
      const done = attempts.filter((a) => a.status === 'submitted' || a.status === 'graded');
      const avgs = done
        .map((a) => (a.maxScore > 0 && a.totalScore !== undefined ? (a.totalScore / a.maxScore) * 100 : null))
        .filter((v): v is number => v !== null);
      return {
        attempts: attempts.length,
        submitted: done.length,
        avgPercent: avgOf(avgs.map((v) => Math.round(v * 10) / 10)),
      };
    }),
  );

  return { cls, assignments: filteredAssignments, submissionCounts, gradedCounts, exams: filteredExams, examStats, grades: filteredGrades };
}

function applyClassFilters(classes: SchoolClass[], f: AnalyticsFilters): SchoolClass[] {
  return classes.filter(
    (c) =>
      (!f.gradeLevel || c.gradeLevel === f.gradeLevel) &&
      (!f.classId || c.id === f.classId) &&
      (!f.subject || c.field === f.subject),
  );
}

export async function accessibleClasses(user: UserProfile): Promise<SchoolClass[]> {
  if (!isAnalyticsStaff(user)) return [];
  const all = isOversightRole(user.role)
    ? await repositories.education.listSchoolClasses()
    : await repositories.education.listMyClasses();
  return all;
}

export async function collectSchoolAnalytics(
  user: UserProfile,
  filters: AnalyticsFilters = {},
): Promise<SchoolAnalytics> {
  const scope = isOversightRole(user.role) ? 'school' : 'teacher';
  const classes = applyClassFilters(await accessibleClasses(user), filters);

  const bundles = await Promise.all(classes.map((c) => collectClassBundle(c, filters)));

  const allGrades = bundles.flatMap((b) => b.grades);
  const classById = new Map(classes.map((c) => [c.id, c]));
  const subjectFor = (classId: string) => classById.get(classId as UUID)?.field ?? 'عمومی';

  const warnings: string[] = [];
  if (allGrades.length === 0) {
    warnings.push('هنوز نمره‌ای در محدوده‌ی انتخابی ثبت نشده است؛ آمار عملکرد در دسترس نیست.');
  }
  if (classes.length === 0) {
    warnings.push('هیچ کلاسی در محدوده‌ی انتخابی یافت نشد.');
  }

  const classSummaries: ClassSummary[] = bundles.map((b) => {
    const enrolled = b.cls.studentIds.length;
    const subRates = b.assignments.map((a) => ({
      submitted: b.submissionCounts.get(a.id) ?? 0,
    }));
    return {
      classId: b.cls.id,
      name: b.cls.name,
      gradeLevel: b.cls.gradeLevel,
      field: b.cls.field,
      studentCount: enrolled,
      teacherCount: b.cls.teacherIds.length,
      assignmentCount: b.assignments.length,
      openAssignmentCount: b.assignments.filter((a) => a.status === 'open').length,
      examCount: b.exams.length,
      gradedCount: b.grades.length,
      avgPercent: gradeEntriesAvg(b.grades),
      submissionRate: submissionRate(subRates, enrolled),
      needsSupportCount: 0, // refined by studentRisk; kept 0 to avoid duplicate heavy compute
      insufficientData: b.grades.length === 0,
    };
  });

  // Per-grade rollup
  const gradeMap = new Map<string, { classes: number; grades: GradeEntry[] }>();
  for (const b of bundles) {
    const g = gradeMap.get(b.cls.gradeLevel) ?? { classes: 0, grades: [] };
    g.classes += 1;
    g.grades.push(...b.grades);
    gradeMap.set(b.cls.gradeLevel, g);
  }
  const byGrade = [...gradeMap.entries()]
    .map(([gradeLevel, v]) => ({
      gradeLevel,
      classCount: v.classes,
      avgPercent: gradeEntriesAvg(v.grades),
      gradedCount: v.grades.length,
    }))
    .sort((a, b) => a.gradeLevel.localeCompare(b.gradeLevel, 'fa'));

  const bySubject: SubjectStat[] = subjectStats(allGrades, subjectFor);

  // Trend across all graded entries (chronological quartiles)
  const trend: PeriodPoint[] = periodTrend(allGrades, 4);

  const totals = {
    classCount: classes.length,
    studentCount: classes.reduce((s, c) => s + c.studentIds.length, 0),
    gradedCount: allGrades.length,
    avgPercent: gradeEntriesAvg(allGrades),
    assignmentCount: bundles.reduce((s, b) => s + b.assignments.length, 0),
    examCount: bundles.reduce((s, b) => s + b.exams.length, 0),
    // Eligible pairs are per-class: each assignment expects a submission from
    // every student enrolled in ITS class — not totalAssignments × totalStudents.
    submissionRate: (() => {
      const expected = bundles.reduce((s, b) => s + b.assignments.length * b.cls.studentIds.length, 0);
      const got = bundles.reduce(
        (s, b) => s + b.assignments.reduce((x, a) => x + (b.submissionCounts.get(a.id) ?? 0), 0),
        0,
      );
      return expected > 0 ? Math.min(100, Math.round((got / expected) * 1000) / 10) : null;
    })(),
  };

  return {
    generatedAt: new Date().toISOString(),
    filters,
    scope,
    totals,
    bySubject,
    byGrade,
    classes: classSummaries,
    trend,
    warnings,
  };
}
