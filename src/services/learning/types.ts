import type { ISODateString, UUID } from '@/types/common.types';

/**
 * Phase 6 — Personalized Learning Assistant contracts.
 * All derived data (profile, assessment, progress) is computed on demand from
 * the permission-scoped education repositories; only mutable learner state
 * (study plan, teaching preferences) is persisted.
 */

export type ExplanationStyle =
  | 'simple'        // ساده و مبتدی‌پسند
  | 'step_by_step'  // مرحله‌به‌مرحله
  | 'example'       // مثال‌محور
  | 'practice'      // تمرین‌محور
  | 'advanced';     // پیشرفته

export const EXPLANATION_STYLES: { id: ExplanationStyle; label: string }[] = [
  { id: 'simple', label: 'ساده و روان' },
  { id: 'step_by_step', label: 'مرحله‌به‌مرحله' },
  { id: 'example', label: 'با مثال' },
  { id: 'practice', label: 'با تمرین' },
  { id: 'advanced', label: 'پیشرفته' },
];

export interface LearningPrefs {
  userId: UUID;
  style: ExplanationStyle;
  /** 1 (beginner) … 5 (advanced). AdaptiveLearningService nudges it up/down. */
  difficulty: number;
  /** Minutes the student can realistically study per day — feeds the plan. */
  dailyMinutes: number;
  updatedAt: ISODateString;
}

export type LearningConfidence = 'low' | 'medium' | 'high';

export interface SubjectPerformance {
  subject: string;
  gradedCount: number;
  avgPercent: number;
  /** Positive = improving (recent half vs earlier half), negative = declining. */
  trend: number;
}

export interface WeakTopic {
  subject: string;
  /** Grade-entry title used as the topic proxy until finer-grained tagging exists. */
  topic: string;
  occurrences: number;
  avgPercent: number;
}

export interface LearningProfile {
  studentId: UUID;
  generatedAt: ISODateString;
  gradeLevel?: string;
  totalGraded: number;
  subjects: SubjectPerformance[];
  strengths: string[];
  weaknesses: string[];
  /** Subjects with too few graded items — explicitly NOT treated as weak. */
  insufficientData: string[];
  weakTopics: WeakTopic[];
  goals: string[];
}

export interface LearningLevel {
  subject: string;
  /** 1..5; null when data is insufficient — we never invent a level. */
  level: number | null;
  avgPercent: number;
  gradedCount: number;
  confidence: LearningConfidence;
}

export type StudyTaskStatus = 'pending' | 'done' | 'skipped';

export interface StudyTask {
  id: UUID;
  title: string;
  subject?: string;
  /** 'YYYY-MM-DD' local date the task is planned for. */
  date: string;
  plannedMinutes: number;
  status: StudyTaskStatus;
  source: 'auto' | 'manual';
  /** Linked education entity when the task came from a deadline. */
  refId?: UUID;
  createdAt: ISODateString;
  completedAt?: ISODateString;
}

export interface StudyPlan {
  id: UUID;
  studentId: UUID;
  /** 'YYYY-MM-DD' of the first planned day. */
  startDate: string;
  days: number;
  dailyMinutesBudget: number;
  priorities: string[];
  tasks: StudyTask[];
  generatedAt: ISODateString;
  updatedAt: ISODateString;
}

export interface LearningProgress {
  overallPercent: number | null;
  gradedCount: number;
  subjects: SubjectPerformance[];
  completedTasks: number;
  totalTasks: number;
  /** Consecutive days (ending today/yesterday) with at least one completed task. */
  streakDays: number;
  weakTopics: WeakTopic[];
  goals: string[];
  /** Human-readable next actions for the dashboard. */
  nextActions: string[];
}

export interface ClassInsightStudent {
  studentId: UUID;
  studentName: string;
  gradedCount: number;
  avgPercent: number | null;
  needsSupport: boolean;
}

export interface ClassInsight {
  classId: UUID;
  className: string;
  students: ClassInsightStudent[];
  subjects: SubjectPerformance[];
  commonWeakTopics: WeakTopic[];
  /** AI-ready aggregate summary (no per-student private AI data). */
  summary: string;
}
