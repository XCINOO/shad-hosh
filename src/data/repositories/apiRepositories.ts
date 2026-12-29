import type { IAdminRepository, IAuthRepository, IEducationRepository, IMessagingRepository, ISchoolRepository, IUserRepository, MessageSearchHit } from './interfaces';
import type {
  Assignment,
  AssignmentSubmission,
  Exam,
  ExamAttempt,
  ExamAnswer,
  ExamStatus,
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
  ScheduleSlotInput,
} from './interfaces';
import { ApiError, apiClient, isUnauthorizedError, type IApiClient, type QueryValue } from '@/services/api/apiClient';
import { expectArray, expectAuthSession, expectNullableObject, expectObject, expectPaginated } from '@/services/api/responseGuards';
import { migrateLegacyRoles } from '@/utils/roles';
import type { UUID, PaginatedResult } from '@/types/common.types';
import type { Conversation, Message, NotificationItem } from '@/types/messaging.types';
import type { AuditLogEntry, ModerationReport, SchoolSettings } from '@/types/permission.types';
import type { School } from '@/types/school.types';
import type { AccountContactInfo, AuthSession, OtpPurpose, OtpSendResult, PendingRoleRequest, RegistrationPayload, UserProfile } from '@/types/user.types';

/**
 * HTTP adapters for the future Hono backend. They implement the same contracts as the Mock repositories.
 * IMPORTANT: ids such as userId/schoolId passed here are routing hints only. The server must derive the caller
 * (user, role, school, memberships) from the authenticated session and authorize every request itself.
 */
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
type Query = Record<string, QueryValue>;

let client: IApiClient = apiClient;
/** Test seam: swap the HTTP client (e.g. a FetchApiClient with a stubbed fetch). */
export function setApiRepositoryClient(next: IApiClient): void {
  client = next;
}

const req = <T>(method: Method, path: string, body?: unknown, query?: Query, publicEndpoint = false) =>
  client.request<T>({
    method,
    path,
    ...(body === undefined ? {} : { body }),
    ...(query ? { query } : {}),
    ...(publicEndpoint ? { skipUnauthorizedHandler: true } : {}),
  });
const get = (path: string, query?: Query) => req<unknown>('GET', path, undefined, query);
const id = (v: string) => encodeURIComponent(v);
/** Maps 404 to `null` for "find one" contracts that allow a missing result. */
async function orNull<T>(promise: Promise<T>): Promise<T | null> {
  try {
    return await promise;
  } catch (error) {
    if (error instanceof ApiError && error.kind === 'http' && error.status === 404) return null;
    throw error;
  }
}

export class ApiSchoolRepository implements ISchoolRepository {
  async listSchools(query = '') {
    return expectArray<School>(await get('/schools', { q: query || undefined }), 'GET /schools', ['id', 'name']);
  }
  async getSchoolById(schoolId: UUID) {
    const res = await orNull(get(`/schools/${id(schoolId)}`));
    return expectNullableObject<School>(res, 'GET /schools/:id', ['id', 'name']);
  }
}

