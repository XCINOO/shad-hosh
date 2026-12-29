import { clearStudyPlan, loadStudyPlan, saveStudyPlan } from './learningStore';
import type {
  LearningProfile,
  StudyPlan,
  StudyTask,
  StudyTaskStatus,
} from './types';
import type { UUID } from '@/types/common.types';

/**
 * StudyPlanService — generates and mutates the student's study plan.
 * Tasks are distributed across `days` so each day's load stays within
 * `dailyMinutesBudget` — no unrealistic schedules. Weak subjects and real
 * deadlines (assignments/exams) drive prioritization.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_TASKS_PER_DAY = 4;

export interface PlanSeed {
  /** Open assignments visible to the student (already permission-scoped). */
  assignments: { id: UUID; title: string; className?: string; dueAt?: string; maxPoints: number }[];
  /** Scheduled/open exams visible to the student. */
  exams: { id: UUID; title: string; className?: string; scheduledAt?: string }[];
  /** Resource titles the student can review (optional). */
  resources?: { id: UUID; title: string; subject?: string }[];
}

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(dateKey: string, n: number): string {
  const d = new Date(`${dateKey}T12:00:00`);
  d.setDate(d.getDate() + n);
  return toDateKey(d);
}

function minutesUntil(iso: string | undefined): number {
  if (!iso) return Number.POSITIVE_INFINITY;
  return new Date(iso).getTime() - Date.now();
}

