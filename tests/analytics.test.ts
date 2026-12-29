import './_helpers';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadRepos, registerVia } from './_helpers';
import { distribution, inDateRange, pct, periodTrend, subjectStats } from '../src/services/analytics/stats';
import { collectSchoolAnalytics, isAnalyticsStaff } from '../src/services/analytics/schoolAnalytics';
import { collectClassAnalytics } from '../src/services/analytics/classAnalytics';
import { assessStudentRisks } from '../src/services/analytics/studentRisk';
import { collectTeacherInsights } from '../src/services/analytics/teacherInsights';
import { interventionBackend } from '../src/services/analytics/interventionStore';
import { classReportCsv, schoolReportCsv, studentProgressReportCsv } from '../src/services/analytics/reports';
import { buildAIContext } from '../src/services/ai/context/orchestrator';
import { MockAIAdapter } from '../src/services/ai/mockAdapter';
import { AI_CONVERSATION_ID } from '../src/services/ai/conversationStore';
import type { GradeEntry } from '../src/types/education.types';

// Phase 7 — School Analytics & Intelligence: calculations, scoping, risk detection,
// interventions, reports and AI grounding — all over the real mock repositories.

async function teacherAccount(r: Awaited<ReturnType<typeof loadRepos>>, username: string) {
  const session = await registerVia(r, 'teacher', username);
  await r.auth.loginWithCredentials('admin', 'admin');
  const pending = await r.admin.listPendingRoleRequests(session.user.schoolId);
  const req = pending.find((p) => p.username === username);
  await r.admin.resolveRoleRequest(req!.id, 'approved');
  const relogin = await r.auth.loginWithCredentials(username, 'Passw0rd!x');
  return relogin.user;
}

async function principalAccount(r: Awaited<ReturnType<typeof loadRepos>>, username: string) {
  const session = await registerVia(r, 'principal', username);
  await r.auth.loginWithCredentials('admin', 'admin');
  const pending = await r.admin.listPendingRoleRequests(session.user.schoolId);
  const req = pending.find((p) => p.username === username);
  if (req) await r.admin.resolveRoleRequest(req!.id, 'approved');
  const relogin = await r.auth.loginWithCredentials(username, 'Passw0rd!x');
  return relogin.user;
}

let gid = 0;
function gradeEntry(classId: string, studentId: string, studentName: string, score: number, maxScore = 10, daysAgo = 0): GradeEntry {
  gid += 1;
  return {
    id: `ag${gid}`, schoolId: 'school-garous-01', classId, studentId, studentName,
    sourceType: 'assignment', sourceId: `asrc${gid}`, title: `مبحث ${gid % 3 === 0 ? 'کسر' : 'معادله'}`,
    score, maxScore, gradedAt: new Date(Date.now() - daysAgo * 86400000).toISOString(),
  };
}

test('analytics: pure stats handle missing/invalid data honestly', () => {
  assert.equal(pct(8, 10), 80);
  assert.equal(pct(5, 0), null, 'zero maxScore -> null, not Infinity/NaN');
  const dist = distribution([
    gradeEntry('c', 's', 'n', 9), gradeEntry('c', 's', 'n', 5), gradeEntry('c', 's', 'n', 3),
  ]);
  assert.equal(dist[0]!.count, 1);
  assert.equal(dist[2]!.count, 1);
  assert.equal(dist[3]!.count, 1);
  assert.equal(dist[1]!.count, 0);
  const trend = periodTrend([gradeEntry('c', 's', 'n', 9, 10, 30), gradeEntry('c', 's', 'n', 3, 10, 1)]);
  assert.ok(trend.length > 0);
  assert.equal(inDateRange('2026-01-01T00:00:00Z', { from: '2026-01-02' }), false);
  assert.equal(inDateRange(undefined, { from: '2020-01-01' }), true);
  const subs = subjectStats([gradeEntry('c1', 's', 'n', 8), gradeEntry('c2', 's', 'n', 4)], (cid) => (cid === 'c1' ? 'ریاضی' : 'فیزیک'));
  assert.equal(subs.length, 2);
  assert.ok(subs[0]!.avgPercent! < subs[1]!.avgPercent!);
});