export class ApiAuthRepository implements IAuthRepository {
  async loginWithCredentials(username: string, password: string) {
    return expectAuthSession(await req<unknown>('POST', '/auth/login', { username, password }, undefined, true), 'POST /auth/login');
  }
  async registerAccount(payload: RegistrationPayload) {
    return expectAuthSession(await req<unknown>('POST', '/auth/register', payload, undefined, true), 'POST /auth/register');
  }
  async requestPasswordRecovery(email: string) {
    return expectObject<{ accepted: boolean; messageFa: string; demoCodeHint?: string }>(
      await req<unknown>('POST', '/auth/password/recovery', { email }, undefined, true), 'POST /auth/password/recovery', ['accepted', 'messageFa']);
  }
  async resetPassword(email: string, otpCode: string, newPassword: string) {
    await req<void>('POST', '/auth/password/reset', { email, otpCode, newPassword }, undefined, true);
  }
  async changePassword(currentPassword: string, newPassword: string) {
    await req<void>('POST', '/auth/password/change', { currentPassword, newPassword });
  }
  async sendEmailOtp(email: string, purpose: OtpPurpose = 'register') {
    return expectObject<OtpSendResult>(await req<unknown>('POST', '/auth/otp', { email, purpose }, undefined, true), 'POST /auth/otp');
  }
  async checkRegistrationAvailability(input: { username: string; email: string }) {
    return expectObject<{ usernameTaken: boolean; emailTaken: boolean }>(
      await req<unknown>('POST', '/auth/availability', input, undefined, true), 'POST /auth/availability', ['usernameTaken', 'emailTaken']);
  }
  async getMyContactInfo() {
    return expectNullableObject<AccountContactInfo>(await orNull(get('/auth/contact')), 'GET /auth/contact');
  }
  /** API mode keeps no client-side session copy; use `hydrateSession()`. */
  getActiveSession(): AuthSession | null {
    return null;
  }
  /**
   * Resolves the current session from the HttpOnly cookie.
   * `null` = not logged in (401 or empty body). Network/5xx/timeout errors are re-thrown so the caller can keep
   * the user's state instead of logging them out during a temporary outage.
   */
  async hydrateSession(): Promise<AuthSession | null> {
    try {
      const res = await req<unknown>('GET', '/auth/session', undefined, undefined, true);
      return res === null || res === undefined || res === '' ? null : expectAuthSession(res, 'GET /auth/session');
    } catch (error) {
      if (isUnauthorizedError(error)) return null;
      throw error;
    }
  }
  logout() {
    void req<void>('POST', '/auth/logout', undefined, undefined, true).catch(() => undefined);
  }
}

export class ApiUserRepository implements IUserRepository {
  async listSchoolUsers(schoolId: UUID) {
    return migrateLegacyRoles(expectArray<UserProfile>(await get('/users', { schoolId }), 'GET /users', ['id', 'username', 'role']));
  }
  async listSchoolDirectory(schoolId: UUID) {
    return migrateLegacyRoles(expectArray<UserProfile>(await get('/users/directory', { schoolId }), 'GET /users/directory', ['id', 'username', 'role']));
  }
  async getUserById(userId: UUID) {
    return expectNullableObject<UserProfile>(await orNull(get(`/users/${id(userId)}`)), 'GET /users/:id', ['id', 'username']);
  }
  async updateProfile(userId: UUID, patch: Partial<UserProfile>) {
    return expectObject<UserProfile>(await req<unknown>('PATCH', `/users/${id(userId)}`, patch), 'PATCH /users/:id', ['id', 'username']);
  }
}

const CONVERSATION_KEYS = ['id', 'type', 'members'];
const MESSAGE_KEYS = ['id', 'conversationId', 'senderId', 'createdAt'];

/**
 * Phase 3C: the API returns attachments as {fileId, kind:'image'|'document'|
 * 'video', ...}; the UI model uses {id, kind:'image'|'file'}. `id` carries the
 * server file id so download authorization can reference it.
 */
function normalizeApiMessage<T extends Message>(m: T): T {
  if (!Array.isArray(m.attachments)) return m;
  return {
    ...m,
    attachments: m.attachments.map((a) => {
      const raw = a as unknown as Record<string, unknown>;
      return {
        ...a,
        id: (raw.fileId as string | undefined) ?? a.id,
        kind: a.kind === 'image' ? ('image' as const) : ('file' as const),
      };
    }),
  };
}

function normalizeApiMessages<T extends { items: Message[] }>(page: T): T {
  return { ...page, items: page.items.map(normalizeApiMessage) };
}

