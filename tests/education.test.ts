import './_helpers';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expectReject, loadRepos, registerVia } from './_helpers';

// Phase 4 education core — exercised against the real Mock repositories (same code path the UI uses).

async function teacherAccount(r: Awaited<ReturnType<typeof loadRepos>>, username: string) {
  const session = await registerVia(r, 'teacher', username);
  // Staff roles start pending; the principal approves them through the real flow.
  await r.auth.loginWithCredentials('admin', 'admin');
  const pending = await r.admin.listPendingRoleRequests(session.user.schoolId);
  const req = pending.find((p) => p.username === username);
  assert.ok(req, 'pending role request must exist');
  await r.admin.resolveRoleRequest(req!.id, 'approved');
  const relogin = await r.auth.loginWithCredentials(username, 'Passw0rd!x');
  assert.equal(relogin.user.roleStatus, 'approved');
  return relogin.user;
}

test('education: students are denied management actions at the repository layer', async () => {
  const r = await loadRepos();
  const student = await registerVia(r, 'student', 'edu_student_1');
  const sampleClass = (await r.education.listMyClasses()).find((c) => c.id === 'class-sample-7a');
  assert.ok(!sampleClass, 'student must not see classes they are not enrolled in');
  await expectReject(r.education.createClass({ name: 'x', gradeLevel: 'هفتم', field: 'ریاضی' }), /اجازه/, 'student cannot create class');
  await expectReject(r.education.createAssignment({ classId: 'class-sample-7a', title: 't', description: 'd', maxPoints: 10 }), /اجازه|یافت نشد/, 'student cannot create assignment');
  await expectReject(r.education.createExam({ classId: 'class-sample-7a', title: 't', durationMinutes: 30, questions: [{ kind: 'essay', text: 'q', points: 5 }] }), /اجازه|یافت نشد/, 'student cannot create exam');
  await expectReject(r.education.listSchoolClasses(), /اجازه/, 'student cannot list school classes');
  void student;
});

test('education: teacher creates class, enrols student, assignment -> submit -> grade -> gradebook', async () => {
  const r = await loadRepos();
  const teacher = await teacherAccount(r, 'edu_teacher_1');
  const studentSession = await registerVia(r, 'student', 'edu_student_2');
  const studentId = studentSession.user.id;
  await r.auth.loginWithCredentials('edu_teacher_1', 'Passw0rd!x');

  const cls = await r.education.createClass({ name: 'ریاضی هفتم ۲', gradeLevel: 'هفتم', field: 'ریاضی' });
  assert.ok(cls.teacherIds.includes(teacher.id), 'creator is a class teacher');

  await r.education.setClassMembers(cls.id, [studentId], [teacher.id]);
  const reloaded = await r.education.getClass(cls.id);
  assert.deepEqual(reloaded?.studentIds, [studentId]);

  // Student now sees the class.
  await r.auth.loginWithCredentials('edu_student_2', 'Passw0rd!x');
  const myClasses = await r.education.listMyClasses();
  assert.ok(myClasses.some((c) => c.id === cls.id), 'student sees enrolled class');

  // Teacher publishes an assignment; student gets an education notification.
  await r.auth.loginWithCredentials('edu_teacher_1', 'Passw0rd!x');
  const assignment = await r.education.createAssignment({
    classId: cls.id, title: 'تمرینfunctions', description: 'صفحه ۵', maxPoints: 10, dueAt: new Date(Date.now() + 86400000).toISOString(),
  });
  await r.auth.loginWithCredentials('edu_student_2', 'Passw0rd!x');
  const notifs = await r.messaging.listNotifications(studentId);
  assert.ok(notifs.some((n) => n.kind === 'education' && n.title.includes('تکلیف')), 'assignment notification sent');

  const sub = await r.education.submitAssignment(assignment.id, { text: 'پاسخ من', attachment: { name: 'jaw.pdf', sizeBytes: 100 } });
  assert.equal(sub.studentId, studentId);

  // Student cannot grade their own submission; teacher can.
  await expectReject(r.education.gradeSubmission(sub.id, { score: 10 }), /اجازه/, 'student cannot grade');
  await r.auth.loginWithCredentials('edu_teacher_1', 'Passw0rd!x');
  const graded = await r.education.gradeSubmission(sub.id, { score: 8, feedback: 'خوب' });
  assert.equal(graded.grade, 8);

  const gradebook = await r.education.listGradebook(cls.id);
  assert.equal(gradebook.length, 1);
  assert.equal(gradebook[0]!.score, 8);
  assert.equal(gradebook[0]!.studentId, studentId);

  // Student sees only their own grades.
  await r.auth.loginWithCredentials('edu_student_2', 'Passw0rd!x');
  const myGrades = await r.education.getMyGrades();
  assert.equal(myGrades.length, 1);
  assert.equal(myGrades[0]!.title, 'تمرینfunctions');
});

