import type { UserProfile } from '@/types/user.types';
import type { UUID } from '@/types/common.types';
import { collectSchoolAnalytics } from './schoolAnalytics';
import { collectClassAnalytics } from './classAnalytics';
import { assessStudentRisks } from './studentRisk';
import { collectTeacherInsights } from './teacherInsights';
import { interventionBackend, toCsv, downloadCsv } from './interventionStore';
import type { AnalyticsFilters } from './types';

/**
 * AnalyticsReportService — downloadable CSV reports (Excel-compatible).
 * Reports are generated from the SAME permission-scoped services as the
 * dashboard, so exported numbers always match what the user sees on screen.
 * "PDF" is supported via the browser print dialog on the report views.
 * `*Csv` builders are pure (testable); `export*` wrappers trigger downloads.
 */

export async function schoolReportCsv(user: UserProfile, filters: AnalyticsFilters): Promise<string> {
  const a = await collectSchoolAnalytics(user, filters);
  const rows: (string | number | null)[][] = [
    ['گزارش عملکرد مدرسه'],
    ['تاریخ تولید', a.generatedAt],
    ['دامنه', a.scope === 'school' ? 'کل مدرسه' : 'کلاس‌های من'],
    [],
    ['شاخص', 'مقدار'],
    ['تعداد کلاس', a.totals.classCount],
    ['دانش‌آموزان', a.totals.studentCount],
    ['رکوردهای نمره', a.totals.gradedCount],
    ['میانگین عملکرد (٪)', a.totals.avgPercent ?? 'بدون داده'],
    ['تکالیف', a.totals.assignmentCount],
    ['آزمون‌ها', a.totals.examCount],
    ['نرخ تحویل تکالیف (٪)', a.totals.submissionRate ?? 'بدون داده'],
    [],
    ['درس', 'تعداد نمره', 'میانگین (٪)', 'روند'],
    ...a.bySubject.map((s) => [s.subject, s.gradedCount, s.avgPercent ?? '', s.trend]),
    [],
    ['پایه', 'تعداد کلاس', 'میانگین (٪)', 'تعداد نمره'],
    ...a.byGrade.map((g) => [g.gradeLevel, g.classCount, g.avgPercent ?? '', g.gradedCount]),
    [],
    ['کلاس', 'پایه', 'رشته', 'دانش‌آموز', 'میانگین (٪)', 'نرخ تحویل (٪)', 'تکالیف', 'آزمون'],
    ...a.classes.map((c) => [
      c.name, c.gradeLevel, c.field, c.studentCount,
      c.avgPercent ?? '', c.submissionRate ?? '', c.assignmentCount, c.examCount,
    ]),
    [],
    ['هشدارهای کیفیت داده'],
    ...a.warnings.map((w) => [w]),
  ];
  return toCsv(rows);
}

export async function classReportCsv(user: UserProfile, classId: UUID, filters: AnalyticsFilters): Promise<string> {
  const c = await collectClassAnalytics(user, classId, filters);
  if (!c) throw new Error('دسترسی به این کلاس ندارید.');
  const rows: (string | number | null)[][] = [
    [`گزارش کلاس: ${c.name}`],
    ['پایه', c.gradeLevel],
    ['رشته', c.field],
    ['دانش‌آموزان', c.studentCount],
    ['معلمان', c.teacherNames.join('، ') || '-'],
    ['میانگین عملکرد (٪)', c.avgPercent ?? 'بدون داده'],
    ['تعداد نمره', c.gradedCount],
    [],
    ['توزیع نمرات', 'تعداد'],
    ...c.distribution.map((d) => [d.label, d.count]),
    [],
    ['تکلیف', 'وضعیت', 'تحویل‌شده', 'تصحیح‌شده', 'میانگین نمره (٪)', 'نرخ تحویل (٪)'],
    ...c.assignments.map((a) => [
      a.title, a.status, a.submitted, a.graded, a.avgScorePercent ?? '', a.completionRate ?? '',
    ]),
    [],
    ['آزمون', 'وضعیت', 'شرکت‌کنندگان', 'انجام‌شده', 'میانگین (٪)'],
    ...c.exams.map((e) => [e.title, e.status, e.attempts, e.submitted, e.avgPercent ?? '']),
    [],
    ['مبحث ضعیف پرتکرار', 'تکرار', 'میانگین (٪)'],
    ...c.commonWeakTopics.map((t) => [t.topic, t.occurrences, t.avgPercent]),
    [],
    ['دانش‌آموز نیازمند حمایت', 'میانگین (٪)', 'تعداد نمره'],
    ...c.studentsNeedingSupport.map((s) => [s.studentName, s.avgPercent ?? '', s.gradedCount]),
    [],
    ...c.warnings.map((w) => [w]),
  ];
  return toCsv(rows);
}

