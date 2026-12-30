import { IS_MOCK_BACKEND } from '@/config/app.config';
import { apiClient } from '@/services/api/apiClient';
import { storageService } from '@/services/storage/storageService';
import type { UUID } from '@/types/common.types';
import type { LearningPrefs, StudyPlan } from './types';

/**
 * Mutable learner state (study plan + teaching preferences). Derived analytics
 * are recomputed from the education repositories and never stored.
 * localStorage is the synchronous cache; in API mode the server keeps the copy
 * that follows the user between devices. A "dirty" flag marks changes that have
 * not reached the server yet, so a failed save is retried, not overwritten.
 */
type Kind = 'plan' | 'prefs';

const key = (kind: Kind, userId: UUID) => `learning_${kind}_${userId}`;
const dirtyKey = (kind: Kind, userId: UUID) => `learning_dirty_${kind}_${userId}`;

let queue: Promise<unknown> = Promise.resolve();

/** Sends the latest local value; calls run one at a time to keep their order. */
function push(kind: Kind, userId: UUID): Promise<boolean> {
  const run = queue.then(async () => {
    const value = storageService.getItem<unknown>(key(kind, userId), null);
    try {
      await apiClient.request({ method: 'PUT', path: `/learning/${kind}`, body: { [kind]: value } });
    } catch {
      return false;
    }
    const latest = storageService.getItem<unknown>(key(kind, userId), null);
    if (JSON.stringify(latest) === JSON.stringify(value)) storageService.setItem(dirtyKey(kind, userId), false);
    return true;
  });
  queue = run;
  return run;
}

function save(kind: Kind, userId: UUID, value: unknown): void {
  storageService.setItem(key(kind, userId), value);
  if (IS_MOCK_BACKEND) return;
  storageService.setItem(dirtyKey(kind, userId), true);
  void push(kind, userId);
}

/** Reconciles the local cache with the server. Returns false if the server was unreachable. */
export async function syncLearnerState(userId: UUID): Promise<boolean> {
  if (IS_MOCK_BACKEND) return true;
  try {
    await queue;
    const server = await apiClient.request<{ plan: StudyPlan | null; planSaved: boolean; prefs: LearningPrefs | null }>({
      method: 'GET',
      path: '/learning/state',
    });
    let ok = true;
    for (const kind of ['plan', 'prefs'] as const) {
      const dirty = storageService.getItem<boolean>(dirtyKey(kind, userId), false);
      const onServer = kind === 'plan' ? server.planSaved : server.prefs !== null;
      const local = storageService.getItem<unknown>(key(kind, userId), null);
      if (dirty || (!onServer && local !== null)) {
        // Unsent change, or data created before server storage existed.
        ok = (await push(kind, userId)) && ok;
      } else if (onServer) {
        const value = kind === 'plan' ? server.plan : { ...server.prefs, userId };
        storageService.setItem(key(kind, userId), value);
      }
    }
    return ok;
  } catch {
    return false;
  }
}

export function loadStudyPlan(userId: UUID): StudyPlan | null {
  return storageService.getItem<StudyPlan | null>(key('plan', userId), null);
}

export function saveStudyPlan(plan: StudyPlan): void {
  save('plan', plan.studentId, plan);
}

export function clearStudyPlan(userId: UUID): void {
  save('plan', userId, null);
}

export function loadLearningPrefs(userId: UUID): LearningPrefs | null {
  return storageService.getItem<LearningPrefs | null>(key('prefs', userId), null);
}

export function saveLearningPrefs(prefs: LearningPrefs): void {
  save('prefs', prefs.userId, prefs);
}

export function defaultLearningPrefs(userId: UUID): LearningPrefs {
  return {
    userId,
    style: 'simple',
    difficulty: 2,
    dailyMinutes: 45,
    updatedAt: new Date().toISOString(),
  };
}