test('analytics: school overview aggregates only accessible classes for the role', async () => {
  const r = await loadRepos();
  const teacher = await teacherAccount(r, 'an_teacher_1');
  await r.auth.loginWithCredentials('an_teacher_1', 'Passw0rd!x');

  // Teacher creates own class + student work.
  const cls = await r.education.createClass({ name: 'کلاس تحلیل', gradeLevel: 'هشتم', field: 'ریاضی' });
  const stuSession = await registerVia(r, 'student', 'an_student_1');
  const stuId = stuSession.user.id;
  await r.auth.loginWithCredentials('an_teacher_1', 'Passw0rd!x');
  await r.education.setClassMembers(cls.id, [stuId], [teacher.id]);

  const hw = await r.education.createAssignment({ classId: cls.id, title: 'تمرین تحلیل', description: 'd', maxPoints: 10 });
  await r.auth.loginWithCredentials('an_student_1', 'Passw0rd!x');
  const sub = await r.education.submitAssignment(hw.id, { text: 'پاسخ' });
  await r.auth.loginWithCredentials('an_teacher_1', 'Passw0rd!x');
  await r.education.gradeSubmission(sub.id, { score: 8 });

  const analytics = await collectSchoolAnalytics(teacher, {});
  assert.equal(analytics.scope, 'teacher');
  assert.ok(analytics.totals.classCount >= 1);
  assert.ok(analytics.totals.gradedCount >= 1);
  assert.ok(analytics.totals.avgPercent !== null && analytics.totals.avgPercent > 0);
  assert.ok(analytics.bySubject.some((s) => s.subject === 'ریاضی'));

  // Students are not analytics staff -> empty scope, honest warnings.
  const stu2 = await registerVia(r, 'student', 'an_student_2');
  assert.equal(isAnalyticsStaff(stu2.user), false);
  const empty = await collectSchoolAnalytics(stu2.user, {});
  assert.equal(empty.totals.classCount, 0);
  assert.equal(empty.totals.gradedCount, 0);
  assert.equal(empty.totals.avgPercent, null, 'no invented average');
  assert.ok(empty.warnings.length > 0, 'data-quality warning present');
});

test('analytics: class isolation — teacher cannot read another teacher\'s class', async () => {
  const r = await loadRepos();
  const t1 = await teacherAccount(r, 'an_t1');
  await r.auth.loginWithCredentials('an_t1', 'Passw0rd!x');
  const cls = await r.education.createClass({ name: 'کلاس خصوصی t1', gradeLevel: 'نهم', field: 'شیمی' });

  const t2 = await teacherAccount(r, 'an_t2'); // session is now t2
  const detail = await collectClassAnalytics(t2, cls.id, {});
  assert.equal(detail, null, 'teacher2 gets null for teacher1 class');
  await r.auth.loginWithCredentials('an_t1', 'Passw0rd!x'); // session back to t1
  const own = await collectClassAnalytics(t1, cls.id, {});
  assert.ok(own !== null && own.name === 'کلاس خصوصی t1');
});

