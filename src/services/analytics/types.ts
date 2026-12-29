import type { UUID } from '@/types/common.types';

/** Phase 7 — School Analytics & Intelligence contracts. */

export interface AnalyticsFilters {
  /** پایه تحصیلی， «هفتم» */
  gradeLevel?: string;
  classId?: UUID;
  /** رشته/موضوع کلاس */
  subject?: string;
  /** ISO date YYYY-MM-DD (inclusive) */
  from?: string;
  to?: string;
}

export interface SubjectStat {
  subject: string;
  gradedCount: number;
  avgPercent: number | null;
  /** Later-half minus earlier-half average (percentage points); 0 when <4 items. */
  trend: number;
}

export interface ClassSummary {
  classId: UUID;
  name: string;
  gradeLevel: string;
  field: string;
  studentCount: number;
  teacherCount: number;
  assignmentCount: number;
  openAssignmentCount: number;
  examCount: number;
  gradedCount: number;
  avgPercent: number | null;
  /** Average submission rate across assignments (0-100); null when no assignments. */
  submissionRate: number | null;
  needsSupportCount: number;
  insufficientData: boolean;
}

export interface PeriodPoint {
  label: string;
  avgPercent: number | null;
  gradedCount: number;
}

export interface SchoolAnalytics {
  generatedAt: string;
  filters: AnalyticsFilters;
  scope: 'school' | 'teacher';
  totals: {
    classCount: number;
    studentCount: number;
    gradedCount: number;
    avgPercent: number | null;
    assignmentCount: number;
    examCount: number;
    submissionRate: number | null;
  };
  bySubject: SubjectStat[];
  byGrade: { gradeLevel: string; classCount: number; avgPercent: number | null; gradedCount: number }[];
  classes: ClassSummary[];
  trend: PeriodPoint[];
  /** Honest data-quality notes (missing/insufficient data never shown as zero). */
  warnings: string[];
}

export interface GradeDistributionBucket {
  label: string;
  count: number;
}

export interface ClassAnalytics {
  classId: UUID;
  name: string;
  gradeLevel: string;
  field: string;
  studentCount: number;
  teacherNames: string[];
  avgPercent: number | null;
  gradedCount: number;
  distribution: GradeDistributionBucket[];
  subjects: SubjectStat[];
  /** assignmentId -> completion stats */
  assignments: {
    id: UUID;
    title: string;
    dueAt?: string;
    status: string;
    maxPoints: number;
    submitted: number;
    graded: number;
    avgScorePercent: number | null;
    completionRate: number | null;
  }[];
  exams: {
    id: UUID;
    title: string;
    status: string;
    scheduledAt?: string;
    attempts: number;
    submitted: number;
    avgPercent: number | null;
  }[];
  commonWeakTopics: { topic: string; occurrences: number; avgPercent: number }[];
  studentsNeedingSupport: { studentId: UUID; studentName: string; avgPercent: number | null; gradedCount: number }[];
  trend: PeriodPoint[];
  insufficientData: boolean;
  warnings: string[];
}

export type RiskLevel = 'normal' | 'attention' | 'high';
export type RiskConfidence = 'low' | 'medium' | 'high';

export interface RiskEvidence {
  kind: 'declining_grades' | 'missed_assignments' | 'low_exam' | 'low_average' | 'weak_topics' | 'no_progress';
  label: string;
  detail: string;
  /** ISO date when the signal is time-bound. */
  at?: string;
}

export interface StudentRisk {
  studentId: UUID;
  studentName: string;
  classId: UUID;
  className: string;
  level: RiskLevel;
  confidence: RiskConfidence;
  /** Graded items considered — drives confidence honestly. */
  dataPoints: number;
  avgPercent: number | null;
  evidence: RiskEvidence[];
  recommendedActions: string[];
  insufficientData: boolean;
}

export interface TeacherInsight {
  teacherId: UUID;
  teacherName: string;
  classCount: number;
  classNames: string[];
  studentCount: number;
  gradedCount: number;
  avgPercent: number | null;
  /** Submissions still ungraded on closed assignments (backlog signal). */
  ungradedBacklog: number;
  /** Share of students needing support across their classes (null = no data). */
  supportRatio: number | null;
  note: string;
}

export type InterventionStatus = 'open' | 'in_progress' | 'completed' | 'dismissed';
export type InterventionEffectiveness = 'unknown' | 'effective' | 'partial' | 'ineffective';

export interface InterventionFollowUp {
  at: string;
  note: string;
  actorId?: UUID | null;
}

export interface Intervention {
  id: UUID;
  schoolId: UUID;
  studentId?: UUID | null;
  studentName?: string | null;
  className?: string | null;
  title: string;
  description: string;
  actions: string[];
  assigneeId?: UUID | null;
  assigneeName?: string | null;
  status: InterventionStatus;
  dueDate?: string | null;
  reviewDate?: string | null;
  followUps: InterventionFollowUp[];
  effectiveness: InterventionEffectiveness;
  createdBy: UUID;
  createdByName?: string;
  createdAt: string;
  updatedAt: string;
}

export type InterventionEventKind =
  | 'created'
  | 'updated'
  | 'follow_up'
  | 'status:open'
  | 'status:in_progress'
  | 'status:completed'
  | 'status:dismissed';

export interface InterventionEvent {
  id: UUID;
  interventionId: UUID;
  actorId?: UUID | null;
  actorName?: string;
  event: InterventionEventKind | string;
  detail?: unknown;
  createdAt: string;
}
