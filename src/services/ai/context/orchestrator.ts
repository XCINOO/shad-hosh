import type { UserProfile } from '@/types/user.types';
import type { UUID } from '@/types/common.types';
import { collectUserContext } from './userContext';
import { collectMessagingContext } from './messagingContext';
import { collectEducationContext } from './educationContext';
import { collectLearningContext } from './learningContext';
import { collectAnalyticsContext } from './analyticsContext';
import { memoryBackend } from '../memory';
import type { AIContextBundle, AIForwardedMessage } from '../types';

export interface BuildContextOptions {
  /** Conversation referenced by forwarded messages — used to pull a bounded,
   *  membership-checked slice of its recent history (RAG-style retrieval). */
  focusConversationId?: UUID;
  /** Forwarded content collected by the UI; merged into the bundle verbatim. */
  forwarded?: AIForwardedMessage[];
  /** Current user text — drives relevance-ranked memory retrieval. */
  query?: string;
}

/**
 * AIContextOrchestrator — the single entry point that assembles a structured,
 * permission-scoped context bundle for an AI request. Each provider returns
 * only data the current user is already authorized to see; nothing here
 * bypasses repository-level permission checks.
 */
export async function buildAIContext(
  user: UserProfile,
  options: BuildContextOptions = {},
): Promise<AIContextBundle> {
  const [education, messaging, learning, memory, analytics] = await Promise.all([
    collectEducationContext(user),
    collectMessagingContext(user, options.focusConversationId),
    collectLearningContext(user),
    // Long-term memory retrieval is relevance-ranked and permission-scoped:
    // the backend/store only ever returns the session user's own memories.
    options.query?.trim()
      ? memoryBackend(user.id).retrieve(options.query, 12).catch(() => [])
      : Promise.resolve([]),
    // Phase 7 — compact school-analytics slice (staff roles only; undefined for students).
    collectAnalyticsContext(user),
  ]);
  return {
    user: collectUserContext(user),
    education,
    messaging,
    learning,
    analytics: analytics ?? undefined,
    memory: memory.length ? memory : undefined,
    forwarded: options.forwarded ?? [],
  };
}