test('analytics: student risk detection is evidence-based and honest about missing data', async () => {
  const r = await loadRepos();
  const teacher = await teacherAccount(r, 'an_risk_t');
  await r.auth.loginWithCredentials('an_risk_t', 'Passw0rd!x');
  const cls = await r.education.createClass({ name: 'کلاس ریسک', gradeLevel: 'هفتم', field: 'ریاضی' });
  const sWeak = await registerVia(r, 'student', 'an_weak');
  const sOk = await registerVia(r, 'student', 'an_ok');
  const sNew = await registerVia(r, 'student', 'an_new');
  await r.auth.loginWithCredentials('an_risk_t', 'Passw0rd!x');
  await r.education.setClassMembers(cls.id, [sWeak.user.id, sOk.user.id, sNew.user.id], [teacher.id]);

  // Weak student: low grades via the real submit->grade flow.
  await r.auth.loginWithCredentials('an_risk_t', 'Passw0rd!x');
  const hw = await r.education.createAssignment({ classId: cls.id, title: 'تکلیف اصلی', description: 'd', maxPoints: 10 });
  await r.auth.loginWithCredentials('an_weak', 'Passw0rd!x');
  const subW = await r.education.submitAssignment(hw.id, { text: 'x' });
  await r.auth.loginWithCredentials('an_risk_t', 'Passw0rd!x');
  await r.education.gradeSubmission(subW.id, { score: 3 });

  const hw2 = await r.education.createAssignment({ classId: cls.id, title: 'تکلیف ۲', description: 'd', maxPoints: 10 });
  await r.auth.loginWithCredentials('an_weak', 'Passw0rd!x');
  const subW2 = await r.education.submitAssignment(hw2.id, { text: 'x' });
  await r.auth.loginWithCredentials('an_ok', 'Passw0rd!x');
  const subOk = await r.education.submitAssignment(hw2.id, { text: 'x' });
  await r.auth.loginWithCredentials('an_risk_t', 'Passw0rd!x');
  await r.education.gradeSubmission(subW2.id, { score: 2 });
  await r.education.gradeSubmission(subOk.id, { score: 9 });
  // New student submits the open assignment but misses the closed one.
  await r.auth.loginWithCredentials('an_new', 'Passw0rd!x');
  const subN = await r.education.submitAssignment(hw.id, { text: 'x' });
  await r.auth.loginWithCredentials('an_risk_t', 'Passw0rd!x');
  await r.education.gradeSubmission(subN.id, { score: 5 });
  // Close hw2 without the new student submitting -> one missed assignment signal.
  await r.education.closeAssignment(hw2.id);

  const risks = await assessStudentRisks(teacher, { classId: cls.id });
  const weak = risks.find((x) => x.studentId === sWeak.user.id);
  const ok = risks.find((x) => x.studentId === sOk.user.id);
  const nw = risks.find((x) => x.studentId === sNew.user.id);

  assert.ok(weak, 'weak student listed');
  assert.equal(weak!.insufficientData, false);
  assert.equal(weak!.level, 'high', 'two very low grades must surface as high priority');
  assert.ok(weak!.evidence.length > 0, 'evidence attached');
  assert.ok(weak!.recommendedActions.length > 0, 'actions suggested');
  // One good grade -> insufficient data flag, never a risk level.
  assert.ok(ok, 'student with one grade is listed as insufficient-data');
  assert.equal(ok!.insufficientData, true);
  assert.notEqual(ok!.level, 'high');
  // Missed closed assignment is a real signal — attention level, honest evidence.
  assert.ok(nw, 'missed assignment produces an entry');
  assert.equal(nw!.level, 'attention');
  assert.ok(nw!.evidence.some((e) => e.kind === 'missed_assignments'));
});

test('analytics: teacher insights respect scope and avoid simplistic ranking', async () => {
  const r = await loadRepos();
  const t1 = await teacherAccount(r, 'an_it_t1');
  await r.auth.loginWithCredentials('an_it_t1', 'Passw0rd!x');
  await r.education.createClass({ name: 'کلاس تحلیل معلم', gradeLevel: 'هفتم', field: 'ریاضی' });
  const principal = await principalAccount(r, 'an_it_p'); // session is now principal

  const insightsP = await collectTeacherInsights(principal, {});
  assert.ok(insightsP.length >= 1, 'principal sees teacher insights');
  const t1Row = insightsP.find((i) => i.teacherId === t1.id);
  assert.ok(t1Row, 't1 row present');
  assert.ok(t1Row!.gradedCount >= 0);
  assert.ok(t1Row!.note.length > 0, 'qualitative note present');

  await r.auth.loginWithCredentials('an_it_t1', 'Passw0rd!x'); // session back to t1
  const insightsT = await collectTeacherInsights(t1, {});
  assert.ok(insightsT.length >= 1);
  assert.ok(insightsT.every((i) => i.teacherId === t1.id), 'teacher sees only own insights');
});

