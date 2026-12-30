import { storageService } from '@/services/storage/storageService';
import type { AIChatMessage, AIConversation, AIForwardedMessage } from './types';
import type { UUID } from '@/types/common.types';

/**
 * Per-user AI conversation persistence. Uses the existing storageService
 * (localStorage in dev, backend store in API mode) — no second database.
 * One canonical «معلم هوشمند» thread per user keeps history continuous.
 */
const KEY_PREFIX = 'ai_conversation_';
const MAX_MESSAGES = 200;

// Backward-compatible test/legacy fixture ID. Production sessions always use
// createAIConversationId(); this value is a valid UUID, never a descriptive slug.
export const AI_CONVERSATION_ID = '00000000-0000-4000-8000-000000000001' as UUID;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Generate the UUID required by the authenticated backend and AI Engine. */
export function createAIConversationId(): UUID {
  return crypto.randomUUID() as UUID;
}

function key(userId: UUID): string {
  return `${KEY_PREFIX}${userId}`;
}

export function loadAIConversation(userId: UUID): AIConversation | null {
  const saved = storageService.getItem<AIConversation | null>(key(userId), null);
  if (!saved) return null;

  // Migrate conversations created by older builds that used a literal
  // thread name instead of a UUID. Keep their messages/history.
  if (!UUID_PATTERN.test(saved.id)) {
    const migrated: AIConversation = {
      ...saved,
      id: createAIConversationId(),
      updatedAt: new Date().toISOString(),
    };
    saveAIConversation(migrated);
    return migrated;
  }

  return saved;
}

export function saveAIConversation(conv: AIConversation): void {
  storageService.setItem(key(conv.userId), {
    ...conv,
    messages: conv.messages.slice(-MAX_MESSAGES),
  });
}

export function clearAIConversation(userId: UUID): void {
  storageService.setItem(key(userId), null);
}

export function newAIMessage(
  role: AIChatMessage['role'],
  text: string,
  forwarded?: AIForwardedMessage[],
): AIChatMessage {
  return {
    id: `aimsg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    role,
    text,
    createdAt: new Date().toISOString(),
    ...(forwarded?.length ? { forwarded } : {}),
  };
}
