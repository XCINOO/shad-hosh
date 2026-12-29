import type { PaginatedResult, UUID } from '@/types/common.types';
import type {
  Conversation,
  Message,
  NotificationItem,
} from '@/types/messaging.types';
import type {
  AuditLogEntry,
  ModerationReport,
  SchoolSettings,
} from '@/types/permission.types';
import type { School } from '@/types/school.types';
import type {
  Assignment,
  AssignmentSubmission,
  Exam,
  ExamAttempt,
  ExamAnswer,
  ExamStatus,
  GradeEntry,
  LearningResource,
  ResourceKind,
  ScheduleSlot,
  SchoolClass,
  StudentExam,
  WeekDay,
} from '@/types/education.types';
import type {
  AccountContactInfo,
  AuthSession,
  OtpPurpose,
  OtpSendResult,
  PendingRoleRequest,
  RegistrationPayload,
  UserProfile,
} from '@/types/user.types';

export interface ISchoolRepository {
  listSchools(query?: string): Promise<School[]>;
  getSchoolById(schoolId: UUID): Promise<School | null>;
}

export interface IAuthRepository {
  loginWithCredentials(username: string, password: string): Promise<AuthSession>;
  registerAccount(payload: RegistrationPayload): Promise<AuthSession>;
  /** Always answers neutrally so the response never reveals whether an email is registered. */
  requestPasswordRecovery(email: string): Promise<{ accepted: boolean; messageFa: string; demoCodeHint?: string }>;
  resetPassword(email: string, otpCode: string, newPassword: string): Promise<void>;
  changePassword(currentPassword: string, newPassword: string): Promise<void>;
  sendEmailOtp(email: string, purpose?: OtpPurpose): Promise<OtpSendResult>;
  checkRegistrationAvailability(input: { username: string; email: string }): Promise<{ usernameTaken: boolean; emailTaken: boolean }>;
  getMyContactInfo(): Promise<AccountContactInfo | null>;
  getActiveSession(): AuthSession | null;
  logout(): void;
}

export interface IUserRepository {
  listSchoolUsers(schoolId: UUID): Promise<UserProfile[]>;
  /** Public school directory for messaging/contacts (all members, public fields only). */
  listSchoolDirectory(schoolId: UUID): Promise<UserProfile[]>;
  getUserById(userId: UUID): Promise<UserProfile | null>;
  updateProfile(userId: UUID, patch: Partial<UserProfile>): Promise<UserProfile>;
}

export interface IMessagingRepository {
  listConversations(schoolId: UUID, userId: UUID): Promise<Conversation[]>;
  getMessagesPage(
    conversationId: UUID,
    limit: number,
    beforeMessageId?: UUID,
  ): Promise<PaginatedResult<Message>>;
  createConversation(conversation: Conversation): Promise<Conversation>;
  votePoll(conversationId: UUID, messageId: UUID, optionId: UUID): Promise<Message>;
  markRead(conversationId: UUID): Promise<void>;
  markNotificationRead(notificationId: UUID): Promise<void>;
  listManageable(): Promise<Conversation[]>;
  joinAsManager(conversationId: UUID): Promise<void>;
  saveMessage(message: Message): Promise<Message>;
  updateMessage(conversationId: UUID, messageId: UUID, text: string): Promise<Message>;
  deleteMessage(conversationId: UUID, messageId: UUID): Promise<void>;
  updateConversation(conversationId: UUID, patch: Partial<Conversation>): Promise<Conversation>;
  listNotifications(userId: UUID): Promise<NotificationItem[]>;
  markAllNotificationsRead(): Promise<void>;
  /** Searches message bodies, only inside conversations the caller is a member of. */
  searchMessages(query: string, limit?: number): Promise<MessageSearchHit[]>;
}

export interface MessageSearchHit {
  conversationId: UUID;
  message: Message;
}

export interface IAdminRepository {
  listPendingRoleRequests(schoolId: UUID): Promise<PendingRoleRequest[]>;
  resolveRoleRequest(requestId: UUID, decision: 'approved' | 'rejected'): Promise<void>;
  listModerationReports(schoolId: UUID): Promise<ModerationReport[]>;
  resolveModerationReport(reportId: UUID, status: 'resolved' | 'dismissed'): Promise<void>;
  listAuditLogs(schoolId: UUID): Promise<AuditLogEntry[]>;
  getSchoolSettings(schoolId: UUID): Promise<SchoolSettings>;
  updateSchoolSettings(settings: SchoolSettings): Promise<SchoolSettings>;
}

// ---- Phase 4: educational core ---------------------------------------------
// Every method is scoped by the server/session: callers never pass a user id.
// The repository enforces role + class-membership rules; the UI only hides
// what the actor could not do anyway.