test('education: exam lifecycle — mcq auto-grade, essay teacher grade, access scoping', async () => {
  const r = await loadRepos();
  const teacher = await teacherAccount(r, 'edu_teacher_2');
  const studentSession = await registerVia(r, 'student', 'edu_student_3');
  const studentId = studentSession.user.id;
  await r.auth.loginWithCredentials('edu_teacher_2', 'Passw0rd!x');

  const cls = await r.education.createClass({ name: 'فیزیک هفتم', gradeLevel: 'هفتم', field: 'فیزیک' });
  await r.education.setClassMembers(cls.id, [studentId], [teacher.id]);

  await r.auth.loginWithCredentials('edu_teacher_2', 'Passw0rd!x');
  const exam = await r.education.createExam({
    classId: cls.id,
    title: 'آزمون فصل ۱',
    durationMinutes: 30,
    status: 'open',
    questions: [
      { kind: 'mcq', text: '۲+۲؟', options: ['3', '4', '5', '6'], correctOptionIndex: 1, points: 5 },
      { kind: 'essay', text: 'نیوتن را توضیح دهید', points: 10 },
    ],
  });

  // Student exam view must not leak correct answers.
  await r.auth.loginWithCredentials('edu_student_3', 'Passw0rd!x');
  const studentView = await r.education.getExam(exam.id);
  assert.ok(studentView);
  const mcq = studentView!.questions[0] as Record<string, unknown>;
  assert.equal(mcq.correctOptionIndex, undefined, 'correctOptionIndex stripped for students');

  const attempt = await r.education.startExamAttempt(exam.id);
  assert.equal(attempt.status, 'in_progress');
  const again = await r.education.startExamAttempt(exam.id);
  assert.equal(again.id, attempt.id, 're-start returns the same attempt');

  const submitted = await r.education.submitExamAttempt(attempt.id, [
    { questionId: exam.questions[0]!.id, optionIndex: 1 }, // correct -> 5
    { questionId: exam.questions[1]!.id, text: 'قانون دوم نیوتن...' },
  ]);
  assert.equal(submitted.mcqScore, 5, 'MCQ auto-graded');
  assert.equal(submitted.status, 'submitted', 'essay pending teacher grading');
  assert.equal(submitted.totalScore, undefined);

  // Teacher grades the essay.
  await r.auth.loginWithCredentials('edu_teacher_2', 'Passw0rd!x');
  const graded = await r.education.gradeExamAttempt(attempt.id, { [exam.questions[1]!.id]: 8 });
  assert.equal(graded.totalScore, 13);
  assert.equal(graded.status, 'graded');

  const gradebook = await r.education.listGradebook(cls.id);
  assert.equal(gradebook.length, 1);
  assert.equal(gradebook[0]!.score, 13);
  assert.equal(gradebook[0]!.sourceType, 'exam');

  // A teacher who does not teach this class cannot grade it.
  await teacherAccount(r, 'edu_teacher_4');
  await expectReject(r.education.gradeExamAttempt(attempt.id, {}), /اجازه/, 'non-class teacher cannot grade');
});

