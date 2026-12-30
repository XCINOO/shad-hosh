import { repositories } from '@/data/repositories';
import { buildLearningProfile } from '@/services/learning/profile';
import { getLearningPrefs } from '@/services/learning/adaptive';
import { getStudyPlan } from '@/services/learning/studyPlan';
import { syncLearnerState } from '@/services/learning/learningStore';
import type { UserProfile } from '@/types/user.types';
import type { AIContextBundle } from '../types';

/**
 * LearningContextProvider — Phase 6 slice of the AI context. Only students get
 * a personal learning profile; for every other role this returns undefined so
 * no student-private analytics leak into shared contexts.
 */
export async function collectLearningContext(user: UserProfile): Promise<AIContextBundle['learning']> {
  if (user.role !== 'student') return undefined;

  const edu = repositories.education;
  const [grades, classes, schedule] = await Promise.all([
    edu.getMyGrades(),
    edu.listMyClasses(),
    edu.listSchedule(),
  ]);
  const profile = buildLearningProfile({
    studentId: user.id,
    gradeLevel: user.gradeLevel,
    grades,
    classes,
    schedule,
  });
  await syncLearnerState(user.id);
  const prefs = getLearningPrefs(user.id);
  const plan = getStudyPlan(user.id);
  const today = new Date().toISOString().slice(0, 10);

  return {
    strengths: profile.strengths,
    weaknesses: profile.weaknesses,
    insufficientData: profile.insufficientData,
    weakTopics: profile.weakTopics.map((t) => ({ subject: t.subject, topic: t.topic, avgPercent: t.avgPercent })),
    goals: profile.goals,
    overallPercent: profile.subjects.length
      ? Math.round(
          (profile.subjects.reduce((s, x) => s + x.avgPercent * x.gradedCount, 0) /
            Math.max(1, profile.subjects.reduce((s, x) => s + x.gradedCount, 0))) *
            10,
        ) / 10
      : null,
    explanationStyle: prefs.style,
    difficulty: prefs.difficulty,
    dailyMinutes: prefs.dailyMinutes,
    nextTasks: (plan?.tasks ?? [])
      .filter((t) => t.status === 'pending' && t.date >= today)
      .slice(0, 5)
      .map((t) => ({ title: t.title, date: t.date, plannedMinutes: t.plannedMinutes, subject: t.subject })),
  };
}