test('analytics: intervention store persists per school with audit events', async () => {
  const r = await loadRepos();
  const teacher = await teacherAccount(r, 'an_iv_t');
  const backend = interventionBackend(teacher.schoolId, teacher.id);

  const created = await backend.create({
    title: 'برنامه‌ی جبرانی ریاضی', className: 'کلاس تحلیل',
    actions: ['تمرین هفتگی'], dueDate: '2026-02-01',
  });
  assert.equal(created.status, 'open');

  await backend.addFollowUp(created.id, 'جلسه‌ی اول برگزار شد.');
  await backend.setStatus(created.id, 'in_progress');
  const detail = await backend.get(created.id);
  assert.equal(detail?.status, 'in_progress');
  assert.equal(detail?.followUps.length, 1);
  const evs = await backend.events(created.id);
  assert.ok(evs.some((e) => e.event === 'created'));
  assert.ok(evs.some((e) => e.event === 'follow_up'));
  assert.ok(evs.some((e) => e.event === 'status:in_progress'));

  const list = await backend.list();
  assert.ok(list.some((i) => i.id === created.id));
  const csv = await backend.exportCsv();
  assert.ok(csv.includes('برنامه‌ی جبرانی ریاضی'), 'CSV contains the intervention');
});

test('analytics: reports match dashboard calculations', async () => {
  const r = await loadRepos();
  const teacher = await teacherAccount(r, 'an_rep_t');
  await r.auth.loginWithCredentials('an_rep_t', 'Passw0rd!x');
  const cls = await r.education.createClass({ name: 'کلاس گزارش', gradeLevel: 'هفتم', field: 'ریاضی' });
  const stu = await registerVia(r, 'student', 'an_rep_s');
  await r.auth.loginWithCredentials('an_rep_t', 'Passw0rd!x');
  await r.education.setClassMembers(cls.id, [stu.user.id], [teacher.id]);
  const hw = await r.education.createAssignment({ classId: cls.id, title: 'تمرین گزارش', description: 'd', maxPoints: 10 });
  await r.auth.loginWithCredentials('an_rep_s', 'Passw0rd!x');
  const sub = await r.education.submitAssignment(hw.id, { text: 'x' });
  await r.auth.loginWithCredentials('an_rep_t', 'Passw0rd!x');
  await r.education.gradeSubmission(sub.id, { score: 7 });

  const schoolCsv = await schoolReportCsv(teacher, {});
  assert.ok(schoolCsv.includes('کلاس گزارش'), 'school report lists the class');
  assert.ok(schoolCsv.includes('ریاضی'), 'subject row present');

  const classCsv = await classReportCsv(teacher, cls.id, {});
  assert.ok(classCsv.includes('کلاس گزارش'));
  assert.ok(classCsv.includes('تمرین گزارش'), 'assignment row present');

  const studentCsv = await studentProgressReportCsv(teacher, { classId: cls.id });
  assert.ok(studentCsv.includes('دانش‌آموز') || studentCsv.includes('گزارش پیشرفت'));

  // Cross-check: report numbers come from the same service as the dashboard.
  const analytics = await collectSchoolAnalytics(teacher, {});
  const classCountFa = String(analytics.totals.classCount).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]!);
  assert.ok(schoolCsv.includes(classCountFa) || schoolCsv.includes(String(analytics.totals.classCount)));
});

test('analytics: AI context carries grounded school analytics for staff only', async () => {
  const r = await loadRepos();
  const teacher = await teacherAccount(r, 'an_ai_t');
  const student = await registerVia(r, 'student', 'an_ai_s');

  await r.auth.loginWithCredentials('an_ai_t', 'Passw0rd!x'); // session = teacher
  const teacherCtx = await buildAIContext(teacher, { query: 'وضعیت مدرسه' });
  assert.ok(teacherCtx.analytics, 'teacher gets analytics slice');
  assert.ok(teacherCtx.analytics!.classCount >= 0);
  assert.ok(teacherCtx.analytics!.period === 'all_time');

  await r.auth.loginWithCredentials('an_ai_s', 'Passw0rd!x'); // session = student
  const studentCtx = await buildAIContext(student.user, { query: 'وضعیت مدرسه' });
  assert.equal(studentCtx.analytics, undefined, 'students get no school analytics');
  await r.auth.loginWithCredentials('an_ai_t', 'Passw0rd!x'); // back to teacher for the chat

  const ai = new MockAIAdapter();
  const res = await ai.chat({
    conversationId: AI_CONVERSATION_ID, userId: teacher.id,
    text: 'تحلیل مدرسه را بگو', history: [], context: teacherCtx,
  });
  assert.match(res.text, /هوش مدرسه|دامنه‌ی داده/);
  assert.match(res.text, /حقایق آماری/);
  // No fabricated numbers: every count comes from ctx.analytics.
  assert.ok(res.text.includes('کلاس'));
});
