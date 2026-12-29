import { storageService } from '@/services/storage/storageService';
import type { UUID } from '@/types/common.types';
import type { LearningPrefs, StudyPlan } from './types';

/**
 * Mutable learner state (study plan + teaching preferences). Derived analytics
 * are recomputed from the education repositories and never stored.
 * API mode TODO: back this with GET/PUT /learning/plan and /learning/prefs.
 */
const planKey = (userId: UUID) => `learning_plan_${userId}`;
const prefsKey = (userId: UUID) => `learning_prefs_${userId}`;

export function loadStudyPlan(userId: UUID): StudyPlan | null {
  return storageService.getItem<StudyPlan | null>(planKey(userId), null);
}

export function saveStudyPlan(plan: StudyPlan): void {
  storageService.setItem(planKey(plan.studentId), plan);
}

export function clearStudyPlan(userId: UUID): void {
  storageService.setItem(planKey(userId), null);
}

export function loadLearningPrefs(userId: UUID): LearningPrefs | null {
  return storageService.getItem<LearningPrefs | null>(prefsKey(userId), null);
}

export function saveLearningPrefs(prefs: LearningPrefs): void {
  storageService.setItem(prefsKey(prefs.userId), prefs);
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
