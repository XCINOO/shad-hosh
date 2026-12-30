import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './AuthProvider';
import { buildAIContext } from '@/services/ai/context/orchestrator';
import { createAIService } from '@/services/ai/mockAdapter';
import {
  createAIConversationId,
  clearAIConversation,
  loadAIConversation,
  newAIMessage,
  saveAIConversation,
} from '@/services/ai/conversationStore';
import {
  extractMemoriesFromUserText,
  memoryBackend,
  summarizeConversation,
} from '@/services/ai/memory';
import type {
  AIConversation,
  AIForwardedMessage,
  IAIService,
} from '@/services/ai/types';
import type { UUID } from '@/types/common.types';

/** Staged forward payload waiting to be consumed by the AI thread UI. */
export interface PendingAIForward {
  messages: AIForwardedMessage[];
  note?: string;
  /** Conversation the messages came from — used as the context "focus". */
  focusConversationId?: UUID;
}

interface AIAssistantContextValue {
  conversation: AIConversation | null;
  isThinking: boolean;
  /** Last send failed; `retryLast` replays it. */
  lastError: string | null;
  sendMessage: (text: string, forwarded?: AIForwardedMessage[], focusConversationId?: UUID) => Promise<void>;
  stageForward: (payload: PendingAIForward) => void;
  pendingForward: PendingAIForward | null;
  consumePendingForward: () => PendingAIForward | null;
  resetConversation: () => void;
  retryLast: () => Promise<void>;
}

const AIAssistantContext = createContext<AIAssistantContextValue | null>(null);
const HISTORY_LIMIT = 20;
const SUMMARIZE_THRESHOLD = 60;
const SUMMARY_CATEGORY = 'rolling_summary';

/** Compress older turns into ONE conversational memory (updated in place). */
async function maybeSummarizeHistory(userId: string, messages: AIConversation['messages']) {
  if (messages.length <= SUMMARIZE_THRESHOLD) return;
  try {
    const backend = memoryBackend(userId);
    const existing = (await backend.list()).find(
      (m) => m.memoryType === 'conversational' && m.category === SUMMARY_CATEGORY,
    );
    const summary = summarizeConversation(
      messages.slice(0, Math.floor(messages.length / 2)).map((m) => ({ role: m.role, text: m.text })),
    );
    await backend.upsert({
      ...(existing ? { id: existing.id } : {}),
      memoryType: 'conversational',
      category: SUMMARY_CATEGORY,
      content: `خلاصه‌ی گفت‌وگوهای قبلی:\n${summary}`,
      source: 'ai_inferred',
      confidence: 0.6,
      importance: 4,
      keywords: ['خلاصه', 'گفتگو', 'history'],
    });
  } catch {
    // Memory is best-effort — never break the chat over it.
  }
}

export const AIAssistantProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const serviceRef = useRef<IAIService | null>(null);
  if (!serviceRef.current) serviceRef.current = createAIService();
  const service = serviceRef.current as IAIService;

  const [conversation, setConversation] = useState<AIConversation | null>(null);
  const [isThinking, setIsThinking] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [pendingForward, setPendingForward] = useState<PendingAIForward | null>(null);
  const lastFailedRef = useRef<{ text: string; forwarded?: AIForwardedMessage[]; focusConversationId?: UUID } | null>(null);
  // Guards against double-send while a reply is in flight.
  const busyRef = useRef(false);

  useEffect(() => {
    setConversation(user ? loadAIConversation(user.id) : null);
    setPendingForward(null);
    lastFailedRef.current = null;
    setLastError(null);
  }, [user?.id]);

  const persist = useCallback(
    (conv: AIConversation) => {
      saveAIConversation(conv);
      setConversation(conv);
    },
    [],
  );

  const sendMessage = useCallback(
    async (text: string, forwarded?: AIForwardedMessage[], focusConversationId?: UUID) => {
      if (!user || busyRef.current) return;
      const trimmed = text.trim();
      if (!trimmed && !forwarded?.length) return;
      busyRef.current = true;
      setIsThinking(true);
      setLastError(null);

      const base: AIConversation =
        conversation ??
        ({
          id: createAIConversationId(),
          userId: user.id,
          messages: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        } satisfies AIConversation);

      const userMsg = newAIMessage('user', trimmed || 'این پیام‌ها را بررسی کن', forwarded);
      const withUser: AIConversation = {
        ...base,
        updatedAt: new Date().toISOString(),
        messages: [...base.messages, userMsg],
      };
      persist(withUser);
      lastFailedRef.current = { text: trimmed, forwarded, focusConversationId };

      try {
        // Rolling summary: when history grows past the window, older turns are
        // compressed into a conversational memory instead of loading forever.
        void maybeSummarizeHistory(user.id, withUser.messages);

        const context = await buildAIContext(user, {
          focusConversationId,
          forwarded: forwarded ?? [],
          query: trimmed || (forwarded ?? []).map((f) => f.text).join(' '),
        });
        const res = await service.chat({
          conversationId: base.id,
          userId: user.id,
          text: trimmed || 'این پیام‌های فورواردشده را بررسی کن',
          history: withUser.messages.slice(-HISTORY_LIMIT),
          context,
        });
        const assistantMsg = newAIMessage('assistant', res.text);
        persist({
          ...withUser,
          updatedAt: new Date().toISOString(),
          messages: [...withUser.messages, assistantMsg],
        });
        lastFailedRef.current = null;

        // Extract durable facts from the user's message (fire-and-forget;
        // memory writes must never block or break the chat).
        const backend = memoryBackend(user.id);
        for (const mem of extractMemoriesFromUserText(trimmed)) {
          void backend.upsert(mem).catch(() => undefined);
        }
      } catch (err) {
        setLastError(err instanceof Error ? err.message : 'خطا در برقراری ارتباط با معلم هوشمند');
        // Mark the user message as unanswered so retry can replay cleanly.
        persist(withUser);
      } finally {
        busyRef.current = false;
        setIsThinking(false);
      }
    },
    [conversation, persist, service, user],
  );

  const retryLast = useCallback(async () => {
    const failed = lastFailedRef.current;
    if (!failed || !user) return;
    // Drop the unanswered user message before replaying.
    setConversation((prev) => {
      if (!prev) return prev;
      const next = { ...prev, messages: prev.messages.slice(0, -1) };
      saveAIConversation(next);
      return next;
    });
    await sendMessage(failed.text, failed.forwarded, failed.focusConversationId);
  }, [sendMessage, user]);

  const stageForward = useCallback((payload: PendingAIForward) => {
    setPendingForward(payload);
  }, []);

  const consumePendingForward = useCallback(() => {
    const p = pendingForward;
    if (p) setPendingForward(null);
    return p;
  }, [pendingForward]);

  const resetConversation = useCallback(() => {
    if (!user) return;
    clearAIConversation(user.id);
    setConversation(null);
    setLastError(null);
    lastFailedRef.current = null;
  }, [user]);

  const value = useMemo<AIAssistantContextValue>(
    () => ({
      conversation,
      isThinking,
      lastError,
      sendMessage,
      stageForward,
      pendingForward,
      consumePendingForward,
      resetConversation,
      retryLast,
    }),
    [conversation, isThinking, lastError, sendMessage, stageForward, pendingForward, consumePendingForward, resetConversation, retryLast],
  );

  return <AIAssistantContext.Provider value={value}>{children}</AIAssistantContext.Provider>;
};

export function useAIAssistant(): AIAssistantContextValue {
  const ctx = useContext(AIAssistantContext);
  if (!ctx) throw new Error('useAIAssistant must be used inside AIAssistantProvider');
  return ctx;
}
