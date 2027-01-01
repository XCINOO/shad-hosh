import type { AIRequest, AIResponse, IAIService } from './types';
import { apiClient } from '@/services/api/apiClient';
import { extractMemoriesFromUserText, memoryBackend } from './memory';

/**
 * ApiAIAdapter — authenticated request adapter for the independent AI backend.
 * Long-term memory is owned by the main Shad Hosh backend. The frontend only
 * extracts explicit, durable user statements and saves them through /ai/memories;
 * it never sends memory writes directly to the AI Engine.
 */
export class ApiAIAdapter implements IAIService {
  async chat(request: AIRequest): Promise<AIResponse> {
    const res = await apiClient.request<AIResponse>({
      method: 'POST',
      path: '/ai/chat',
      // Must outlast the backend's AI_ENGINE_TIMEOUT_MS (default 30s).
      timeoutMs: 45_000,
      body: {
        conversationId: request.conversationId,
        text: request.text,
        history: request.history.slice(-20),
        context: request.context,
      },
    });
    if (!res?.text) throw new Error('پاسخ نامعتبر از سرویس هوش مصنوعی');

    // Keep chat latency independent from optional memory persistence. The
    // extractor only accepts explicit preference/goal/weakness patterns.
    const candidates = extractMemoriesFromUserText(request.text);
    const explicit = /(?:یادت\s*باشه|به\s*خاطر\s*بسپار|فراموش\s*نکن)\s*(?:که\s*)?(.{5,180})/u.exec(request.text);
    if (explicit?.[1]) {
      candidates.push({
        memoryType: 'personal',
        category: 'user_fact',
        content: explicit[1].trim(),
        source: 'user_stated',
        confidence: 1,
        importance: 5,
      });
    }
    if (candidates.length) {
      const store = memoryBackend(request.userId);
      void Promise.allSettled(candidates.map((memory) => store.upsert(memory)));
    }

    return res;
  }
}
