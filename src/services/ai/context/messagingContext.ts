import { repositories } from '@/data/repositories';
import type { UUID } from '@/types/common.types';
import type { AIContextBundle } from '../types';

/**
 * MessagingContextProvider — only surfaces what the repositories already
 * authorize: conversation titles/types the user belongs to, plus (optionally)
 * the tail of ONE conversation that forwarded content explicitly references.
 * Message bodies are never bulk-exported to the AI.
 */
export async function collectMessagingContext(
  user: { id: UUID; schoolId: UUID },
  focusConversationId?: UUID,
): Promise<AIContextBundle['messaging']> {
  const conversations = await repositories.messaging.listConversations(user.schoolId, user.id);
  const base: AIContextBundle['messaging'] = {
    conversations: conversations.map((c) => ({ id: c.id, title: c.title, type: c.type })),
  };

  if (!focusConversationId) return base;
  const focus = conversations.find((c) => c.id === focusConversationId);
  if (!focus) return base; // not a member -> no context leak

  try {
    const page = await repositories.messaging.getMessagesPage(focusConversationId, 10);
    base.focusConversation = {
      id: focus.id,
      title: focus.title,
      recentMessages: page.items
        .filter((m) => !m.isSystemEvent)
        .slice(-10)
        .map((m) => ({ senderName: m.senderName, text: m.text || 'پیوست', createdAt: m.createdAt })),
    };
  } catch {
    // Membership check failed inside the repository — silently drop the focus slice.
  }
  return base;
}