export class ApiMessagingRepository implements IMessagingRepository {
  async listConversations(_schoolId: UUID, _userId: UUID) {
    // The server derives the caller from the session cookie; query hints are ignored.
    return expectArray<Conversation>(await get('/conversations'), 'GET /conversations', CONVERSATION_KEYS);
  }
  async getMessagesPage(conversationId: UUID, limit: number, beforeMessageId?: UUID): Promise<PaginatedResult<Message>> {
    return normalizeApiMessages(
      expectPaginated<Message>(
        await get(`/conversations/${id(conversationId)}/messages`, { limit, beforeMessageId }), 'GET /conversations/:id/messages', MESSAGE_KEYS));
  }
  async createConversation(c: Conversation) {
    // Translate the UI draft into the semantic create payload; the server
    // owns ids, membership and dedupe (direct pairs are unique server-side).
    const body =
      c.type === 'direct'
        ? { type: 'direct' as const, peerUserId: c.peerUserId }
        : c.type === 'group'
          ? {
              type: 'group' as const,
              title: c.title,
              description: c.description,
              groupCategory: c.groupCategory,
              ...(c.avatarColor ? { avatarColor: c.avatarColor } : {}),
            }
          : {
              type: 'channel' as const,
              title: c.title,
              description: c.description,
              channelCategory: c.channelCategory,
              ...(c.avatarColor ? { avatarColor: c.avatarColor } : {}),
            };
    return expectObject<Conversation>(await req<unknown>('POST', '/conversations', body), 'POST /conversations', CONVERSATION_KEYS);
  }
  async votePoll(conversationId: UUID, messageId: UUID, optionId: UUID) {
    return normalizeApiMessage(expectObject<Message>(
      await req<unknown>('POST', `/conversations/${id(conversationId)}/messages/${id(messageId)}/poll-votes`, { optionId }), 'POST poll-votes', MESSAGE_KEYS));
  }
  async markRead(conversationId: UUID) {
    await req<void>('POST', `/conversations/${id(conversationId)}/read`);
  }
  async markNotificationRead(notificationId: UUID) {
    await req<void>('POST', `/notifications/${id(notificationId)}/read`);
  }
  async listManageable() {
    return expectArray<Conversation>(await get('/conversations/manageable'), 'GET /conversations/manageable', CONVERSATION_KEYS);
  }
  async joinAsManager(conversationId: UUID) {
    await req<void>('POST', `/conversations/${id(conversationId)}/manager`);
  }
  async saveMessage(message: Message) {
    // `message.id` doubles as the client idempotency key: a retried send after
    // a network failure returns the already-persisted row instead of a dupe.
    return normalizeApiMessage(expectObject<Message>(
      await req<unknown>('POST', `/conversations/${id(message.conversationId)}/messages`, {
        text: message.text,
        clientMessageId: message.id,
        ...(message.replyTo ? { replyToMessageId: message.replyTo.messageId } : {}),
        ...(message.poll ? { poll: message.poll } : {}),
        // `id` is the server file id produced by uploadFiles(); the backend
        // re-validates ownership, status and conversation binding itself.
        ...(message.attachments?.length
          ? { attachments: message.attachments.map((a) => ({ fileId: a.id })) }
          : {}),
      }), 'POST /conversations/:id/messages', MESSAGE_KEYS));
  }
  async updateMessage(conversationId: UUID, messageId: UUID, text: string) {
    return normalizeApiMessage(expectObject<Message>(
      await req<unknown>('PATCH', `/conversations/${id(conversationId)}/messages/${id(messageId)}`, { text }), 'PATCH message', MESSAGE_KEYS));
  }
  async deleteMessage(conversationId: UUID, messageId: UUID) {
    await req<void>('DELETE', `/conversations/${id(conversationId)}/messages/${id(messageId)}`);
  }
  async updateConversation(conversationId: UUID, patch: Partial<Conversation>) {
    // Whitelist the mutable fields; member lists are sent as the desired
    // state ({userId,isAdmin,isMuted}) and diffed server-side.
    const body: Record<string, unknown> = {};
    for (const key of ['title', 'description', 'avatarColor', 'avatarUrl', 'isMutedByMe', 'groupStatus', 'restrictStudentMessages', 'muteStudents'] as const) {
      if (patch[key] !== undefined) body[key] = patch[key];
    }
    // Unpinning arrives as `undefined` (key present); the API needs explicit null.
    if ('pinnedMessageId' in patch) body.pinnedMessageId = patch.pinnedMessageId ?? null;
    if (patch.members !== undefined) {
      body.members = patch.members.map((m) => ({ userId: m.userId, isAdmin: m.isAdmin, isMuted: m.isMuted }));
    }
    return expectObject<Conversation>(
      await req<unknown>('PATCH', `/conversations/${id(conversationId)}`, body), 'PATCH /conversations/:id', CONVERSATION_KEYS);
  }
  async listNotifications(userId: UUID) {
    return expectArray<NotificationItem>(await get('/notifications', { userId }), 'GET /notifications', ['id']);
  }
  async markAllNotificationsRead() {
    await req<void>('POST', '/notifications/read-all');
  }
  async searchMessages(query: string, limit = 50) {
    const hits = expectArray<MessageSearchHit>(await get('/messages/search', { q: query, limit }), 'GET /messages/search', ['conversationId', 'message']);
    hits.forEach((h, i) => expectObject(h.message, `GET /messages/search[${i}].message`, MESSAGE_KEYS));
    return hits;
  }
}