export async function subjectReportCsv(user: UserProfile, filters: AnalyticsFilters): Promise<string> {
  const a = await collectSchoolAnalytics(user, { ...filters });
  const rows: (string | number | null)[][] = [
    ['گزارش درس‌ها'],
    ['درس', 'تعداد نمره', 'میانگین (٪)', 'روند'],
    ...a.bySubject.map((s) => [s.subject, s.gradedCount, s.avgPercent ?? '', s.trend]),
  ];
  return toCsv(rows);
}

export async function studentProgressReportCsv(user: UserProfile, filters: AnalyticsFilters): Promise<string> {
  const risks = await assessStudentRisks(user, filters);
  const rows: (string | number | null)[][] = [
    ['گزارش پیشرفت و نیازمند حمایت دانش‌آموزان'],
    ['نام', 'کلاس', 'سطح ریسک', 'اطمینان داده', 'میانگین (٪)', 'تعداد داده', 'شواهد', 'اقدام پیشنهادی'],
    ...risks.map((r) => [
      r.studentName, r.className,
      r.insufficientData ? 'داده ناکافی' : r.level === 'high' ? 'اولویت بالا' : r.level === 'attention' ? 'نیازمند توجه' : 'عادی',
      r.confidence,
      r.avgPercent ?? '',
      r.dataPoints,
      r.evidence.map((e) => e.label).join(' | '),
      r.recommendedActions.join(' | '),
    ]),
  ];
  return toCsv(rows);
}

export async function teacherInsightsReportCsv(user: UserProfile, filters: AnalyticsFilters): Promise<string> {
  const insights = await collectTeacherInsights(user, filters);
  const rows: (string | number | null)[][] = [
    ['گزارش تحلیل معلمان'],
    ['معلم', 'تعداد کلاس', 'دانش‌آموزان', 'تعداد نمره', 'میانگین (٪)', 'تکالیف تصحیح‌نشده', 'نیازمند حمایت (٪)', 'یادداشت'],
    ...insights.map((t) => [
      t.teacherName, t.classCount, t.studentCount, t.gradedCount,
      t.avgPercent ?? '', t.ungradedBacklog, t.supportRatio ?? '', t.note,
    ]),
  ];
  return toCsv(rows);
}

export async function interventionsReportCsv(user: UserProfile): Promise<string> {
  const backend = interventionBackend(user.schoolId, user.id);
  return backend.exportCsv();
}

// ---- Download wrappers ----

export async function exportSchoolReport(user: UserProfile, filters: AnalyticsFilters): Promise<void> {
  downloadCsv(`school-report-${Date.now()}.csv`, await schoolReportCsv(user, filters));
}
export async function exportClassReport(user: UserProfile, classId: UUID, filters: AnalyticsFilters): Promise<void> {
  const c = await collectClassAnalytics(user, classId, filters);
  downloadCsv(`class-report-${c?.name ?? classId}-${Date.now()}.csv`, await classReportCsv(user, classId, filters));
}
export async function exportSubjectReport(user: UserProfile, filters: AnalyticsFilters): Promise<void> {
  downloadCsv(`subject-report-${Date.now()}.csv`, await subjectReportCsv(user, filters));
}
export async function exportStudentProgressReport(user: UserProfile, filters: AnalyticsFilters): Promise<void> {
  downloadCsv(`student-progress-report-${Date.now()}.csv`, await studentProgressReportCsv(user, filters));
}
export async function exportTeacherInsightsReport(user: UserProfile, filters: AnalyticsFilters): Promise<void> {
  downloadCsv(`teacher-insights-report-${Date.now()}.csv`, await teacherInsightsReportCsv(user, filters));
}
export async function exportInterventionsReport(user: UserProfile): Promise<void> {
  downloadCsv(`interventions-report-${Date.now()}.csv`, await interventionsReportCsv(user));
}