function makeTask(
  partial: Pick<StudyTask, 'title' | 'date' | 'plannedMinutes'> &
    Partial<Pick<StudyTask, 'id' | 'subject' | 'refId' | 'source'>>,
): StudyTask {
  return {
    id: partial.id ?? `task-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title: partial.title,
    subject: partial.subject,
    date: partial.date,
    plannedMinutes: partial.plannedMinutes,
    refId: partial.refId,
    status: 'pending',
    source: partial.source ?? 'auto',
    createdAt: new Date().toISOString(),
  };
}

export function generateStudyPlan(input: {
  studentId: UUID;
  profile: LearningProfile;
  prefsDailyMinutes: number;
  days?: number;
  now?: Date;
  seed: PlanSeed;
}): StudyPlan {
  const { studentId, profile, seed } = input;
  const days = Math.max(1, Math.min(14, input.days ?? 7));
  const budget = Math.max(15, Math.min(240, input.prefsDailyMinutes || 45));
  const start = input.now ?? new Date();
  const startKey = toDateKey(start);

  // Priority queue: deadline-driven tasks first (soonest due), then weak-subject
  // review tasks sized to the daily budget, then optional resource reviews.
  interface Draft {
    title: string;
    subject?: string;
    minutes: number;
    refId?: UUID;
    deadlineAt?: number;
    priority: number; // lower = sooner
  }
  const drafts: Draft[] = [];

  for (const a of seed.assignments) {
    drafts.push({
      title: `انجام تکلیف: ${a.title}`,
      subject: a.className,
      minutes: 30,
      refId: a.id,
      deadlineAt: minutesUntil(a.dueAt),
      priority: 0,
    });
  }
  for (const e of seed.exams) {
    drafts.push({
      title: `مطالعه برای آزمون: ${e.title}`,
      subject: e.className,
      minutes: 40,
      refId: e.id,
      deadlineAt: minutesUntil(e.scheduledAt),
      priority: 1,
    });
  }
  for (const w of profile.weaknesses) {
    drafts.push({
      title: `مرور و تمرین ${w}`,
      subject: w,
      minutes: Math.min(45, budget),
      priority: 2,
    });
  }
  for (const t of profile.weakTopics.slice(0, 3)) {
    drafts.push({
      title: `تمرکز روی «${t.topic}» (${t.subject})`,
      subject: t.subject,
      minutes: 25,
      priority: 3,
    });
  }
  for (const s of profile.strengths.slice(0, 2)) {
    drafts.push({ title: `مرور سبک ${s}`, subject: s, minutes: 20, priority: 4 });
  }

  drafts.sort((a, b) => (a.deadlineAt ?? Infinity) - (b.deadlineAt ?? Infinity) || a.priority - b.priority);

  // Greedy day packing: fill each day up to budget, max MAX_TASKS_PER_DAY tasks.
  const dayLoad = new Array<number>(days).fill(0);
  const dayCount = new Array<number>(days).fill(0);
  const tasks: StudyTask[] = [];

  for (const d of drafts) {
    // Deadline tasks go on/before their due day when possible.
    let placed = false;
    const maxDay = d.deadlineAt != null && Number.isFinite(d.deadlineAt)
      ? Math.min(days - 1, Math.max(0, Math.floor(d.deadlineAt / DAY_MS)))
      : days - 1;
    for (let day = 0; day <= maxDay; day += 1) {
      if ((dayCount[day] ?? 0) >= MAX_TASKS_PER_DAY) continue;
      if ((dayLoad[day] ?? 0) + d.minutes > budget && (dayLoad[day] ?? 0) > 0) continue;
      tasks.push(
        makeTask({
          title: d.title,
          subject: d.subject,
          date: addDays(startKey, day),
          plannedMinutes: d.minutes,
          refId: d.refId,
        }),
      );
      dayLoad[day] = (dayLoad[day] ?? 0) + d.minutes;
      dayCount[day] = (dayCount[day] ?? 0) + 1;
      placed = true;
      break;
    }
    if (!placed && tasks.length < days * MAX_TASKS_PER_DAY) {
      // Overflow: attach to the lightest day even if it slightly exceeds budget
      // only when the day is still empty (never create an overloaded day).
      const lightest = dayLoad.indexOf(Math.min(...dayLoad));
      if ((dayCount[lightest] ?? 0) < MAX_TASKS_PER_DAY && (dayLoad[lightest] ?? 0) === 0) {
        tasks.push(
          makeTask({
            title: d.title,
            subject: d.subject,
            date: addDays(startKey, lightest),
            plannedMinutes: Math.min(d.minutes, budget),
            refId: d.refId,
          }),
        );
        dayLoad[lightest] = (dayLoad[lightest] ?? 0) + Math.min(d.minutes, budget);
        dayCount[lightest] = (dayCount[lightest] ?? 0) + 1;
      }
    }
  }

  const priorities = [...profile.weaknesses, ...profile.weakTopics.slice(0, 3).map((t) => t.topic)];

  return {
    id: `plan-${studentId}-${startKey}`,
    studentId,
    startDate: startKey,
    days,
    dailyMinutesBudget: budget,
    priorities,
    tasks: tasks.sort((a, b) => a.date.localeCompare(b.date)),
    generatedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export function getStudyPlan(userId: UUID): StudyPlan | null {
  return loadStudyPlan(userId);
}

export function savePlan(plan: StudyPlan): StudyPlan {
  const next = { ...plan, updatedAt: new Date().toISOString() };
  saveStudyPlan(next);
  return next;
}

export function deleteStudyPlan(userId: UUID): void {
  clearStudyPlan(userId);
}

export function setTaskStatus(plan: StudyPlan, taskId: UUID, status: StudyTaskStatus): StudyPlan {
  return savePlan({
    ...plan,
    tasks: plan.tasks.map((t) =>
      t.id === taskId
        ? {
            ...t,
            status,
            completedAt: status === 'done' ? new Date().toISOString() : undefined,
          }
        : t,
    ),
  });
}

export function addManualTask(
  plan: StudyPlan,
  input: { title: string; subject?: string; date: string; plannedMinutes: number },
): StudyPlan {
  const task = makeTask({
    ...input,
    plannedMinutes: Math.max(5, Math.min(180, input.plannedMinutes)),
    source: 'manual',
  });
  return savePlan({ ...plan, tasks: [...plan.tasks, task].sort((a, b) => a.date.localeCompare(b.date)) });
}

export function removeTask(plan: StudyPlan, taskId: UUID): StudyPlan {
  return savePlan({ ...plan, tasks: plan.tasks.filter((t) => t.id !== taskId) });
}

/** Recompute auto tasks while keeping manual ones and completion state. */
export function regeneratePlan(
  userId: UUID,
  profile: LearningProfile,
  prefsDailyMinutes: number,
  seed: PlanSeed,
  days?: number,
): StudyPlan {
  const existing = loadStudyPlan(userId);
  const manualDone = new Map(
    (existing?.tasks ?? []).filter((t) => t.source === 'manual').map((t) => [t.id, t]),
  );
  const fresh = generateStudyPlan({ studentId: userId, profile, prefsDailyMinutes, seed, days });
  fresh.tasks = [...fresh.tasks, ...manualDone.values()].sort((a, b) => a.date.localeCompare(b.date));
  return savePlan(fresh);
}
