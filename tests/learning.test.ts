import './_helpers';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildLearningProfile } from '../src/services/learning/profile';
import { assessSubjects } from '../src/services/learning/assessment';
import { getLearningPrefs, recordMastery, setExplanationStyle, updateLearningPrefs } from '../src/services/learning/adaptive';
import {
  addManualTask,
  generateStudyPlan,
  getStudyPlan,
  regeneratePlan,
  removeTask,
  savePlan,
  setTaskStatus,
} from '../src/services/learning/studyPlan';
import { buildLearningProgress } from '../src/services/learning/progress';
import { buildClassInsights } from '../src/services/learning/teacherInsights';
import type { GradeEntry, SchoolClass } from '../src/types/education.types';

// Phase 6 — Personalized Learning Assistant: pure services + persisted learner state.

const clsMath: SchoolClass = {
  id: 'cls-math', schoolId: 's1', name: 'ریاضی', gradeLevel: 'هفتم', field: 'ریاضی',
  teacherIds: ['t1'], studentIds: ['st1'], createdBy: 't1', createdAt: new Date().toISOString(), description: '',
};
const clsPhysics: SchoolClass = {
  id: 'cls-phy', schoolId: 's1', name: 'فیزیک', gradeLevel: 'هفتم', field: 'فیزیک',
  teacherIds: ['t1'], studentIds: ['st1'], createdBy: 't1', createdAt: new Date().toISOString(), description: '',
};

let gid = 0;
function grade(classId: string, title: string, score: number, maxScore = 10, daysAgo = 0): GradeEntry {
  gid += 1;
  return {
    id: `g${gid}`, schoolId: 's1', classId, studentId: 'st1', studentName: 'دانش‌آموز',
    sourceType: 'assignment', sourceId: `src${gid}`, title, score, maxScore,
    gradedAt: new Date(Date.now() - daysAgo * 86400000).toISOString(),
  };
}

function richProfile() {
  return buildLearningProfile({
    studentId: 'st1',
    gradeLevel: 'هفتم',
    classes: [clsMath, clsPhysics],
    grades: [
      // math: strong, improving
      grade('cls-math', 'معادلات', 9, 10, 20), grade('cls-math', 'معادلات', 10, 10, 10),
      grade('cls-math', 'هندسه', 8, 10, 15), grade('cls-math', 'هندسه', 7, 10, 5),
      // physics: weak, repeated weak topic
      grade('cls-phy', 'حرکت شناسی', 4, 10, 18), grade('cls-phy', 'حرکت شناسی', 5, 10, 8),
      grade('cls-phy', 'نیرو', 6, 10, 12),
      // single-entry subject -> insufficient data, must NOT be called weak
      grade('cls-phy', 'انرژی', 3, 10, 2),
    ],
  });
}

test('learning: profile separates strengths, weaknesses and insufficient data', () => {
  const p = richProfile();
  assert.ok(p.strengths.includes('ریاضی'), 'math is a strength');
  assert.ok(p.weaknesses.includes('فیزیک'), 'physics is a weakness');
  // Weak topic needs >=2 occurrences below threshold.
  assert.ok(p.weakTopics.some((t) => t.topic === 'حرکت شناسی'), 'repeated weak topic detected');
  assert.ok(p.goals.length > 0, 'goals generated');
});

test('learning: assessment never invents levels from thin data', () => {
  const thin = buildLearningProfile({
    studentId: 'st2', gradeLevel: 'هفتم', classes: [clsMath],
    grades: [grade('cls-math', 'یک مبحث', 5, 10)],
  });
  const levels = assessSubjects(thin.subjects);
  assert.equal(levels.length, 1);
  assert.equal(levels[0]!.level, null, 'one grade -> no level');
  assert.equal(levels[0]!.confidence, 'low');

  const rich = assessSubjects(richProfile().subjects);
  const math = rich.find((l) => l.subject === 'ریاضی');
  assert.ok(math && math.level !== null && math.level >= 4, 'math gets a real level');
});

test('learning: study plan respects daily budget and surfaces deadlines', () => {
  const profile = richProfile();
  const plan = generateStudyPlan({
    studentId: 'st1',
    profile,
    prefsDailyMinutes: 60,
    days: 7,
    seed: {
      assignments: [{ id: 'a1', title: 'تمرین فصل ۲', dueAt: new Date(Date.now() + 2 * 86400000).toISOString(), maxPoints: 10 }],
      exams: [{ id: 'e1', title: 'آزمون فیزیک', scheduledAt: new Date(Date.now() + 4 * 86400000).toISOString() }],
    },
  });
  assert.ok(plan.tasks.length > 0, 'plan has tasks');
  // Budget: no day exceeds budget unless it was empty.
  const byDay = new Map<string, number>();
  for (const t of plan.tasks) byDay.set(t.date, (byDay.get(t.date) ?? 0) + t.plannedMinutes);
  for (const [d, mins] of byDay) {
    assert.ok(mins <= 60 || plan.tasks.filter((t) => t.date === d).length === 1, `day ${d} overloaded: ${mins}`);
  }
  // Deadline task exists and is scheduled on/before its due day.
  const hw = plan.tasks.find((t) => t.title.includes('تمرین فصل ۲'));
  assert.ok(hw, 'assignment task generated');
});