export class ApiAdminRepository implements IAdminRepository {
  async listPendingRoleRequests(schoolId: UUID) {
    return expectArray<PendingRoleRequest>(await get('/admin/role-requests', { schoolId }), 'GET /admin/role-requests', ['id']);
  }
  async resolveRoleRequest(requestId: UUID, decision: 'approved' | 'rejected') {
    await req<void>('POST', `/admin/role-requests/${id(requestId)}/resolve`, { decision });
  }
  async listModerationReports(schoolId: UUID) {
    return expectArray<ModerationReport>(await get('/admin/moderation-reports', { schoolId }), 'GET /admin/moderation-reports', ['id']);
  }
  async resolveModerationReport(reportId: UUID, status: 'resolved' | 'dismissed') {
    await req<void>('POST', `/admin/moderation-reports/${id(reportId)}/resolve`, { status });
  }
  async listAuditLogs(schoolId: UUID) {
    return expectArray<AuditLogEntry>(await get('/admin/audit-logs', { schoolId }), 'GET /admin/audit-logs', ['id']);
  }
  async getSchoolSettings(schoolId: UUID) {
    return expectObject<SchoolSettings>(await get(`/admin/schools/${id(schoolId)}/settings`), 'GET school settings', ['schoolId']);
  }
  async updateSchoolSettings(settings: SchoolSettings) {
    return expectObject<SchoolSettings>(
      await req<unknown>('PUT', `/admin/schools/${id(settings.schoolId)}/settings`, settings), 'PUT school settings', ['schoolId']);
  }
}

/**
 * Phase 4 education adapter. The Hono backend does not expose /education/* yet;
 * these calls are the contract the future endpoints must satisfy. Until then,
 * API mode surfaces the backend's 404/error through the standard ApiError path.
 */
export class ApiEducationRepository implements IEducationRepository {
  async listMyClasses() {
    return expectArray<SchoolClass>(await get('/education/classes/mine'), 'GET /education/classes/mine', ['id', 'name']);
  }
  async listSchoolClasses() {
    return expectArray<SchoolClass>(await get('/education/classes'), 'GET /education/classes', ['id', 'name']);
  }
  async getClass(classId: UUID) {
    return expectNullableObject<SchoolClass>(await orNull(get(`/education/classes/${id(classId)}`)), 'GET /education/classes/:id', ['id', 'name']);
  }
  async createClass(input: CreateClassInput) {
    return expectObject<SchoolClass>(await req<unknown>('POST', '/education/classes', input), 'POST /education/classes', ['id', 'name']);
  }
  async updateClass(classId: UUID, patch: Parameters<IEducationRepository['updateClass']>[1]) {
    return expectObject<SchoolClass>(await req<unknown>('PATCH', `/education/classes/${id(classId)}`, patch), 'PATCH /education/classes/:id', ['id']);
  }
  async setClassMembers(classId: UUID, studentIds: UUID[], teacherIds?: UUID[]) {
    return expectObject<SchoolClass>(
      await req<unknown>('PUT', `/education/classes/${id(classId)}/members`, { studentIds, teacherIds }), 'PUT members', ['id']);
  }
  async ensureClassConversation(classId: UUID) {
    return expectObject<SchoolClass>(await req<unknown>('POST', `/education/classes/${id(classId)}/conversation`), 'POST conversation', ['id']);
  }

