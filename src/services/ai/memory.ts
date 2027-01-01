import { apiClient } from '@/services/api/apiClient';
import { backendMode } from '@/data/repositories';
import { storageService } from '@/services/storage/storageService';
import type { UUID } from '@/types/common.types';

/**
 * Phase 6.1 — Long-term AI memory client.
 * Two backends behind one interface:
 *  - ApiMemoryBackend → /ai/memories on the Hono backend (real Postgres).
 *  - MockMemoryBackend → storageService (dev/mock mode only, documented).
 * Ownership is always derived from the session server-side; the client never
 * sends a userId for memory operations.
 */

export type AIMemoryType = 'personal' | 'educational' | 'conversational' | 'system';
export type AIMemorySource = 'verified' | 'user_stated' | 'ai_inferred' | 'temporary';

export interface AIMemory {
  id: UUID;
  userId: UUID;
  schoolId: UUID;
  memoryType: AIMemoryType;
  category: string;
  content: string;
  source: AIMemorySource;
  confidence: number;
  importance: number;
  keywords: string[];
  expiresAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AIMemoryInput {
  memoryType: AIMemoryType;
  category?: string;
  content: string;
  source?: AIMemorySource;
  confidence?: number;
  importance?: number;
  keywords?: string[];
  expiresAt?: string | null;
  id?: UUID;
}

export interface RetrievedAIMemory {
  id: UUID;
  memoryType: AIMemoryType;
  category: string;
  content: string;
  source: AIMemorySource;
  confidence: number;
  importance: number;
  score: number;
  updatedAt: string;
}

export interface IMemoryBackend {
  list(): Promise<AIMemory[]>;
  upsert(input: AIMemoryInput): Promise<AIMemory>;
  remove(id: UUID): Promise<void>;
  clear(): Promise<{ deleted: number }>;
  /** Ranked retrieval for context building (bounded, permission-scoped). */
  retrieve(query: string, limit?: number): Promise<RetrievedAIMemory[]>;
}

// ---------- Mock backend (dev only) ----------

const MOCK_KEY = 'ai_memories';
const MAX_MOCK = 300;

function loadMock(userId: UUID): AIMemory[] {
  const all = storageService.getItem<Record<UUID, AIMemory[]>>(MOCK_KEY, {});
  return all[userId] ?? [];
}

function saveMock(userId: UUID, items: AIMemory[]): void {
  const all = storageService.getItem<Record<UUID, AIMemory[]>>(MOCK_KEY, {});
  all[userId] = items.slice(-MAX_MOCK);
  storageService.setItem(MOCK_KEY, all);
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[۰-۹٠-٩]/g, ' ')
    .split(/[\s،,؛;:!؟?()«»"'\-–—_/\\|]+/)
    .filter((t) => t.length >= 2);
}

function rank(memories: AIMemory[], query: string, limit: number): RetrievedAIMemory[] {
  const qTokens = new Set(tokenize(query));
  const now = Date.now();
  return memories
    .filter((m) => !m.expiresAt || new Date(m.expiresAt).getTime() > now)
    .map((m) => {
      const kw = new Set([...m.keywords, ...tokenize(m.content)].map((k) => k.toLowerCase()));
      let overlap = 0;
      for (const t of qTokens) if (kw.has(t)) overlap += 1;
      const recency = Math.max(0, 1 - (now - new Date(m.updatedAt).getTime()) / (30 * 24 * 3600 * 1000));
      const score = overlap * 3 + m.importance * 0.8 + m.confidence * 0.6 + recency * 0.5;
      return { m, score, overlap };
    })
    // A non-empty query must share at least one token — otherwise memories are
    // unrelated noise and would bloat the model context.
    .filter(({ score, overlap }) => score > 0.8 && (qTokens.size === 0 || overlap > 0))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ m, score }) => ({
      id: m.id,
      memoryType: m.memoryType,
      category: m.category,
      content: m.content.slice(0, 280),
      source: m.source,
      confidence: m.confidence,
      importance: m.importance,
      score: Math.round(score * 100) / 100,
      updatedAt: m.updatedAt,
    }));
}