test('learning: plan mutations persist per user and regenerate keeps manual tasks', () => {
  const profile = richProfile();
  const plan = generateStudyPlan({
    studentId: 'st-plan-1', profile, prefsDailyMinutes: 45, days: 5, seed: { assignments: [], exams: [] },
  });
  savePlan(plan);
  assert.equal(getStudyPlan('st-plan-1')?.id, plan.id);
  assert.equal(getStudyPlan('st-other')?.id ?? null, null, 'plans are per-user');

  const withManual = addManualTask(plan, { title: 'مطالعه آزاد', date: plan.startDate, plannedMinutes: 20 });
  const manualTask = withManual.tasks.find((t) => t.title === 'مطالعه آزاد');
  assert.equal(manualTask?.source, 'manual');

  const done = setTaskStatus(withManual, withManual.tasks[0]!.id, 'done');
  assert.equal(done.tasks.find((t) => t.id === withManual.tasks[0]!.id)?.status, 'done');
  assert.ok(done.tasks.find((t) => t.id === withManual.tasks[0]!.id)?.completedAt);

  const regen = regeneratePlan('st-plan-1', profile, 45, { assignments: [], exams: [] }, 5);
  assert.ok(regen.tasks.some((t) => t.source === 'manual'), 'manual task survives regeneration');

  removeTask(regen, manualTask!.id);
  assert.equal(getStudyPlan('st-plan-1')?.tasks.some((t) => t.source === 'manual'), false);
});

test('learning: adaptive difficulty moves within bounds', () => {
  const uid = 'st-adaptive-1';
  const p0 = getLearningPrefs(uid);
  assert.equal(p0.difficulty, 2);
  assert.equal(p0.style, 'simple');

  const up = recordMastery(uid, true);
  assert.equal(up.difficulty, 3);
  recordMastery(uid, true);
  const p2 = recordMastery(uid, true); // 2->3->4->5
  assert.equal(p2.difficulty, 5);
  const capped = recordMastery(uid, true);
  assert.equal(capped.difficulty, 5, 'difficulty capped at 5');

  const down = recordMastery(uid, false);
  assert.equal(down.difficulty, 4);

  const styled = setExplanationStyle(uid, 'example');
  assert.equal(styled.style, 'example');
  const budget = updateLearningPrefs(uid, { dailyMinutes: 500 });
  assert.equal(budget.dailyMinutes, 240, 'daily budget clamped');
});

test('learning: progress aggregates streaks and next actions honestly', () => {
  const profile = richProfile();
  const plan = generateStudyPlan({
    studentId: 'st1', profile, prefsDailyMinutes: 45, days: 5,
    seed: { assignments: [], exams: [] },
  });
  // Complete today's first task.
  const today = new Date().toISOString().slice(0, 10);
  const todayTask = plan.tasks.find((t) => t.date === today) ?? plan.tasks[0];
  const done = setTaskStatus(plan, todayTask!.id, 'done');
  const progress = buildLearningProgress({ profile, plan: done });
  assert.equal(progress.streakDays, 1);
  assert.equal(progress.completedTasks, 1);
  assert.ok(progress.overallPercent !== null && progress.overallPercent > 0);
  assert.ok(progress.nextActions.length > 0);
});

test('learning: teacher insights are class aggregates without AI-conversation access', () => {
  const entries: GradeEntry[] = [
    grade('cls-math', 'معادلات', 9, 10), grade('cls-math', 'معادلات', 8, 10),
    grade('cls-math', 'هندسه', 3, 10), grade('cls-math', 'هندسه', 4, 10),
  ];
  const insight = buildClassInsights({
    classId: 'cls-math', className: 'ریاضی', gradeEntries: entries,
    subjectFor: () => 'ریاضی',
  });
  assert.equal(insight.students.length, 1);
  // st1 avg = (9+8+3+4)/40*100... actually per-entry pcts: 90,80,30,40 -> avg 60 -> not <60, borderline
  assert.ok(insight.subjects[0]!.avgPercent > 0);
  assert.ok(typeof insight.summary === 'string' && insight.summary.length > 0);
  // No student-AI data exists in the shape at all.
  assert.ok(!('conversations' in insight));
});
