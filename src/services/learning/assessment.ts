import type { LearningLevel, SubjectPerformance } from './types';

/**
 * LearningAssessmentService — transparent per-subject level estimation.
 * Level bands map average percent to 1..5; confidence grows with sample size.
 * Subjects without enough graded items return level=null — we never invent
 * an assessment from insufficient data.
 */

const MIN_FOR_LEVEL = 3;
const MIN_FOR_MEDIUM = 2;

function levelFromAvg(avgPercent: number): number {
  if (avgPercent >= 90) return 5;
  if (avgPercent >= 75) return 4;
  if (avgPercent >= 60) return 3;
  if (avgPercent >= 40) return 2;
  return 1;
}

export function assessSubjects(subjects: SubjectPerformance[]): LearningLevel[] {
  return subjects.map((s) => {
    const hasEnough = s.gradedCount >= MIN_FOR_LEVEL;
    const hasSome = s.gradedCount >= MIN_FOR_MEDIUM;
    return {
      subject: s.subject,
      level: hasEnough ? levelFromAvg(s.avgPercent) : null,
      avgPercent: s.avgPercent,
      gradedCount: s.gradedCount,
      confidence: hasEnough ? 'high' : hasSome ? 'medium' : 'low',
    };
  });
}