class MockMemoryBackend implements IMemoryBackend {
  constructor(private readonly userId: UUID) {}

  async list(): Promise<AIMemory[]> {
    return loadMock(this.userId);
  }

  async upsert(input: AIMemoryInput): Promise<AIMemory> {
    const items = loadMock(this.userId);
    const now = new Date().toISOString();
    const norm = input.content.replace(/\s+/g, ' ').trim().toLowerCase();

    if (input.id) {
      const idx = items.findIndex((m) => m.id === input.id);
      if (idx < 0) throw new Error('حافظه یافت نشد.');
      const next: AIMemory = {
        ...items[idx]!,
        memoryType: input.memoryType,
        category: input.category ?? items[idx]!.category,
        content: input.content,
        source: input.source ?? items[idx]!.source,
        confidence: input.confidence ?? items[idx]!.confidence,
        importance: input.importance ?? items[idx]!.importance,
        keywords: input.keywords ?? items[idx]!.keywords,
        expiresAt: input.expiresAt ?? items[idx]!.expiresAt,
        updatedAt: now,
      };
      items[idx] = next;
      saveMock(this.userId, items);
      return next;
    }

    const dup = items.find((m) => m.content.replace(/\s+/g, ' ').trim().toLowerCase() === norm);
    if (dup) {
      dup.content = input.content;
      dup.category = input.category ?? dup.category;
      dup.confidence = Math.max(dup.confidence, input.confidence ?? dup.confidence);
      dup.importance = Math.max(dup.importance, input.importance ?? dup.importance);
      dup.keywords = [...new Set([...dup.keywords, ...(input.keywords ?? [])])];
      dup.updatedAt = now;
      saveMock(this.userId, items);
      return dup;
    }

    const row: AIMemory = {
      id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      userId: this.userId,
      schoolId: '',
      memoryType: input.memoryType,
      category: input.category ?? 'fact',
      content: input.content,
      source: input.source ?? 'ai_inferred',
      confidence: input.confidence ?? 0.5,
      importance: input.importance ?? 3,
      keywords: input.keywords?.length ? input.keywords : tokenize(input.content).slice(0, 12),
      expiresAt: input.expiresAt ?? null,
      createdAt: now,
      updatedAt: now,
    };
    items.push(row);
    saveMock(this.userId, items);
    return row;
  }

  async remove(id: UUID): Promise<void> {
    const items = loadMock(this.userId).filter((m) => m.id !== id);
    saveMock(this.userId, items);
  }

  async clear(): Promise<{ deleted: number }> {
    const n = loadMock(this.userId).length;
    saveMock(this.userId, []);
    return { deleted: n };
  }

  async retrieve(query: string, limit = 12): Promise<RetrievedAIMemory[]> {
    return rank(loadMock(this.userId), query, limit);
  }
}

// ---------- API backend ----------

interface ApiMemoryRow {
  id: string; user_id: string; school_id: string; memory_type: AIMemoryType;
  category: string; content: string; source: AIMemorySource; confidence: number;
  importance: number; keywords: string[]; expires_at: string | null;
  created_at: string; updated_at: string;
}