test('education: class conversation integrates with messaging; members sync', async () => {
  const r = await loadRepos();
  const teacher = await teacherAccount(r, 'edu_teacher_5');
  const studentSession = await registerVia(r, 'student', 'edu_student_4');
  const studentId = studentSession.user.id;
  await r.auth.loginWithCredentials('edu_teacher_5', 'Passw0rd!x');

  const cls = await r.education.createClass({ name: 'زیست هفتم', gradeLevel: 'هفتم', field: 'زیست' });
  await r.education.setClassMembers(cls.id, [studentId], [teacher.id]);

  await r.auth.loginWithCredentials('edu_teacher_5', 'Passw0rd!x');
  const withChat = await r.education.ensureClassConversation(cls.id);
  assert.ok(withChat.conversationId, 'class conversation created');

  await r.auth.loginWithCredentials('edu_student_4', 'Passw0rd!x');
  const convs = await r.messaging.listConversations(cls.schoolId, studentId);
  const classConv = convs.find((c) => c.id === withChat.conversationId);
  assert.ok(classConv, 'student sees the class conversation');
  assert.equal(classConv!.type, 'group');
  assert.equal(classConv!.groupCategory, 'class');

  // Idempotent: second call keeps the same conversation.
  await r.auth.loginWithCredentials('edu_teacher_5', 'Passw0rd!x');
  const again = await r.education.ensureClassConversation(cls.id);
  assert.equal(again.conversationId, withChat.conversationId);
});

test('education: resources scope + schedule permissions', async () => {
  const r = await loadRepos();
  const teacher = await teacherAccount(r, 'edu_teacher_6');
  const studentSession = await registerVia(r, 'student', 'edu_student_5');
  const studentId = studentSession.user.id;
  await r.auth.loginWithCredentials('edu_teacher_6', 'Passw0rd!x');

  const cls = await r.education.createClass({ name: 'شیمی هفتم', gradeLevel: 'هفتم', field: 'شیمی' });
  await r.education.setClassMembers(cls.id, [studentId], [teacher.id]);

  await r.auth.loginWithCredentials('edu_teacher_6', 'Passw0rd!x');
  const res = await r.education.createResource({
    classId: cls.id, title: 'جزوه آزمایشگاه', kind: 'pdf', fileName: 'lab.pdf', sizeBytes: 500, gradeLevel: 'هفتم', subject: 'شیمی',
  });
  assert.equal(res.classId, cls.id);

  // Teacher cannot publish an unscoped (school-wide) resource.
  await expectReject(
    r.education.createResource({ title: 'سراسری', kind: 'link', url: 'https://example.test' }),
    /اجازه/,
    'teacher cannot publish school-wide resource',
  );

  const slot = await r.education.upsertScheduleSlot({ classId: cls.id, dayOfWeek: 0, startTime: '09:00', endTime: '09:50', lessonName: 'شیمی' });
  assert.equal(slot.lessonName, 'شیمی');

  await r.auth.loginWithCredentials('edu_student_5', 'Passw0rd!x');
  const resources = await r.education.listResources();
  assert.ok(resources.some((x) => x.id === res.id), 'student sees class resource');
  const schedule = await r.education.listSchedule();
  assert.ok(schedule.some((s) => s.id === slot.id), 'student sees class schedule');
  await expectReject(r.education.upsertScheduleSlot({ classId: cls.id, dayOfWeek: 1, startTime: '10:00', endTime: '10:50', lessonName: 'x' }), /اجازه/, 'student cannot edit schedule');
});

test('education: exam validation rejects malformed questions', async () => {
  const r = await loadRepos();
  await teacherAccount(r, 'edu_teacher_7');
  await r.auth.loginWithCredentials('admin', 'admin');
  const cls = await r.education.createClass({ name: 'تاریخ هفتم', gradeLevel: 'هفتم', field: 'تاریخ' });
  await expectReject(
    r.education.createExam({
      classId: cls.id, title: 'بد', durationMinutes: 10,
      questions: [{ kind: 'mcq', text: 'q', options: ['a', 'b'], correctOptionIndex: 0, points: 5 }],
    }),
    /چهار گزینه/,
    'mcq must have exactly 4 options',
  );
  await expectReject(
    r.education.createExam({ classId: cls.id, title: 'بد۲', durationMinutes: 10, questions: [] }),
    /حداقل یک سؤال/,
    'exam needs at least one question',
  );
});
