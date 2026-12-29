import './_helpers';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadRepos, registerVia } from './_helpers';
import {
  extractMemoriesFromUserText,
  memoryBackend,
  summarizeConversation,
} from '../src/services/ai/memory';
import { buildAIContext } from '../src/services/ai/context/orchestrator';
import { MockAIAdapter } from '../src/services/ai/mockAdapter';
import { AI_CONVERSATION_ID } from '../src/services/ai/conversationStore';
import type { UUID } from '../src/types/common.types';

// Phase 6.1 — long-term memory: extraction, persistence, isolation, ranked retrieval.

function uid(tag: string): UUID {
  return `mem-test-${tag}-${Date.now()}` as UUID;
}

test('memory: extraction captures explicit user facts only', () => {
  const prefs = extractMemoriesFromUserText('لطفاً همیشه با مثال توضیح بده');
  assert.equal(prefs.length, 1);
  assert.equal(prefs[0]!.memoryType, 'personal');
  assert.equal(prefs[0]!.source, 'user_stated');

  const goals = extractMemoriesFromUserText('می‌خوام نمره‌ام در ریاضی رو بهتر کنم');
  assert.equal(goals[0]!.memoryType, 'educational');
  assert.equal(goals[0]!.category, 'goal');

  const weak = extractMemoriesFromUserText('در کسرها مشکل دارم');
  assert.equal(weak[0]!.memoryType, 'educational');
  assert.equal(weak[0]!.category, 'weakness');

  // Ordinary chatter must NOT become a memory.
  assert.equal(extractMemoriesFromUserText('سلام، خوبی؟').length, 0);
  assert.equal(extractMemoriesFromUserText('تکالیف من رو بگو').length, 0);
});

test('memory: mock backend persists, scopes per user, deletes and clears', async () => {
  const userA = uid('a');
  const userB = uid('b');
  const a = memoryBackend(userA);
  const b = memoryBackend(userB);

  const saved = await a.upsert({
    memoryType: 'educational', category: 'weakness',
    content: 'کاربر در «کسرها» ضعف دارد', source: 'user_stated', importance: 4,
  });
  assert.ok(saved.id);
  assert.equal((await a.list()).length, 1);
  assert.equal((await b.list()).length, 0, 'user B must not see user A memories');

  // Update in place via id.
  await a.upsert({ ...saved, id: saved.id, content: 'کاربر در «کسرها» ضعف دارد (به‌روز)' });
  const list = await a.list();
  assert.equal(list.length, 1, 'upsert with id must update, not duplicate');
  assert.match(list[0]!.content, /به‌روز/);

  await a.remove(saved.id);
  assert.equal((await a.list()).length, 0);

  await a.upsert({ memoryType: 'personal', category: 'preference', content: 'x', source: 'user_stated' });
  await a.upsert({ memoryType: 'educational', category: 'goal', content: 'y', source: 'user_stated' });
  const cleared = await a.clear();
  assert.equal(cleared.deleted, 2);
  assert.equal((await a.list()).length, 0);
});

test('memory: retrieval ranks relevant memories and drops expired ones', async () => {
  const user = uid('rank');
  const backend = memoryBackend(user);
  await backend.upsert({
    memoryType: 'educational', category: 'weakness',
    content: 'ضعف در کسرها و عددهای اعشاری', keywords: ['کسر', 'ریاضی'], importance: 4,
  });
  await backend.upsert({
    memoryType: 'personal', category: 'preference',
    content: 'دوست دارد با مثال توضیح داده شود', keywords: ['مثال', 'توضیح'], importance: 3,
  });
  await backend.upsert({
    memoryType: 'conversational', category: 'note',
    content: 'یادداشت قدیمی منقضی‌شده', expiresAt: new Date(Date.now() - 1000).toISOString(),
  });

  const hits = await backend.retrieve('کسر ریاضی', 5);
  assert.ok(hits.length >= 1);
  assert.equal(hits[0]!.content.includes('کسر'), true, 'relevant memory ranked first');
  assert.ok(!hits.some((h) => h.content.includes('منقضی‌شده')), 'expired memory excluded');
  assert.ok(hits[0]!.score > 0);
});

test('memory: orchestrator injects ranked memory into context; adapter personalizes', async () => {
  const r = await loadRepos();
  const session = await registerVia(r, 'student', `mem_student_${Date.now() % 100000}`);
  const backend = memoryBackend(session.user.id);
  await backend.upsert({
    memoryType: 'educational', category: 'weakness',
    content: 'ضعف در کسرها', keywords: ['کسر'], importance: 4,
  });

  const ctx = await buildAIContext(session.user, { query: 'کسرها را توضیح بده' });
  assert.ok(ctx.memory && ctx.memory.length > 0, 'query must surface relevant memories');
  assert.ok(ctx.memory!.some((m) => m.content.includes('کسر')));

  // Irrelevant query returns no memory noise.
  const ctx2 = await buildAIContext(session.user, { query: 'zzzqqq-nonexistent-token' });
  assert.equal(ctx2.memory, undefined);

  const ai = new MockAIAdapter();
  const res = await ai.chat({
    conversationId: AI_CONVERSATION_ID, userId: session.user.id,
    text: 'نمی‌فهمم', history: [], context: ctx,
  });
  assert.ok(res.text.length > 10);
});

test('memory: summarizeConversation compresses bounded history', () => {
  const msgs = Array.from({ length: 40 }, (_, i) => ({
    role: i % 2 === 0 ? 'user' : 'assistant',
    text: `پیام شماره ${i} درباره‌ی ریاضی`,
  }));
  const summary = summarizeConversation(msgs);
  assert.ok(summary.length <= 1210, 'summary is bounded');
  assert.match(summary, /کاربر:/);
  assert.match(summary, /معلم هوشمند:/);
});
