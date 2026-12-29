import { repositories } from '@/data/repositories';
import type { UserProfile } from '@/types/user.types';
import type { UUID } from '@/types/common.types';
import { avgOf, inDateRange, pct } from './stats';
import { accessibleClasses, isAnalyticsStaff } from './schoolAnalytics';
import type { AnalyticsFilters, RiskConfidence, RiskEvidence, RiskLevel, StudentRisk } from './types';

/**
 * StudentRiskAssessmentService — evidence-based early-warning detection.
 * Every alert carries its evidence, contributing dates and a data-sufficiency
 * confidence. Missing data is NEVER treated as poor performance: students
 * with too little data are flagged `insufficientData`, not "high risk".
 * No ranking or punitive labeling — output is support-oriented only.
 */

const DECLINE_POINTS = 15;
const LOW_AVG = 55;
const VERY_LOW_AVG = 45;
const LOW_EXAM = 50;

function confidenceFor(dataPoints: number): RiskConfidence {
  if (dataPoints >= 6) return 'high';
  if (dataPoints >= 3) return 'medium';
  return 'low';
}

function actionsFor(evidence: RiskEvidence[]): string[] {
  const kinds = new Set(evidence.map((e) => e.kind));
  const out: string[] = [];
  if (kinds.has('declining_grades') || kinds.has('low_average') || kinds.has('low_exam')) {
    out.push('جلسه‌ی تشخیصی با معلم درس مربوطه برای شناسایی مانع یادگیری');
    out.push('برنامه‌ی تمرین جبرانی کوتاه‌مدت (۲–۳ هفته) با بازخورد منظم');
  }
  if (kinds.has('missed_assignments')) {
    out.push('پیگیری علت عدم تحویل تکالیف و هماهنگی زمان‌بندی با دانش‌آموز');
  }
  if (kinds.has('weak_topics')) {
    out.push('مرور مباحث ضعیف شناسایی‌شده با روش متفاوت (مثال/گام‌به‌گام)');
  }
  if (out.length === 0) out.push('پایش منظم پیشرفت در هفته‌های آینده');
  return out.slice(0, 4);
}

interface StudentBucket {
  studentId: UUID;
  studentName: string;
  grades: { p: number; at: number; title: string }[];
  missedAssignments: { title: string; dueAt?: string }[];
  examPcts: number[];
}

