import { defaultLearningPrefs, loadLearningPrefs, saveLearningPrefs } from './learningStore';
import type { ExplanationStyle, LearningPrefs } from './types';
import type { UUID } from '@/types/common.types';

/**
 * AdaptiveLearningService — owns the learner's teaching preferences and the
 * difficulty dial. Difficulty moves up when the student demonstrates mastery
 * (correct answers / completed review tasks) and down when they signal
 * struggle; bounds keep it in 1..5.
 */

const MIN_DIFFICULTY = 1;
const MAX_DIFFICULTY = 5;

export function getLearningPrefs(userId: UUID): LearningPrefs {
  return loadLearningPrefs(userId) ?? defaultLearningPrefs(userId);
}

export function updateLearningPrefs(
  userId: UUID,
  patch: Partial<Pick<LearningPrefs, 'style' | 'dailyMinutes'>>,
): LearningPrefs {
  const current = getLearningPrefs(userId);
  const next: LearningPrefs = {
    ...current,
    ...patch,
    userId,
    updatedAt: new Date().toISOString(),
  };
  if (patch.dailyMinutes != null) {
    next.dailyMinutes = Math.max(15, Math.min(240, Math.round(patch.dailyMinutes)));
  }
  saveLearningPrefs(next);
  return next;
}

export function setExplanationStyle(userId: UUID, style: ExplanationStyle): LearningPrefs {
  return updateLearningPrefs(userId, { style });
}

/** Returns the new difficulty after a mastery signal. */
export function recordMastery(userId: UUID, mastered: boolean): LearningPrefs {
  const current = getLearningPrefs(userId);
  const difficulty = Math.max(
    MIN_DIFFICULTY,
    Math.min(MAX_DIFFICULTY, current.difficulty + (mastered ? 1 : -1)),
  );
  const next = { ...current, difficulty, updatedAt: new Date().toISOString() };
  saveLearningPrefs(next);
  return next;
}