  async listAssignments(classId?: UUID) {
    return expectArray<Assignment>(await get('/education/assignments', { classId }), 'GET /education/assignments', ['id', 'title']);
  }
  async getAssignment(assignmentId: UUID) {
    return expectNullableObject<Assignment>(await orNull(get(`/education/assignments/${id(assignmentId)}`)), 'GET assignment', ['id']);
  }
  async createAssignment(input: CreateAssignmentInput) {
    return expectObject<Assignment>(await req<unknown>('POST', '/education/assignments', input), 'POST /education/assignments', ['id']);
  }
  async closeAssignment(assignmentId: UUID) {
    return expectObject<Assignment>(await req<unknown>('POST', `/education/assignments/${id(assignmentId)}/close`), 'POST close', ['id']);
  }
  async listSubmissions(assignmentId: UUID) {
    return expectArray<AssignmentSubmission>(await get(`/education/assignments/${id(assignmentId)}/submissions`), 'GET submissions', ['id']);
  }
  async submitAssignment(assignmentId: UUID, input: { text: string; attachment?: { name: string; sizeBytes: number; mimeType?: string } }) {
    return expectObject<AssignmentSubmission>(await req<unknown>('POST', `/education/assignments/${id(assignmentId)}/submit`, input), 'POST submit', ['id']);
  }
  async gradeSubmission(submissionId: UUID, input: { score: number; feedback?: string }) {
    return expectObject<AssignmentSubmission>(await req<unknown>('POST', `/education/submissions/${id(submissionId)}/grade`, input), 'POST grade', ['id']);
  }

  async listExams(classId?: UUID) {
    return expectArray<Exam>(await get('/education/exams', { classId }), 'GET /education/exams', ['id', 'title']);
  }
  async getExam(examId: UUID) {
    return expectNullableObject<Exam | StudentExam>(await orNull(get(`/education/exams/${id(examId)}`)), 'GET exam', ['id']);
  }
  async createExam(input: CreateExamInput) {
    return expectObject<Exam>(await req<unknown>('POST', '/education/exams', input), 'POST /education/exams', ['id']);
  }
  async setExamStatus(examId: UUID, status: ExamStatus) {
    return expectObject<Exam>(await req<unknown>('PATCH', `/education/exams/${id(examId)}/status`, { status }), 'PATCH status', ['id']);
  }
  async startExamAttempt(examId: UUID) {
    return expectObject<ExamAttempt>(await req<unknown>('POST', `/education/exams/${id(examId)}/attempts/start`), 'POST start', ['id']);
  }
  async submitExamAttempt(attemptId: UUID, answers: ExamAnswer[]) {
    return expectObject<ExamAttempt>(await req<unknown>('POST', `/education/attempts/${id(attemptId)}/submit`, { answers }), 'POST submit attempt', ['id']);
  }
  async gradeExamAttempt(attemptId: UUID, essayScores: Record<UUID, number>) {
    return expectObject<ExamAttempt>(await req<unknown>('POST', `/education/attempts/${id(attemptId)}/grade`, { essayScores }), 'POST grade attempt', ['id']);
  }
  async listExamAttempts(examId: UUID) {
    return expectArray<ExamAttempt>(await get(`/education/exams/${id(examId)}/attempts`), 'GET attempts', ['id']);
  }

  async listResources(query = '', classId?: UUID) {
    return expectArray<LearningResource>(await get('/education/resources', { q: query || undefined, classId }), 'GET resources', ['id', 'title']);
  }
  async createResource(input: CreateResourceInput) {
    return expectObject<LearningResource>(await req<unknown>('POST', '/education/resources', input), 'POST resource', ['id']);
  }
  async deleteResource(resourceId: UUID) {
    await req<void>('DELETE', `/education/resources/${id(resourceId)}`);
  }

  async listSchedule(classId?: UUID) {
    return expectArray<ScheduleSlot>(await get('/education/schedule', { classId }), 'GET schedule', ['id']);
  }
  async upsertScheduleSlot(input: ScheduleSlotInput & { id?: UUID }) {
    return expectObject<ScheduleSlot>(
      await req<unknown>(input.id ? 'PATCH' : 'POST', input.id ? `/education/schedule/${id(input.id)}` : '/education/schedule', input), 'schedule upsert', ['id']);
  }
  async deleteScheduleSlot(slotId: UUID) {
    await req<void>('DELETE', `/education/schedule/${id(slotId)}`);
  }

  async listGradebook(classId: UUID) {
    return expectArray<GradeEntry>(await get(`/education/classes/${id(classId)}/gradebook`), 'GET gradebook', ['id']);
  }
  async getMyGrades() {
    return expectArray<GradeEntry>(await get('/education/grades/mine'), 'GET /education/grades/mine', ['id']);
  }
}

export const apiRepositories = {
  schools: new ApiSchoolRepository(),
  auth: new ApiAuthRepository(),
  users: new ApiUserRepository(),
  messaging: new ApiMessagingRepository(),
  admin: new ApiAdminRepository(),
  education: new ApiEducationRepository(),
};
