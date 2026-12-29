import './_helpers';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadRepos, registerVia } from './_helpers';
import { MockAIAdapter } from '../src/services/ai/mockAdapter';
import { buildAIContext } from '../src/services/ai/context/orchestrator';
import {
  AI_CONVERSATION_ID,
  clearAIConversation,
  loadAIConversation,
  newAIMessage,
  saveAIConversation,
} from '../src/services/ai/conversationStore';
import type { AIContextBundle, AIRequest } from '../src/services/ai/types';

// Phase 4 — «معلم هوشمند»: contracts, mock adapter intents, context scoping, persistence.

function emptyContext(overrides: Partial<AIContextBundle> = {}): AIContextBundle {
  return {
    user: {
      id: 'u1',
      displayName: 'دانش‌آموز نمونه',
      role: 'student',
      roleStatus: 'approved',
      schoolName: 'مدرسه نمونه',
      gradeLevel: 'هفتم',
      className: 'الف',
    },
    education: {
      classes: [{ id: 'c1', name: 'ریاضی هفتم', gradeLevel: 'هفتم', field: 'ریاضی', studentCount: 25 }],
      openAssignments: [
        { id: 'a1', title: 'تمرین صفحه ۵', className: 'ریاضی هفتم', dueAt: '2026-12-25T10:00:00Z', maxPoints: 10, status: 'open' },
      ],
      upcomingExams: [
        { id: 'e1', title: 'آزمون ریاضی', className: 'ریاضی هفتم', scheduledAt: '2026-12-22T08:00:00Z', status: 'scheduled', questionCount: 10 },
      ],
      myGrades: [{ title: 'تمرین صفحه ۵', score: 8, maxScore: 10, sourceType: 'assignment', gradedAt: '2026-12-10T00:00:00Z' }],
      gradeAveragePercent: 80,
      resourcesCount: 3,
    },
    messaging: { conversations: [{ id: 'cv1', title: 'گروه ریاضی', type: 'group' }] },
    forwarded: [],
    ...overrides,
  };
}

function request(text: string, context = emptyContext(), _forwarded = context.forwarded): AIRequest {
  return { conversationId: AI_CONVERSATION_ID, userId: 'u1', text, history: [], context };
}

test('ai: conversation history persists per user and clears on reset', () => {
  const conv = {
    id: AI_CONVERSATION_ID,
    userId: 'user-ai-1',
    messages: [newAIMessage('user', 'سلام'), newAIMessage('assistant', 'سلام! چطور کمک کنم؟')],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  saveAIConversation(conv);
  const loaded = loadAIConversation('user-ai-1');
  assert.equal(loaded?.messages.length, 2);
  assert.equal(loaded?.messages[0]?.role, 'user');
  // A different user must not see this history.
  assert.equal(loadAIConversation('user-ai-2'), null);
  clearAIConversation('user-ai-1');
  assert.equal(loadAIConversation('user-ai-1'), null);
});

test('ai: mock adapter answers Persian intents from context only', async () => {
  const ai = new MockAIAdapter();

  const greet = await ai.chat(request('سلام'));
  assert.match(greet.text, /معلم هوشمند/);

  const hw = await ai.chat(request('تکالیف من را بگو'));
  assert.match(hw.text, /تمرین صفحه ۵/);
  assert.match(hw.text, /ریاضی هفتم/);

  const grades = await ai.chat(request('نمراتم را نشان بده'));
  assert.match(grades.text, /۸\/۱۰/);
  assert.match(grades.text, /۸۰/);

  const exams = await ai.chat(request('آزمون‌های پیش‌رو'));
  assert.match(exams.text, /آزمون ریاضی/);

  const fallback = await ai.chat(request('چرا آسمان آبی است؟'));
  assert.ok(fallback.text.length > 10, 'fallback still responds helpfully');
});

test('ai: forwarded messages become context and get summarized', async () => {
  const forwarded = [
    {
      messageId: 'm1',
      conversationId: 'cv1',
      conversationTitle: 'گروه ریاضی',
      senderName: 'علی رضایی',
      text: 'تمرین صفحه ۵ را تا فردا تحویل بدهید',
      createdAt: new Date().toISOString(),
    },
    {
      messageId: 'm2',
      conversationId: 'cv1',
      conversationTitle: 'گروه ریاضی',
      senderName: 'مریم احمدی',
      text: 'باشه، ممنون',
      createdAt: new Date().toISOString(),
    },
  ];
  const ctx = emptyContext({ forwarded });
  const ai = new MockAIAdapter();
  const res = await ai.chat(request('خلاصه کن', ctx));
  assert.match(res.text, /۲ پیام فورواردشده/);
  assert.match(res.text, /گروه ریاضی/);
  assert.match(res.text, /علی رضایی/);
});

test('ai: orchestrator builds permission-scoped context per role', async () => {
  const r = await loadRepos();

  // Student: sees own classes/grades only, no classPerformance, no other students' data.
  const studentSession = await registerVia(r, 'student', 'ai_student_1');
  const studentCtx = await buildAIContext(studentSession.user);
  assert.equal(studentCtx.user.role, 'student');
  assert.equal(studentCtx.education.classPerformance, undefined, 'students get no teacher aggregates');
  for (const g of studentCtx.education.myGrades) {
    assert.ok(g.maxScore > 0);
  }
  // Every grade entry is scoped to the student by the repository itself.
  const ownGrades = await r.education.getMyGrades();
  assert.ok(studentCtx.education.myGrades.length <= ownGrades.length);

  // Teacher: gets per-class performance aggregates for own classes.
  const teacherSession = await registerVia(r, 'teacher', 'ai_teacher_1');
  await r.auth.loginWithCredentials('admin', 'admin');
  const pending = await r.admin.listPendingRoleRequests(teacherSession.user.schoolId);
  const req = pending.find((p) => p.username === 'ai_teacher_1');
  await r.admin.resolveRoleRequest(req!.id, 'approved');
  const teacher = (await r.auth.loginWithCredentials('ai_teacher_1', 'Passw0rd!x')).user;

  const teacherCtx = await buildAIContext(teacher);
  assert.equal(teacherCtx.user.role, 'teacher');
  assert.ok(Array.isArray(teacherCtx.education.classPerformance), 'teacher gets class aggregates');
  assert.equal(teacherCtx.education.myGrades.length, 0, 'teacher sees no student gradebook');

  const ai = new MockAIAdapter();
  const perf = await ai.chat({
    conversationId: AI_CONVERSATION_ID,
    userId: teacher.id,
    text: 'عملکرد کلاس‌هایم را تحلیل کن',
    history: [],
    context: teacherCtx,
  });
  assert.ok(perf.text.length > 10);
});

test('ai: messaging context lists only authorized conversations', async () => {
  const r = await loadRepos();
  const session = await registerVia(r, 'student', 'ai_student_2');
  const ctx = await buildAIContext(session.user);
  // Student's conversation list comes from the messaging repository (member-scoped).
  const convIds = new Set(ctx.messaging.conversations.map((c) => c.id));
  const all = await r.messaging.listConversations(session.user.schoolId, session.user.id);
  assert.equal(convIds.size, all.length);
  // No focus conversation requested -> no message bodies included.
  assert.equal(ctx.messaging.focusConversation, undefined);
});
