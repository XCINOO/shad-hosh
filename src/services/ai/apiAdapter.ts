import type { AIRequest, AIResponse, IAIService } from './types';
import { apiClient } from '@/services/api/apiClient';

/**
 * ApiAIAdapter — contract for the future independent AI backend.
 * The AI engine will be deployable separately; this adapter only needs the
 * request/response shapes in types.ts. Until the endpoint exists it surfaces
 * a clear error instead of silently falling back.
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
    return res;
  }
}