export interface CreateClassInput {
  name: string;
  gradeLevel: string;
  field: string;
  description?: string;
  teacherIds?: UUID[];
  studentIds?: UUID[];
}

export interface CreateAssignmentInput {
  classId: UUID;
  title: string;
  description: string;
  dueAt?: string;
  maxPoints: number;
  attachment?: { name: string; sizeBytes: number; mimeType?: string };
}

export interface CreateExamInput {
  classId: UUID;
  title: string;
  description?: string;
  scheduledAt?: string;
  durationMinutes: number;
  status?: ExamStatus;
  questions: {
    kind: 'mcq' | 'essay';
    text: string;
    options?: string[];
    correctOptionIndex?: number;
    points: number;
  }[];
}

export interface CreateResourceInput {
  classId?: UUID;
  title: string;
  description?: string;
  kind: ResourceKind;
  url?: string;
  fileName?: string;
  sizeBytes?: number;
  mimeType?: string;
  gradeLevel?: string;
  subject?: string;
}

export interface ScheduleSlotInput {
  classId: UUID;
  dayOfWeek: WeekDay;
  startTime: string;
  endTime: string;
  lessonName: string;
}

export interface IEducationRepository {
  // Classes — listMyClasses returns classes the actor teaches or studies in;
  // listSchoolClasses is the oversight view (principal / education deputy).
  listMyClasses(): Promise<SchoolClass[]>;
  listSchoolClasses(): Promise<SchoolClass[]>;
  getClass(classId: UUID): Promise<SchoolClass | null>;
  createClass(input: CreateClassInput): Promise<SchoolClass>;
  updateClass(classId: UUID, patch: Partial<Pick<SchoolClass, 'name' | 'gradeLevel' | 'field' | 'description'>>): Promise<SchoolClass>;
  setClassMembers(classId: UUID, studentIds: UUID[], teacherIds?: UUID[]): Promise<SchoolClass>;
  /** Creates (once) the dedicated group conversation of a class and links it. */
  ensureClassConversation(classId: UUID): Promise<SchoolClass>;

  // Assignments
  listAssignments(classId?: UUID): Promise<Assignment[]>;
  getAssignment(assignmentId: UUID): Promise<Assignment | null>;
  createAssignment(input: CreateAssignmentInput): Promise<Assignment>;
  closeAssignment(assignmentId: UUID): Promise<Assignment>;
  /** Teacher: all submissions of the assignment. Student: only their own. */
  listSubmissions(assignmentId: UUID): Promise<AssignmentSubmission[]>;
  submitAssignment(assignmentId: UUID, input: { text: string; attachment?: { name: string; sizeBytes: number; mimeType?: string } }): Promise<AssignmentSubmission>;
  gradeSubmission(submissionId: UUID, input: { score: number; feedback?: string }): Promise<AssignmentSubmission>;

  // Exams & quizzes
  listExams(classId?: UUID): Promise<Exam[]>;
  /** Teacher view: questions include correct answers. Student view: StudentExam. */
  getExam(examId: UUID): Promise<Exam | StudentExam | null>;
  createExam(input: CreateExamInput): Promise<Exam>;
  setExamStatus(examId: UUID, status: ExamStatus): Promise<Exam>;
  /** Student: returns the caller's attempt (existing in-progress or a fresh one). */
  startExamAttempt(examId: UUID): Promise<ExamAttempt>;
  submitExamAttempt(attemptId: UUID, answers: ExamAnswer[]): Promise<ExamAttempt>;
  /** Teacher: essay scores keyed by question id; MCQ part is already auto-scored. */
  gradeExamAttempt(attemptId: UUID, essayScores: Record<UUID, number>): Promise<ExamAttempt>;
  /** Teacher: all attempts of an exam. Student: only their own. */
  listExamAttempts(examId: UUID): Promise<ExamAttempt[]>;

  // Learning resources
  listResources(query?: string, classId?: UUID): Promise<LearningResource[]>;
  createResource(input: CreateResourceInput): Promise<LearningResource>;
  deleteResource(resourceId: UUID): Promise<void>;

  // Weekly schedule
  listSchedule(classId?: UUID): Promise<ScheduleSlot[]>;
  upsertScheduleSlot(input: ScheduleSlotInput & { id?: UUID }): Promise<ScheduleSlot>;
  deleteScheduleSlot(slotId: UUID): Promise<void>;

  // Gradebook — teacher sees own classes, oversight roles the whole school,
  // students only their own entries (via getMyGrades).
  listGradebook(classId: UUID): Promise<GradeEntry[]>;
  getMyGrades(): Promise<GradeEntry[]>;
}

