import type { LearningProfile, LearningProgress, StudyPlan } from './types';

/**
 * LearningProgressService — aggregates profile + plan into dashboard-ready
 * numbers. Streak counts consecutive days (ending today or yesterday) with at
 * least one completed task — no fake activity is ever reported.
 */

function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function shiftDay(key: string, n: number): string {
  const d = new Date(`${key}T12:00:00`);
  d.setDate(d.getDate() + n);
  return dayKey(d.toISOString());
}

export function buildLearningProgress(input: {
  profile: LearningProfile;
  plan: StudyPlan | null;
}): LearningProgress {
  const { profile, plan } = input;

  const graded = profile.subjects.filter((s) => s.gradedCount > 0);
  const totalPct = graded.reduce((s, x) => s + x.avgPercent * x.gradedCount, 0);
  const totalCount = graded.reduce((s, x) => s + x.gradedCount, 0);
  const overallPercent = totalCount > 0 ? Math.round((totalPct / totalCount) * 10) / 10 : null;

  const tasks = plan?.tasks ?? [];
  const completed = tasks.filter((t) => t.status === 'done');
  const doneDays = new Set(completed.map((t) => t.date));

  // Streak: walk backwards from today (or yesterday if today has none yet).
  let streak = 0;
  let cursor = dayKey(new Date().toISOString());
  if (!doneDays.has(cursor)) cursor = shiftDay(cursor, -1);
  while (doneDays.has(cursor)) {
    streak += 1;
    cursor = shiftDay(cursor, -1);
  }

  const nextActions: string[] = [];
  const todayKey = dayKey(new Date().toISOString());
  const todayTasks = tasks.filter((t) => t.date === todayKey && t.status === 'pending');
  if (todayTasks.length > 0) {
    nextActions.push(`${todayTasks.length} تکلیف امروز در برنامه‌ی مطالعه داری`);
  }
  for (const w of profile.weaknesses.slice(0, 2)) {
    nextActions.push(`تمرین هدفمند ${w} پیشنهاد می‌شود`);
  }
  for (const t of profile.weakTopics.slice(0, 2)) {
    nextActions.push(`مرور «${t.topic}» — میانگین فعلی ${Math.round(t.avgPercent)}٪`);
  }
  if (nextActions.length === 0 && profile.totalGraded === 0) {
    nextActions.push('با اولین تصحیح تکلیف یا آزمون، پروفایل یادگیری‌ات ساخته می‌شود');
  }

  return {
    overallPercent,
    gradedCount: profile.totalGraded,
    subjects: profile.subjects,
    completedTasks: completed.length,
    totalTasks: tasks.length,
    streakDays: streak,
    weakTopics: profile.weakTopics,
    goals: profile.goals,
    nextActions,
  };
}