function fromRow(r: ApiMemoryRow): AIMemory {
  return {
    id: r.id, userId: r.user_id, schoolId: r.school_id,
    memoryType: r.memory_type, category: r.category, content: r.content,
    source: r.source, confidence: r.confidence, importance: r.importance,
    keywords: r.keywords ?? [], expiresAt: r.expires_at,
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

class ApiMemoryBackend implements IMemoryBackend {
  constructor(readonly _userId: UUID) {}

  async list(): Promise<AIMemory[]> {
    const rows = await apiClient.request<ApiMemoryRow[]>({ method: 'GET', path: '/ai/memories' });
    return (rows ?? []).map(fromRow);
  }

  async upsert(input: AIMemoryInput): Promise<AIMemory> {
    const row = await apiClient.request<ApiMemoryRow>({
      method: 'POST',
      path: '/ai/memories',
      body: input,
    });
    return fromRow(row);
  }

  async remove(id: UUID): Promise<void> {
    await apiClient.request({ method: 'DELETE', path: `/ai/memories/${id}` });
  }

  async clear(): Promise<{ deleted: number }> {
    return apiClient.request<{ deleted: number }>({ method: 'DELETE', path: '/ai/memories' });
  }

  async retrieve(query: string, limit = 12): Promise<RetrievedAIMemory[]> {
    return apiClient.request<RetrievedAIMemory[]>({
      method: 'GET',
      path: '/ai/memories/search',
      query: { q: query, limit: String(limit) },
    });
  }
}

export function memoryBackend(userId: UUID): IMemoryBackend {
  return backendMode === 'api' ? new ApiMemoryBackend(userId) : new MockMemoryBackend(userId);
}

// ---------- Extraction heuristics (mock-mode; real extraction belongs to the AI backend) ----------

const STYLE_RE = /(?:همیشه|همواره|ترجیح می‌دهم|ترجیح میدم|دوست دارم).{0,60}(ساده|آسان|سلسله‌مراتب|مرحله‌به‌مرحله|با مثال|با تمرین|پیشرفته).{0,40}(توضیح|آموزش|بگو)/;
const GOAL_RE = /(هدفم اینه|هدفم این است|می‌خوام|می خواهم|برنامه دارم)\s+(.{3,80})/;
const STRUGGLE_RE = /(در|تو)\s+(.{2,30})\s+(ضعیف هستم|ضعیفم|ضعیف|مشکل دارم|نمی‌فهمم|سخت میاد|دشوار است)/;

/** Extract durable facts from one user message. Conservative: only explicit statements. */
export function extractMemoriesFromUserText(text: string): AIMemoryInput[] {
  const out: AIMemoryInput[] = [];
  const t = text.trim();

  if (STYLE_RE.test(t)) {
    out.push({
      memoryType: 'personal', category: 'preference',
      content: `ترجیح می‌دهد توضیحات به سبک مشخص ارائه شود: ${t.slice(0, 120)}`,
      source: 'user_stated', importance: 4, keywords: tokenize(t).slice(0, 8),
    });
  }
  const goal = GOAL_RE.exec(t);
  if (goal && /(?:یاد بگیرم|بهتر کنم|پیشرفت کنم|قبول شوم|تسلط پیدا کنم|مطالعه کنم|تمرین کنم|بخوانم|یادگیری)/.test(goal[2]!)) {
    out.push({
      memoryType: 'educational', category: 'goal',
      content: `هدف کاربر: ${goal[2]!.trim()}`,
      source: 'user_stated', importance: 4, keywords: tokenize(goal[2]!).slice(0, 8),
    });
  }
  const struggle = STRUGGLE_RE.exec(t);
  if (struggle) {
    out.push({
      memoryType: 'educational', category: 'weakness',
      content: `کاربر در «${struggle[2]!.trim()}» احساس ضعف/مشکل دارد`,
      source: 'user_stated', importance: 4, keywords: tokenize(struggle[2]!).slice(0, 8),
    });
  }
  return out;
}

/** Rolling summary of old conversation turns — stored as conversational memory. */
export function summarizeConversation(messages: { role: string; text: string }[], maxChars = 1200): string {
  const lines = messages
    .filter((m) => m.text.trim())
    .slice(-30)
    .map((m) => `${m.role === 'user' ? 'کاربر' : 'معلم هوشمند'}: ${m.text.trim().slice(0, 160)}`);
  let out = lines.join('\n');
  if (out.length > maxChars) out = out.slice(0, maxChars) + '…';
  return out;
}
