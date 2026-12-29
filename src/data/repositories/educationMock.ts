import { MOCK_EDUCATION_SEED } from '@/data/mock/education.mock';
import {
  getCurrentActor,
  pushMockNotification,
  repositories,
} from '@/data/repositories/mockRepositories';
import { hasPermission } from '@/permissions/permissionChecker';
import { ROUTES } from '@/config/app.config';
import { normalizeSearch } from '@/utils/format';
import type { UUID } from '@/types/common.types';
import type { Conversation, ConversationMember } from '@/types/messaging.types';
import type { PermissionAction } from '@/types/permission.types';
import type { UserProfile } from '@/types/user.types';
import type {
  Assignment,
  AssignmentSubmission,
  Exam,
  ExamAnswer,
  ExamAttempt,
  ExamQuestion,
  GradeEntry,
  LearningResource,
  ScheduleSlot,
  SchoolClass,
  StudentExam,
} from '@/types/education.types';
import type {
  CreateAssignmentInput,
  CreateClassInput,
  CreateExamInput,
  CreateResourceInput,
  IEducationRepository,
  ScheduleSlotInput,
} from './interfaces';

const DB_KEY = 'education_db_v1';

interface EducationStore {
  classes: SchoolClass[];
  assignments: Assignment[];
  submissions: AssignmentSubmission[];
  exams: Exam[];
  attempts: ExamAttempt[];
  resources: LearningResource[];
  schedule: ScheduleSlot[];
  grades: GradeEntry[];
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function createUuid(): UUID {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `edu-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function isRecordArray(v: unknown): boolean {
  return Array.isArray(v);
}

function loadStore(): EducationStore {
  const fresh = clone(MOCK_EDUCATION_SEED) as EducationStore;
  try {
    const raw = window.localStorage.getItem(`shadhosh_v1_${DB_KEY}`);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<EducationStore>;
      const valid = Object.entries(saved).every(([k, v]) => {
        const seedVal = (fresh as unknown as Record<string, unknown>)[k];
        return Array.isArray(seedVal) && isRecordArray(v);
      });
      if (valid) {
        // Browsers that ran an earlier build still hold the old sample class and its content.
        const isSample = (row: { id?: string; classId?: string }) =>
          `${row.id} ${row.classId}`.includes('-sample-');
        const kept = Object.fromEntries(
          Object.entries(saved).map(([k, rows]) => [k, (rows as { id?: string }[]).filter((row) => !isSample(row))]),
        );
        return { ...fresh, ...(kept as unknown as EducationStore) };
      }
    }
  } catch {
    // Corrupt store -> fall back to seeds; nothing is deleted.
  }
  return fresh;
}

const store = loadStore();

function save(): void {
  try {
    window.localStorage.setItem(`shadhosh_v1_${DB_KEY}`, JSON.stringify(store));
  } catch {
    // Storage full/unavailable: keep the in-memory copy for this session.
  }
}

function me(): UserProfile {
  const actor = getCurrentActor();
  if (!actor) throw new Error('نشست فعالی وجود ندارد.');
  return actor;
}

function deny(): never {
  throw new Error('شما اجازه انجام این کار را ندارید.');
}

function isClassTeacher(cls: SchoolClass, userId: UUID): boolean {
  return cls.teacherIds.includes(userId);
}

function isClassStudent(cls: SchoolClass, userId: UUID): boolean {
  return cls.studentIds.includes(userId);
}

/** Oversight roles read every class of their school (prorhesi deputy included, per Phase 4 spec). */
function isOversight(user: UserProfile): boolean {
  return (
    user.roleStatus === 'approved' &&
    (user.role === 'principal' ||
      user.role === 'education_deputy' ||
      user.role === 'student_affairs_deputy')
  );
}

export class MockEducationRepository implements IEducationRepository {
  // ---- helpers -------------------------------------------------------------

  private myClasses(user: UserProfile): SchoolClass[] {
    return store.classes.filter(
      (c) => c.schoolId === user.schoolId && (isClassTeacher(c, user.id) || isClassStudent(c, user.id)),
    );
  }

  private allSchoolClasses(user: UserProfile): SchoolClass[] {
    return isOversight(user) ? store.classes.filter((c) => c.schoolId === user.schoolId) : this.myClasses(user);
  }

  private findClass(classId: UUID): SchoolClass {
    const cls = store.classes.find((c) => c.id === classId);
    if (!cls || cls.schoolId !== me().schoolId) throw new Error('کلاس یافت نشد.');
    return cls;
  }

  private can(user: UserProfile, action: PermissionAction, cls?: SchoolClass): boolean {
    return hasPermission(user, action, {
      classId: cls?.id,
      isClassTeacher: cls ? isClassTeacher(cls, user.id) : undefined,
    });
  }

  private requireClassAccess(cls: SchoolClass, action: PermissionAction): void {
    const user = me();
    const member = isClassTeacher(cls, user.id) || isClassStudent(cls, user.id) || isOversight(user);
    if (!member || !this.can(user, action, cls)) deny();
  }

  private visibleClasses(user: UserProfile, classId?: UUID): SchoolClass[] {
    const classes = this.allSchoolClasses(user).filter((c) => !classId || c.id === classId);
    if (classId && classes.length === 0) throw new Error('کلاس یافت نشد.');
    return classes;
  }

  private notifyClass(cls: SchoolClass, actorId: UUID, title: string, body: string, tab: string): void {
    const route = `${ROUTES.EDUCATION}?tab=${tab}`;
    for (const studentId of cls.studentIds) {
      if (studentId === actorId) continue;
      pushMockNotification(studentId, { kind: 'education', title, body, targetRoute: route });
    }
  }

  private upsertGrade(entry: Omit<GradeEntry, 'id' | 'gradedAt'>): void {
    const idx = store.grades.findIndex(
      (g) => g.studentId === entry.studentId && g.sourceType === entry.sourceType && g.sourceId === entry.sourceId,
    );
    const row: GradeEntry = { ...entry, id: idx >= 0 ? store.grades[idx]!.id : createUuid(), gradedAt: new Date().toISOString() };
    if (idx >= 0) store.grades[idx] = row;
    else store.grades.push(row);
  }

  // ---- classes -------------------------------------------------------------

  async listMyClasses(): Promise<SchoolClass[]> {
    return clone(this.myClasses(me()));
  }

  async listSchoolClasses(): Promise<SchoolClass[]> {
    const user = me();
    if (!isOversight(user)) deny();
    return clone(this.allSchoolClasses(user));
  }

  async getClass(classId: UUID): Promise<SchoolClass | null> {
    const user = me();
    const cls = store.classes.find((c) => c.id === classId && c.schoolId === user.schoolId);
    if (!cls) return null;
    const member = isClassTeacher(cls, user.id) || isClassStudent(cls, user.id) || isOversight(user);
    return member ? clone(cls) : null;
  }

  async createClass(input: CreateClassInput): Promise<SchoolClass> {
    const user = me();
    // Creating a class makes the actor one of its teachers.
    if (!hasPermission(user, 'manage_class', { isClassTeacher: true })) deny();
    if (!input.name.trim() || !input.gradeLevel.trim() || !input.field.trim()) {
      throw new Error('نام کلاس، پایه و رشته الزامی است.');
    }
    const teacherIds = [...new Set([user.id, ...(input.teacherIds ?? [])])];
    const cls: SchoolClass = {
      id: createUuid(),
      schoolId: user.schoolId,
      name: input.name.trim(),
      gradeLevel: input.gradeLevel.trim(),
      field: input.field.trim(),
      description: input.description?.trim() ?? '',
      teacherIds,
      studentIds: [...new Set(input.studentIds ?? [])],
      createdBy: user.id,
      createdAt: new Date().toISOString(),
    };
    store.classes.push(cls);
    save();
    return clone(cls);
  }

  async updateClass(
    classId: UUID,
    patch: Partial<Pick<SchoolClass, 'name' | 'gradeLevel' | 'field' | 'description'>>,
  ): Promise<SchoolClass> {
    const cls = this.findClass(classId);
    this.requireClassAccess(cls, 'manage_class');
    if (patch.name !== undefined) cls.name = patch.name.trim();
    if (patch.gradeLevel !== undefined) cls.gradeLevel = patch.gradeLevel.trim();
    if (patch.field !== undefined) cls.field = patch.field.trim();
    if (patch.description !== undefined) cls.description = patch.description.trim();
    save();
    return clone(cls);
  }

  async setClassMembers(classId: UUID, studentIds: UUID[], teacherIds?: UUID[]): Promise<SchoolClass> {
    const cls = this.findClass(classId);
    this.requireClassAccess(cls, 'manage_class');
    const user = me();
    // Membership must reference real accounts of the same school.
    const directory = await repositories.users.listSchoolDirectory(user.schoolId);
    const byId = new Map(directory.map((u) => [u.id, u]));
    const validStudents = [...new Set(studentIds)].filter((id) => byId.get(id)?.role === 'student');
    const validTeachers = teacherIds
      ? [...new Set(teacherIds)].filter((id) => {
          const role = byId.get(id)?.role;
          return role !== undefined && role !== 'student';
        })
      : cls.teacherIds;
    // The actor can never remove themselves as the last teacher.
    const nextTeachers = validTeachers.includes(user.id) ? validTeachers : [...validTeachers, user.id];
    cls.studentIds = validStudents;
    cls.teacherIds = nextTeachers;
    save();
    return clone(cls);
  }

  async ensureClassConversation(classId: UUID): Promise<SchoolClass> {
    const cls = this.findClass(classId);
    this.requireClassAccess(cls, 'manage_class');
    if (cls.conversationId) return clone(cls);

    const user = me();
    const directory = await repositories.users.listSchoolDirectory(user.schoolId);
    const byId = new Map(directory.map((u) => [u.id, u]));
    const memberIds = [...new Set([...cls.teacherIds, ...cls.studentIds])];
    const members: ConversationMember[] = memberIds
      .map((id) => byId.get(id))
      .filter((u): u is UserProfile => Boolean(u))
      .map((u) => ({
        userId: u.id,
        displayName: u.displayName,
        username: u.username,
        role: u.role,
        avatarColor: u.avatarColor,
        isAdmin: cls.teacherIds.includes(u.id),
        isMuted: false,
        joinedAt: new Date().toISOString(),
      }));
    // The acting teacher must be a member or the messaging layer would reject the create.
    if (!members.some((m) => m.userId === user.id)) deny();

    const draft: Conversation = {
      id: `conv-class-${cls.id}`,
      type: 'group',
      schoolId: cls.schoolId,
      title: `گفتگوی ${cls.name}`,
      description: `گفتگوی اختصاصی ${cls.name}`,
      avatarColor: '#0e7490',
      groupCategory: 'class',
      groupStatus: 'active',
      isMutedByMe: false,
      unreadCount: 0,
      lastMessagePreview: 'گروه ایجاد شد',
      lastMessageAt: new Date().toISOString(),
      assignedManagerIds: cls.teacherIds,
      members,
    };
    const created = await repositories.messaging.createConversation(draft);
    cls.conversationId = created.id;
    save();
    return clone(cls);
  }

  // ---- assignments -----------------------------------------------------------

  async listAssignments(classId?: UUID): Promise<Assignment[]> {
    const user = me();
    const classes = this.visibleClasses(user, classId);
    const ids = new Set(classes.map((c) => c.id));
    return clone(store.assignments.filter((a) => ids.has(a.classId))).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getAssignment(assignmentId: UUID): Promise<Assignment | null> {
    const user = me();
    const a = store.assignments.find((x) => x.id === assignmentId);
    if (!a || a.schoolId !== user.schoolId) return null;
    const cls = store.classes.find((c) => c.id === a.classId);
    if (!cls) return null;
    const member = isClassTeacher(cls, user.id) || isClassStudent(cls, user.id) || isOversight(user);
    return member ? clone(a) : null;
  }

  async createAssignment(input: CreateAssignmentInput): Promise<Assignment> {
    const user = me();
    const cls = this.findClass(input.classId);
    this.requireClassAccess(cls, 'create_assignment');
    if (!input.title.trim() || !input.description.trim()) throw new Error('عنوان و توضیحات تکلیف الزامی است.');
    if (!(input.maxPoints > 0)) throw new Error('نمره تکلیف باید بزرگ‌تر از صفر باشد.');
    const a: Assignment = {
      id: createUuid(),
      schoolId: user.schoolId,
      classId: cls.id,
      title: input.title.trim(),
      description: input.description.trim(),
      dueAt: input.dueAt,
      maxPoints: input.maxPoints,
      attachment: input.attachment ? clone(input.attachment) : undefined,
      status: 'open',
      createdBy: user.id,
      createdByName: user.displayName,
      createdAt: new Date().toISOString(),
    };
    store.assignments.push(a);
    this.notifyClass(cls, user.id, 'تکلیف جدید', `«${a.title}» در ${cls.name} منتشر شد.`, 'assignments');
    save();
    return clone(a);
  }

  async closeAssignment(assignmentId: UUID): Promise<Assignment> {
    const a = store.assignments.find((x) => x.id === assignmentId);
    if (!a) throw new Error('تکلیف یافت نشد.');
    const cls = this.findClass(a.classId);
    this.requireClassAccess(cls, 'grade_submission');
    a.status = 'closed';
    save();
    return clone(a);
  }

  async listSubmissions(assignmentId: UUID): Promise<AssignmentSubmission[]> {
    const user = me();
    const a = store.assignments.find((x) => x.id === assignmentId);
    if (!a || a.schoolId !== user.schoolId) throw new Error('تکلیف یافت نشد.');
    const cls = this.findClass(a.classId);
    this.requireClassAccess(cls, 'access_education');
    const rows = store.submissions.filter((s) => s.assignmentId === assignmentId);
    const visible =
      isClassTeacher(cls, user.id) || isOversight(user) ? rows : rows.filter((s) => s.studentId === user.id);
    return clone(visible).sort((x, y) => y.submittedAt.localeCompare(x.submittedAt));
  }

  async submitAssignment(
    assignmentId: UUID,
    input: { text: string; attachment?: { name: string; sizeBytes: number; mimeType?: string } },
  ): Promise<AssignmentSubmission> {
    const user = me();
    const a = store.assignments.find((x) => x.id === assignmentId);
    if (!a || a.status !== 'open') throw new Error('این تکلیف برای ارسال پاسخ بسته شده است.');
    const cls = this.findClass(a.classId);
    // Only enrolled students submit; teachers grade instead.
    if (!isClassStudent(cls, user.id)) deny();
    if (!input.text.trim() && !input.attachment) throw new Error('پاسخ خالی است.');

    const existing = store.submissions.find((s) => s.assignmentId === assignmentId && s.studentId === user.id);
    if (existing) {
      // Resubmission is allowed until the teacher grades it.
      if (existing.grade !== undefined) throw new Error('پاسخ شما قبلاً تصحیح شده و قابل ویرایش نیست.');
      existing.text = input.text.trim();
      existing.attachment = input.attachment ? clone(input.attachment) : undefined;
      existing.submittedAt = new Date().toISOString();
      delete existing.grade;
      delete existing.feedback;
      delete existing.gradedBy;
      delete existing.gradedAt;
      save();
      return clone(existing);
    }

    const sub: AssignmentSubmission = {
      id: createUuid(),
      assignmentId,
      studentId: user.id,
      studentName: user.displayName,
      text: input.text.trim(),
      attachment: input.attachment ? clone(input.attachment) : undefined,
      submittedAt: new Date().toISOString(),
    };
    store.submissions.push(sub);
    save();
    return clone(sub);
  }

  async gradeSubmission(submissionId: UUID, input: { score: number; feedback?: string }): Promise<AssignmentSubmission> {
    const user = me();
    const sub = store.submissions.find((s) => s.id === submissionId);
    if (!sub) throw new Error('پاسخ یافت نشد.');
    const a = store.assignments.find((x) => x.id === sub.assignmentId);
    if (!a) throw new Error('تکلیف یافت نشد.');
    const cls = this.findClass(a.classId);
    this.requireClassAccess(cls, 'grade_submission');
    if (!(input.score >= 0) || input.score > a.maxPoints) {
      throw new Error(`نمره باید بین ۰ تا ${a.maxPoints} باشد.`);
    }
    sub.grade = input.score;
    sub.feedback = input.feedback?.trim() || undefined;
    sub.gradedBy = user.id;
    sub.gradedAt = new Date().toISOString();
    this.upsertGrade({
      schoolId: a.schoolId,
      classId: a.classId,
      studentId: sub.studentId,
      studentName: sub.studentName,
      sourceType: 'assignment',
      sourceId: a.id,
      title: a.title,
      score: input.score,
      maxScore: a.maxPoints,
    });
    pushMockNotification(sub.studentId, {
      kind: 'education',
      title: 'تصحیح تکلیف',
      body: `تکلیف «${a.title}» تصحیح شد؛ نمره: ${input.score} از ${a.maxPoints}.`,
      targetRoute: `${ROUTES.EDUCATION}?tab=assignments`,
    });
    save();
    return clone(sub);
  }

  // ---- exams ------------------------------------------------------------------

  async listExams(classId?: UUID): Promise<Exam[]> {
    const user = me();
    const classes = this.visibleClasses(user, classId);
    const ids = new Set(classes.map((c) => c.id));
    return clone(store.exams.filter((e) => ids.has(e.classId))).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getExam(examId: UUID): Promise<Exam | StudentExam | null> {
    const user = me();
    const exam = store.exams.find((e) => e.id === examId);
    if (!exam || exam.schoolId !== user.schoolId) return null;
    const cls = store.classes.find((c) => c.id === exam.classId);
    if (!cls) return null;
    const teacherView = isClassTeacher(cls, user.id) || isOversight(user);
    const studentView = isClassStudent(cls, user.id);
    if (!teacherView && !studentView) return null;
    if (teacherView) return clone(exam);
    // Students never receive correct answers.
    const studentExam: StudentExam = {
      ...clone(exam),
      questions: exam.questions.map((q) => {
        const { correctOptionIndex: _omit, ...rest } = q;
        return rest;
      }),
    };
    return studentExam;
  }

  async createExam(input: CreateExamInput): Promise<Exam> {
    const user = me();
    const cls = this.findClass(input.classId);
    this.requireClassAccess(cls, 'create_exam');
    if (!input.title.trim()) throw new Error('عنوان آزمون الزامی است.');
    if (input.questions.length === 0) throw new Error('آزمون باید حداقل یک سؤال داشته باشد.');
    const questions: ExamQuestion[] = input.questions.map((q, i) => {
      if (!(q.points > 0)) throw new Error(`نمره سؤال ${i + 1} باید بزرگ‌تر از صفر باشد.`);
      if (q.kind === 'mcq') {
        if (!q.options || q.options.length !== 4 || q.options.some((o) => !o.trim())) {
          throw new Error(`سؤال تستی ${i + 1} باید چهار گزینه داشته باشد.`);
        }
        if (q.correctOptionIndex === undefined || q.correctOptionIndex < 0 || q.correctOptionIndex > 3) {
          throw new Error(`سؤال تستی ${i + 1}: گزینه صحیح مشخص نشده است.`);
        }
        return {
          id: createUuid(),
          kind: 'mcq' as const,
          text: q.text.trim(),
          options: q.options.map((o) => o.trim()),
          correctOptionIndex: q.correctOptionIndex,
          points: q.points,
        };
      }
      return { id: createUuid(), kind: 'essay' as const, text: q.text.trim(), points: q.points };
    });
    const exam: Exam = {
      id: createUuid(),
      schoolId: user.schoolId,
      classId: cls.id,
      title: input.title.trim(),
      description: input.description?.trim() ?? '',
      scheduledAt: input.scheduledAt,
      durationMinutes: input.durationMinutes > 0 ? input.durationMinutes : 60,
      status: input.status ?? 'scheduled',
      questions,
      createdBy: user.id,
      createdByName: user.displayName,
      createdAt: new Date().toISOString(),
    };
    store.exams.push(exam);
    this.notifyClass(cls, user.id, 'آزمون جدید', `آزمون «${exam.title}» در ${cls.name} program ریزی شد.`, 'exams');
    save();
    return clone(exam);
  }

  async setExamStatus(examId: UUID, status: Exam['status']): Promise<Exam> {
    const exam = store.exams.find((e) => e.id === examId);
    if (!exam) throw new Error('آزمون یافت نشد.');
    const cls = this.findClass(exam.classId);
    this.requireClassAccess(cls, 'create_exam');
    exam.status = status;
    save();
    return clone(exam);
  }

  async startExamAttempt(examId: UUID): Promise<ExamAttempt> {
    const user = me();
    const exam = store.exams.find((e) => e.id === examId);
    if (!exam) throw new Error('آزمون یافت نشد.');
    const cls = this.findClass(exam.classId);
    if (!isClassStudent(cls, user.id)) deny();
    if (exam.status === 'draft' || exam.status === 'closed') throw new Error('این آزمون در دسترس نیست.');

    const existing = store.attempts.find((a) => a.examId === examId && a.studentId === user.id);
    if (existing) return clone(existing);

    const attempt: ExamAttempt = {
      id: createUuid(),
      examId,
      studentId: user.id,
      studentName: user.displayName,
      answers: [],
      startedAt: new Date().toISOString(),
      maxScore: exam.questions.reduce((sum, q) => sum + q.points, 0),
      status: 'in_progress',
    };
    store.attempts.push(attempt);
    save();
    return clone(attempt);
  }

  async submitExamAttempt(attemptId: UUID, answers: ExamAnswer[]): Promise<ExamAttempt> {
    const user = me();
    const attempt = store.attempts.find((a) => a.id === attemptId);
    if (!attempt || attempt.studentId !== user.id) throw new Error('پاسخ‌آزمون یافت نشد.');
    if (attempt.status !== 'in_progress') throw new Error('این پاسخ‌آزمون قبلاً ثبت شده است.');
    const exam = store.exams.find((e) => e.id === attempt.examId);
    if (!exam) throw new Error('آزمون یافت نشد.');
    if (exam.status === 'draft' || exam.status === 'closed') throw new Error('زمان این آزمون به پایان رسیده یا هنوز باز نشده است.');

    // Keep only answers that reference real questions of this exam.
    const validIds = new Set(exam.questions.map((q) => q.id));
    attempt.answers = answers.filter((a) => validIds.has(a.questionId));
    attempt.submittedAt = new Date().toISOString();

    // Auto-grade MCQ questions; essays wait for the teacher.
    let mcqScore = 0;
    let hasEssay = false;
    for (const q of exam.questions) {
      if (q.kind === 'mcq') {
        const ans = attempt.answers.find((a) => a.questionId === q.id);
        if (ans?.optionIndex === q.correctOptionIndex) mcqScore += q.points;
      } else {
        hasEssay = true;
      }
    }
    attempt.mcqScore = mcqScore;
    if (!hasEssay) {
      attempt.essayScore = 0;
      attempt.totalScore = mcqScore;
      attempt.status = 'graded';
      attempt.gradedAt = new Date().toISOString();
    } else {
      attempt.status = 'submitted';
    }
    if (attempt.status === 'graded') {
      this.recordExamGrade(exam, attempt);
    }
    save();
    return clone(attempt);
  }

  async gradeExamAttempt(attemptId: UUID, essayScores: Record<UUID, number>): Promise<ExamAttempt> {
    const user = me();
    const attempt = store.attempts.find((a) => a.id === attemptId);
    if (!attempt) throw new Error('پاسخ‌آزمون یافت نشد.');
    const exam = store.exams.find((e) => e.id === attempt.examId);
    if (!exam) throw new Error('آزمون یافت نشد.');
    const cls = this.findClass(exam.classId);
    this.requireClassAccess(cls, 'grade_exam');
    if (attempt.status !== 'submitted') throw new Error('فقط پاسخ‌های تصحیح‌نشده قابل نمره‌دهی هستند.');

    let essayScore = 0;
    for (const q of exam.questions.filter((x) => x.kind === 'essay')) {
      const raw = essayScores[q.id];
      const score = typeof raw === 'number' && raw >= 0 ? Math.min(raw, q.points) : 0;
      essayScore += score;
    }
    attempt.essayScore = essayScore;
    attempt.totalScore = (attempt.mcqScore ?? 0) + essayScore;
    attempt.status = 'graded';
    attempt.gradedBy = user.id;
    attempt.gradedAt = new Date().toISOString();
    this.recordExamGrade(exam, attempt);
    pushMockNotification(attempt.studentId, {
      kind: 'education',
      title: 'نتیجه آزمون',
      body: `آزمون «${exam.title}» تصحیح شد؛ نمره: ${attempt.totalScore} از ${attempt.maxScore}.`,
      targetRoute: `${ROUTES.EDUCATION}?tab=exams`,
    });
    save();
    return clone(attempt);
  }

  private recordExamGrade(exam: Exam, attempt: ExamAttempt): void {
    this.upsertGrade({
      schoolId: exam.schoolId,
      classId: exam.classId,
      studentId: attempt.studentId,
      studentName: attempt.studentName,
      sourceType: 'exam',
      sourceId: exam.id,
      title: exam.title,
      score: attempt.totalScore ?? 0,
      maxScore: attempt.maxScore,
    });
  }

  async listExamAttempts(examId: UUID): Promise<ExamAttempt[]> {
    const user = me();
    const exam = store.exams.find((e) => e.id === examId);
    if (!exam || exam.schoolId !== user.schoolId) throw new Error('آزمون یافت نشد.');
    const cls = this.findClass(exam.classId);
    const rows = store.attempts.filter((a) => a.examId === examId);
    const visible =
      isClassTeacher(cls, user.id) || isOversight(user) ? rows : rows.filter((a) => a.studentId === user.id);
    return clone(visible).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }

  // ---- resources ---------------------------------------------------------------

  async listResources(query = '', classId?: UUID): Promise<LearningResource[]> {
    const user = me();
    const classes = this.visibleClasses(user, classId);
    const classIds = new Set(classes.map((c) => c.id));
    const q = normalizeSearch(query);
    return clone(
      store.resources.filter((r) => {
        if (r.schoolId !== user.schoolId) return false;
        // Class-scoped resources require membership in that class; unscoped are school-wide.
        if (r.classId && !classIds.has(r.classId)) return false;
        if (!q) return true;
        return (
          normalizeSearch(r.title).includes(q) ||
          normalizeSearch(r.description).includes(q) ||
          normalizeSearch(r.subject ?? '').includes(q) ||
          normalizeSearch(r.gradeLevel ?? '').includes(q)
        );
      }),
    ).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async createResource(input: CreateResourceInput): Promise<LearningResource> {
    const user = me();
    if (!input.title.trim()) throw new Error('عنوان منبع الزامی است.');
    if (input.kind === 'link' && !/^https?:\/\//i.test(input.url ?? '')) {
      throw new Error('لینک منبع باید با http(s) شروع شود.');
    }
    if (input.kind !== 'link' && !input.fileName) throw new Error('برای این نوع منبع فایل پیوست لازم است.');
    if (input.classId) {
      const cls = this.findClass(input.classId);
      this.requireClassAccess(cls, 'manage_resources');
    } else if (!this.can(user, 'manage_resources', undefined)) {
      // Unscoped (school-wide) resources are limited to oversight roles; a
      // teacher must scope the resource to a class they teach.
      deny();
    }
    const r: LearningResource = {
      id: createUuid(),
      schoolId: user.schoolId,
      classId: input.classId,
      title: input.title.trim(),
      description: input.description?.trim() ?? '',
      kind: input.kind,
      url: input.url,
      fileName: input.fileName,
      sizeBytes: input.sizeBytes,
      mimeType: input.mimeType,
      gradeLevel: input.gradeLevel,
      subject: input.subject,
      createdBy: user.id,
      createdByName: user.displayName,
      createdAt: new Date().toISOString(),
    };
    store.resources.push(r);
    if (input.classId) {
      const cls = this.findClass(input.classId);
      this.notifyClass(cls, user.id, 'منبع آموزشی جدید', `«${r.title}» در ${cls.name} منتشر شد.`, 'resources');
    }
    save();
    return clone(r);
  }

  async deleteResource(resourceId: UUID): Promise<void> {
    const user = me();
    const idx = store.resources.findIndex((r) => r.id === resourceId && r.schoolId === user.schoolId);
    if (idx < 0) throw new Error('منبع یافت نشد.');
    const r = store.resources[idx]!;
    const cls = r.classId ? store.classes.find((c) => c.id === r.classId) : undefined;
    const allowed =
      r.createdBy === user.id ||
      (cls ? this.can(user, 'manage_resources', cls) : isOversight(user));
    if (!allowed) deny();
    store.resources.splice(idx, 1);
    save();
  }

  // ---- schedule -----------------------------------------------------------------

  async listSchedule(classId?: UUID): Promise<ScheduleSlot[]> {
    const user = me();
    const classes = this.visibleClasses(user, classId);
    const ids = new Set(classes.map((c) => c.id));
    return clone(store.schedule.filter((s) => ids.has(s.classId))).sort(
      (a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime),
    );
  }

  async upsertScheduleSlot(input: ScheduleSlotInput & { id?: UUID }): Promise<ScheduleSlot> {
    const user = me();
    const cls = this.findClass(input.classId);
    this.requireClassAccess(cls, 'manage_schedule');
    if (!/^\d{2}:\d{2}$/.test(input.startTime) || !/^\d{2}:\d{2}$/.test(input.endTime) || input.startTime >= input.endTime) {
      throw new Error('بازه زمانی نامعتبر است.');
    }
    if (!input.lessonName.trim()) throw new Error('نام درس الزامی است.');
    if (input.id) {
      const idx = store.schedule.findIndex((s) => s.id === input.id && s.classId === cls.id);
      if (idx < 0) throw new Error('بازه یافت نشد.');
      store.schedule[idx] = { ...store.schedule[idx]!, ...input, lessonName: input.lessonName.trim() };
      save();
      return clone(store.schedule[idx]!);
    }
    const slot: ScheduleSlot = {
      id: createUuid(),
      schoolId: user.schoolId,
      classId: cls.id,
      dayOfWeek: input.dayOfWeek,
      startTime: input.startTime,
      endTime: input.endTime,
      lessonName: input.lessonName.trim(),
    };
    store.schedule.push(slot);
    save();
    return clone(slot);
  }

  async deleteScheduleSlot(slotId: UUID): Promise<void> {
    const idx = store.schedule.findIndex((s) => s.id === slotId);
    if (idx < 0) throw new Error('بازه یافت نشد.');
    const slot = store.schedule[idx]!;
    const cls = this.findClass(slot.classId);
    this.requireClassAccess(cls, 'manage_schedule');
    store.schedule.splice(idx, 1);
    save();
  }

  // ---- gradebook -------------------------------------------------------------------

  async listGradebook(classId: UUID): Promise<GradeEntry[]> {
    const user = me();
    const cls = this.findClass(classId);
    // Teachers may only open the gradebook of classes they teach; oversight sees all.
    if (!isClassTeacher(cls, user.id) && !isOversight(user)) deny();
    if (!this.can(user, 'view_gradebook', cls)) deny();
    return clone(store.grades.filter((g) => g.classId === classId)).sort(
      (a, b) => a.studentName.localeCompare(b.studentName) || b.gradedAt.localeCompare(a.gradedAt),
    );
  }

  async getMyGrades(): Promise<GradeEntry[]> {
    const user = me();
    return clone(store.grades.filter((g) => g.studentId === user.id && g.schoolId === user.schoolId)).sort(
      (a, b) => b.gradedAt.localeCompare(a.gradedAt),
    );
  }
}