export async function assessStudentRisks(
  user: UserProfile,
  filters: AnalyticsFilters = {},
): Promise<StudentRisk[]> {
  if (!isAnalyticsStaff(user)) return [];
  const classes = (await accessibleClasses(user)).filter(
    (c) =>
      (!filters.gradeLevel || c.gradeLevel === filters.gradeLevel) &&
      (!filters.classId || c.id === filters.classId) &&
      (!filters.subject || c.field === filters.subject),
  );

  const directory = await repositories.users.listSchoolDirectory(user.schoolId).catch(() => [] as UserProfile[]);
  const nameOf = (id: UUID) => directory.find((u) => u.id === id)?.displayName ?? '';

  const results: StudentRisk[] = [];

  for (const cls of classes) {
    const [assignments, exams, grades] = await Promise.all([
      repositories.education.listAssignments(cls.id),
      repositories.education.listExams(cls.id),
      repositories.education.listGradebook(cls.id),
    ]);

    const buckets = new Map<UUID, StudentBucket>();
    const bucket = (id: UUID, name: string) => {
      const b = buckets.get(id) ?? { studentId: id, studentName: name, grades: [], missedAssignments: [], examPcts: [] };
      buckets.set(id, b);
      return b;
    };

    for (const sid of cls.studentIds) {
      bucket(sid, nameOf(sid));
    }

    for (const g of grades) {
      if (!cls.studentIds.includes(g.studentId)) continue;
      if (!inDateRange(g.gradedAt, filters)) continue;
      const p = pct(g.score, g.maxScore);
      if (p === null) continue;
      const b = bucket(g.studentId, g.studentName);
      b.studentName = g.studentName || b.studentName;
      b.grades.push({ p, at: Date.parse(g.gradedAt), title: g.title });
    }

    // Missed assignments: closed assignments the student never submitted.
    const closed = assignments.filter((a) => a.status === 'closed' && inDateRange(a.dueAt ?? a.createdAt, filters));
    for (const a of closed) {
      const subs = await repositories.education.listSubmissions(a.id);
      const submitted = new Set(subs.map((s) => s.studentId));
      for (const sid of cls.studentIds) {
        if (!submitted.has(sid)) bucket(sid, nameOf(sid)).missedAssignments.push({ title: a.title, dueAt: a.dueAt });
      }
    }

    // Exam performance per student.
    for (const e of exams) {
      if (!inDateRange(e.scheduledAt ?? e.createdAt, filters)) continue;
      const attempts = await repositories.education.listExamAttempts(e.id);
      for (const att of attempts) {
        if (!cls.studentIds.includes(att.studentId)) continue;
        if (att.status !== 'submitted' && att.status !== 'graded') continue;
        if (att.maxScore <= 0 || att.totalScore === undefined) continue;
        const b = bucket(att.studentId, att.studentName || nameOf(att.studentId));
        b.studentName = att.studentName || b.studentName;
        b.examPcts.push((att.totalScore / att.maxScore) * 100);
      }
    }

    for (const b of buckets.values()) {
      const dataPoints = b.grades.length + b.examPcts.length;
      const allPcts = [...b.grades.map((g) => g.p), ...b.examPcts];
      const avg = avgOf(allPcts);
      const evidence: RiskEvidence[] = [];

      const insufficientData = dataPoints < 2 && b.missedAssignments.length === 0;
      // Zero signal at all (no grades, no exams, no misses) — a brand-new
      // student is not a risk case and not even "insufficient data" noise.
      if (dataPoints === 0 && b.missedAssignments.length === 0) continue;

      // Declining grades: chronological halves of graded items.
      const sorted = [...b.grades].sort((a, b2) => a.at - b2.at);
      if (sorted.length >= 4) {
        const mid = Math.floor(sorted.length / 2);
        const earlier = avgOf(sorted.slice(0, mid).map((g) => g.p));
        const later = avgOf(sorted.slice(mid).map((g) => g.p));
        if (earlier !== null && later !== null && earlier - later >= DECLINE_POINTS) {
          evidence.push({
            kind: 'declining_grades',
            label: 'افت عملکرد',
            detail: `میانگین نمرات از ${Math.round(earlier)}٪ به ${Math.round(later)}٪ رسیده است.`,
            at: new Date(sorted[sorted.length - 1]!.at).toISOString(),
          });
        }
      }

      if (b.missedAssignments.length >= 2) {
        evidence.push({
          kind: 'missed_assignments',
          label: 'تکالیف تحویل‌نشده',
          detail: `${b.missedAssignments.length} تکلیف بسته بدون تحویل: ${b.missedAssignments.slice(0, 3).map((m) => m.title).join('، ')}`,
          at: b.missedAssignments[b.missedAssignments.length - 1]?.dueAt,
        });
      } else if (b.missedAssignments.length === 1 && dataPoints >= 1) {
        evidence.push({
          kind: 'missed_assignments',
          label: 'تکلیف تحویل‌نشده',
          detail: `تکلیف «${b.missedAssignments[0]!.title}» تحویل نشده است.`,
          at: b.missedAssignments[0]!.dueAt,
        });
      }

      if (b.examPcts.length > 0) {
        const examAvg = avgOf(b.examPcts);
        if (examAvg !== null && examAvg < LOW_EXAM) {
          evidence.push({
            kind: 'low_exam',
            label: 'عملکرد ضعیف در آزمون',
            detail: `میانگین آزمون‌ها ${Math.round(examAvg)}٪ است.`,
          });
        }
      }

      if (avg !== null && dataPoints >= 2 && avg < LOW_AVG) {
        evidence.push({
          kind: 'low_average',
          label: 'میانگین پایین',
          detail: `میانگین کلی ${Math.round(avg)}٪ بر اساس ${dataPoints} رکورد است.`,
        });
      }

      const weakTopics = new Map<string, number>();
      for (const g of b.grades) {
        if (g.p < 50) weakTopics.set(g.title, (weakTopics.get(g.title) ?? 0) + 1);
      }
      const repeatedWeak = [...weakTopics.entries()].filter(([, c]) => c >= 2);
      if (repeatedWeak.length > 0) {
        evidence.push({
          kind: 'weak_topics',
          label: 'مباحث ضعیف مکرر',
          detail: repeatedWeak.map(([t, c]) => `«${t}» (${c} بار)`).join('، '),
        });
      }

      let level: RiskLevel = 'normal';
      if (!insufficientData) {
        const strongSignals = evidence.filter((e) => e.kind === 'declining_grades' || e.kind === 'low_exam' || e.kind === 'low_average').length;
        const avgVeryLow = avg !== null && avg < VERY_LOW_AVG;
        if (evidence.length >= 3 || (strongSignals >= 2 && evidence.length >= 2) || (avgVeryLow && evidence.length >= 1)) {
          level = 'high';
        } else if (evidence.length >= 1) {
          level = 'attention';
        }
      }

      if (insufficientData) {
        results.push({
          studentId: b.studentId,
          studentName: b.studentName || 'دانش‌آموز',
          classId: cls.id,
          className: cls.name,
          level: 'normal',
          confidence: 'low',
          dataPoints,
          avgPercent: avg,
          evidence: [],
          recommendedActions: [],
          insufficientData: true,
        });
        continue;
      }

      if (level === 'normal' && evidence.length === 0) continue; // healthy students not listed

      results.push({
        studentId: b.studentId,
        studentName: b.studentName || 'دانش‌آموز',
        classId: cls.id,
        className: cls.name,
        level,
        confidence: confidenceFor(dataPoints),
        dataPoints,
        avgPercent: avg,
        evidence,
        recommendedActions: actionsFor(evidence),
        insufficientData: false,
      });
    }
  }

  const rank: Record<RiskLevel, number> = { high: 0, attention: 1, normal: 2 };
  results.sort((a, b) => rank[a.level] - rank[b.level] || (a.avgPercent ?? 101) - (b.avgPercent ?? 101));
  return results;
}
