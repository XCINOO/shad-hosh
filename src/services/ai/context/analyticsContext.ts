import type { UserProfile } from '@/types/user.types';
import { collectSchoolAnalytics, isAnalyticsStaff } from '@/services/analytics/schoolAnalytics';
import { assessStudentRisks } from '@/services/analytics/studentRisk';
import { interventionBackend } from '@/services/analytics/interventionStore';
import type { AIContextBundle } from '../types';

/**
 * AnalyticsContextProvider (Phase 7) — gives «معلم هوشمند» a compact,
 * permission-scoped school-analytics slice for staff roles. All numbers come
 * from the same services that power the analytics dashboard; students get
 * nothing here. Bounded: top subjects only, aggregate risk counts, open
 * intervention count — never raw student rows or AI conversations.
 */
export async function collectAnalyticsContext(user: UserProfile): Promise<AIContextBundle['analytics']> {
  if (!isAnalyticsStaff(user)) return undefined;
  try {
    const [analytics, risks, interventions] = await Promise.all([
      collectSchoolAnalytics(user, {}),
      assessStudentRisks(user, {}).catch(() => []),
      interventionBackend(user.schoolId, user.id)
        .list()
        .catch(() => []),
    ]);

    const subjects = analytics.bySubject.filter((s) => s.avgPercent !== null);
    const openInterventions = interventions.filter((i) => i.status === 'open' || i.status === 'in_progress').length;

    return {
      scope: analytics.scope,
      classCount: analytics.totals.classCount,
      studentCount: analytics.totals.studentCount,
      gradedCount: analytics.totals.gradedCount,
      avgPercent: analytics.totals.avgPercent,
      assignmentCount: analytics.totals.assignmentCount,
      examCount: analytics.totals.examCount,
      submissionRate: analytics.totals.submissionRate,
      topSubjects: subjects.slice(0, 5).map((s) => ({ subject: s.subject, avgPercent: s.avgPercent, gradedCount: s.gradedCount })),
      weakSubjects: subjects
        .filter((s) => (s.avgPercent ?? 100) < 60)
        .slice(0, 5)
        .map((s) => ({ subject: s.subject, avgPercent: s.avgPercent, gradedCount: s.gradedCount })),
      riskCounts: {
        high: risks.filter((r) => !r.insufficientData && r.level === 'high').length,
        attention: risks.filter((r) => !r.insufficientData && r.level === 'attention').length,
        insufficientData: risks.filter((r) => r.insufficientData).length,
      },
      openInterventions,
      period: 'all_time',
    };
  } catch {
    return undefined;
  }
}
