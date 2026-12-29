import {
  MOCK_AUDIT_LOGS,
  MOCK_MODERATION_REPORTS,
  MOCK_SCHOOL_SETTINGS,
} from '@/data/mock/adminAndEducation.mock';
import {
  MOCK_CONVERSATIONS,
  MOCK_MESSAGES_BY_CONVERSATION,
  MOCK_NOTIFICATIONS,
} from '@/data/mock/messaging.mock';
import { MOCK_SCHOOLS } from '@/data/mock/schools.mock';
import {
  MOCK_PENDING_ROLE_REQUESTS,
  ADMIN_USER_ID,
  ADMIN_VERIFIER,
  MOCK_USERS,
} from '@/data/mock/users.mock';
import { storageService } from '@/services/storage/storageService';
import { getCreatableCategories, hasPermission } from '@/permissions/permissionChecker';
import { APP_CONFIG, IS_MOCK_BACKEND, ROUTES } from '@/config/app.config';
import type { PermissionAction } from '@/types/permission.types';
import {
  isValidDisplayName,
  isValidEmail,
  isValidIranianNationalId,
  isValidPassword,
  isValidUsername,
  maskEmail,
  maskPhone,
  normalizeDigits,
  normalizePhone,
} from '@/utils/validators';
import { ROLE_META_MAP, migrateLegacyRoles, normalizeRole } from '@/utils/roles';
import type { ConversationMember } from '@/types/messaging.types';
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
  AccountContactInfo,
  AuthSession,
  OtpPurpose,
  OtpSendResult,
  PendingRoleRequest,
  RegistrationPayload,
  UserProfile,
  UserRole,
} from '@/types/user.types';
import { MockEducationRepository } from './educationMock';
import type {
  IAdminRepository,
  IAuthRepository,
  IEducationRepository,
  IMessagingRepository,
  ISchoolRepository,
  IUserRepository,
  MessageSearchHit,
} from './interfaces';

const SESSION_STORAGE_KEY = 'active_session_public';

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function createUuid(): UUID {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sh-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

const DB_KEY = 'app_db_v2';

const seed = {
  schools: clone(MOCK_SCHOOLS),
  users: clone(MOCK_USERS),
  pendingRequests: clone(MOCK_PENDING_ROLE_REQUESTS),
  conversations: clone(MOCK_CONVERSATIONS),
  messagesByConv: clone(MOCK_MESSAGES_BY_CONVERSATION),
  notifications: clone(MOCK_NOTIFICATIONS),
  reports: clone(MOCK_MODERATION_REPORTS),
  auditLogs: clone(MOCK_AUDIT_LOGS),
  schoolSettings: clone(MOCK_SCHOOL_SETTINGS),
  verifiers: { [ADMIN_USER_ID]: ADMIN_VERIFIER } as Record<string, string>,
  /**
   * Private per-account contact data (MOCK store). Deliberately NOT part of the public UserProfile that other
   * users can list. National IDs are never written here or anywhere else in browser storage.
   */
  accounts: {} as Record<string, { email: string; phone: string; emailVerified: boolean }>,
  unread: {} as Record<string, Record<string, number>>,
  /** conversationId -> userId -> ISO time the member last read the chat (drives read ticks). */
  readCursors: {} as Record<string, Record<string, string>>,
  muted: {} as Record<string, string[]>,
};

// School channels are visible to every account of that school.
function joinChannels(db: typeof seed, user: UserProfile): void {
  for (const c of db.conversations) {
    if (c.type !== 'channel' || c.schoolId !== user.schoolId) continue;
    if (c.members.some((m) => m.userId === user.id)) continue;
    c.members.push(toMember(user));
  }
}

function toMember(u: UserProfile): ConversationMember {
  return {
    userId: u.id, displayName: u.displayName, username: u.username, role: u.role,
    avatarColor: u.avatarColor, isAdmin: false, isMuted: false, joinedAt: u.joinDate,
  };
}

function loadStore(): typeof seed {
  const fresh = clone(seed);
  fresh.users.forEach((u) => joinChannels(fresh, u));
  const student = fresh.users.find((u) => u.username === 'a_moradi');
  for (const c of fresh.conversations) {
    if (c.type === 'direct' && c.members.length === 1 && student) c.members.push(toMember(student));
  }
  if (student) {
    fresh.unread[student.id] = Object.fromEntries(fresh.conversations.map((c) => [c.id, c.unreadCount]));
    fresh.muted[student.id] = fresh.conversations.filter((c) => c.isMutedByMe).map((c) => c.id);
  }
  let raw: string | null = null;
  let db = fresh;
  try {
    raw = window.localStorage.getItem(`shadhosh_v1_${DB_KEY}`);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<typeof seed>;
      const valid =
        Array.isArray(saved.users) &&
        Array.isArray(saved.conversations) &&
        Object.entries(saved).every(
          ([k, v]) => typeof v === 'object' && v !== null && Array.isArray(v) === Array.isArray(fresh[k as keyof typeof seed]),
        );
      if (!valid) throw new Error('invalid');
      db = { ...fresh, ...migrateLegacyRoles(saved) };
    }
  } catch {
    // Keep the unreadable copy so nothing is lost when the next save overwrites it.
    const kept = raw !== null && storageService.setItem(`${DB_KEY}_backup`, raw);
    storageWarning = kept
      ? 'داده‌های ذخیره‌شده خراب بود. یک نسخه پشتیبان نگه داشته شد و داده‌های اولیه بارگذاری شد.'
      : 'خواندن داده‌های ذخیره‌شده ممکن نشد. داده‌های اولیه نمایش داده می‌شود.';
  }
  db.notifications.forEach((n) => (n.recipientId ??= student?.id));
  return db;
}

export let storageWarning = '';

/** Conversation as one user sees it: unread count and mute are personal. */
function view(c: Conversation, userId: UUID): Conversation {
  return {
    ...clone(c),
    unreadCount: memoryStore.unread[userId]?.[c.id] ?? 0,
    isMutedByMe: memoryStore.muted[userId]?.includes(c.id) ?? false,
  };
}

const memoryStore = loadStore();
let lastSaved = JSON.stringify(memoryStore);

function actor(): UserProfile {
  const session = storageService.getItem<AuthSession | null>(SESSION_STORAGE_KEY, null);
  const found = memoryStore.users.find((u) => u.id === session?.user?.id);
  if (!found) throw new Error('نشست فعالی وجود ندارد.');
  return found;
}

/**
 * Current acting user as stored in the (mock) database - role/status are read from the store,
 * never from the client-held session copy. Used by the AI and analytics modules.
 */
export function getCurrentActor(): UserProfile | null {
  const session = storageService.getItem<AuthSession | null>(SESSION_STORAGE_KEY, null);
  const found = memoryStore.users.find((u) => u.id === session?.user?.id);
  return found ? clone(found) : null;
}

function deny(): never {
  throw new Error('شما اجازه انجام این کار را ندارید.');
}

function memberConv(conversationId: UUID) {
  const me = actor();
  const conv = memoryStore.conversations.find((c) => c.id === conversationId);
  const member = conv?.members.find((m) => m.userId === me.id);
  if (!conv || !member) return deny();
  const can = (action: PermissionAction) =>
    hasPermission(me, action, {
      conversationType: conv.type,
      groupCategory: conv.groupCategory,
      channelCategory: conv.channelCategory,
      groupStatus: conv.groupStatus,
      assignedManagerIds: conv.assignedManagerIds,
      restrictStudentMessages: conv.restrictStudentMessages || conv.muteStudents,
      isMemberMuted: member.isMuted,
    });
  return { me, conv, can };
}

function requireAdmin(action: PermissionAction): void {
  if (!hasPermission(actor(), action)) deny();
}

async function verifierFor(userId: UUID, secret: string): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('ثبت‌نام و ورود حساب جدید به HTTPS یا localhost نیاز دارد.');
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(userId), iterations: 100000 }, key, 256);
  return Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Saves the mock database after every successful write. */
function persisted<T extends object>(repo: T): T {
  return new Proxy(repo, {
    get(target, prop) {
      const value: unknown = Reflect.get(target, prop);
      if (typeof value !== 'function') return value;
      return (...args: unknown[]) => {
        const result: unknown = value.apply(target, args);
        if (!(result instanceof Promise) || /^(list|get)/.test(String(prop))) return result;
        return result.then((out: unknown) => {
          if (!storageService.setItem(DB_KEY, memoryStore)) {
            Object.assign(memoryStore, JSON.parse(lastSaved));
            throw new Error('حافظه مرورگر پر است یا در دسترس نیست؛ تغییر ذخیره نشد.');
          }
          lastSaved = JSON.stringify(memoryStore);
          return out;
        });
      };
    },
  });
}

export class MockSchoolRepository implements ISchoolRepository {
  async listSchools(query = ''): Promise<School[]> {
    const q = query.trim().toLowerCase();
    if (!q) return clone(memoryStore.schools);
    return clone(
      memoryStore.schools.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.city.toLowerCase().includes(q) ||
          s.province.toLowerCase().includes(q),
      ),
    );
  }

  async getSchoolById(schoolId: UUID): Promise<School | null> {
    const found = memoryStore.schools.find((s) => s.id === schoolId);
    return found ? clone(found) : null;
  }
}

// ---- MOCK OTP + login throttling: in-memory only (never persisted, lost on reload by design) ----
interface OtpRecord {
  code: string;
  expiresAt: number;
  attempts: number;
  sentAt: number;
  /** false = email is not registered (recovery); the code can never be redeemed but the flow looks identical. */
  redeemable: boolean;
}
const OTP_MAX_ATTEMPTS = 5;
const otpStore = new Map<string, OtpRecord>();
const loginFailures = new Map<string, { fails: number; lockedUntil: number }>();
const LOGIN_MAX_FAILS = 5;
const LOGIN_LOCK_MS = 30_000;

function otpKey(purpose: OtpPurpose, email: string): string {
  return `${purpose}:${email}`;
}

function randomOtp(): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String((buf[0] ?? 0) % 1_000_000).padStart(APP_CONFIG.otpLength, '0');
}

function issueOtp(purpose: OtpPurpose, email: string, redeemable: boolean): OtpSendResult {
  const key = otpKey(purpose, email);
  const now = Date.now();
  const previous = otpStore.get(key);
  if (previous) {
    const wait = Math.ceil((previous.sentAt + APP_CONFIG.otpResendSeconds * 1000 - now) / 1000);
    if (wait > 0) throw new Error(`برای دریافت کد جدید ${wait} ثانیه صبر کنید.`);
  }
  const code = randomOtp();
  otpStore.set(key, { code, expiresAt: now + APP_CONFIG.otpTtlSeconds * 1000, attempts: 0, sentAt: now, redeemable });
  return {
    sent: true,
    retryAfterSeconds: APP_CONFIG.otpResendSeconds,
    // MOCK ONLY - there is no mail service, so the code is handed to the UI to display in a labelled box.
    demoCodeHint: IS_MOCK_BACKEND ? code : undefined,
  };
}

/** Verifies and consumes a code. All failures use one generic message. */
function consumeOtp(purpose: OtpPurpose, email: string, rawCode: string): void {
  const key = otpKey(purpose, email);
  const rec = otpStore.get(key);
  const generic = new Error('کد تایید نادرست یا منقضی شده است.');
  if (!rec || Date.now() > rec.expiresAt) {
    otpStore.delete(key);
    throw generic;
  }
  if (rec.attempts >= OTP_MAX_ATTEMPTS) {
    otpStore.delete(key);
    throw new Error('تعداد تلاش‌های ناموفق زیاد بود. کد جدید درخواست کنید.');
  }
  rec.attempts += 1;
  if (!rec.redeemable || normalizeDigits(rawCode).trim() !== rec.code) throw generic;
  otpStore.delete(key);
}

function findByEmail(email: string): UserProfile | undefined {
  const entry = Object.entries(memoryStore.accounts).find(([, a]) => a.email === email);
  return entry ? memoryStore.users.find((u) => u.id === entry[0]) : undefined;
}

function pushNotification(recipientId: UUID, n: Omit<NotificationItem, 'id' | 'createdAt' | 'isRead' | 'recipientId'>): void {
  memoryStore.notifications.unshift({
    ...n, id: createUuid(), recipientId, isRead: false, createdAt: new Date().toISOString(),
  });
}

/** Cross-module hook (Phase 4 education): lets other mock repositories raise in-app notifications. */
export function pushMockNotification(recipientId: UUID, n: Omit<NotificationItem, 'id' | 'createdAt' | 'isRead' | 'recipientId'>): void {
  pushNotification(recipientId, n);
}

export class MockAuthRepository implements IAuthRepository {
  async loginWithCredentials(username: string, password: string): Promise<AuthSession> {
    const normalizedUsername = username.trim().toLowerCase();
    if (!normalizedUsername || !password) {
      throw new Error('نام کاربری و رمز عبور الزامی است.');
    }

    const state = loginFailures.get(normalizedUsername);
    if (state && Date.now() < state.lockedUntil) {
      const wait = Math.ceil((state.lockedUntil - Date.now()) / 1000);
      throw new Error(`تعداد تلاش‌های ناموفق زیاد بود. ${wait} ثانیه بعد دوباره تلاش کنید.`);
    }
    const fail = (): never => {
      const cur = loginFailures.get(normalizedUsername) ?? { fails: 0, lockedUntil: 0 };
      cur.fails += 1;
      if (cur.fails >= LOGIN_MAX_FAILS) {
        cur.fails = 0;
        cur.lockedUntil = Date.now() + LOGIN_LOCK_MS;
      }
      loginFailures.set(normalizedUsername, cur);
      throw new Error('نام کاربری یا رمز عبور نادرست است.');
    };

    const foundUser = memoryStore.users.find(
      (u) => u.username.toLowerCase() === normalizedUsername,
    );
    if (!foundUser) return fail();

    const stored = memoryStore.verifiers[foundUser.id];
    const ok = Boolean(stored) && stored === (await verifierFor(foundUser.id, password));
    if (!ok) return fail();
    loginFailures.delete(normalizedUsername);

    const session: AuthSession = {
      sessionId: createUuid(),
      user: clone(foundUser),
      isMockSession: true,
      issuedAt: new Date().toISOString(),
    };

    // Persist only public profile session metadata (never passwords or national IDs)
    storageService.setItem(SESSION_STORAGE_KEY, session);
    return session;
  }

  async registerAccount(payload: RegistrationPayload): Promise<AuthSession> {
    payload = { ...payload, role: normalizeRole(payload.role) as UserRole };
    const username = payload.username.trim();
    const email = payload.email.trim().toLowerCase();
    const phone = normalizePhone(payload.phoneNumber);

    if (!(payload.role in ROLE_META_MAP)) throw new Error('نقش انتخاب‌شده معتبر نیست.');
    if (!isValidUsername(username)) throw new Error('نام کاربری باید با حرف انگلیسی شروع شود و ۴ تا ۲۵ کاراکتر (حرف، عدد یا _) باشد.');
    // The national ID is only checked for format here and is dropped immediately: it is never stored.
    if (!isValidIranianNationalId(payload.nationalId)) throw new Error('کد ملی معتبر نیست.');
    if (!isValidEmail(email)) throw new Error('ایمیل معتبر نیست.');
    if (!phone) throw new Error('شماره موبایل معتبر نیست.');
    if (!isValidPassword(payload.password)) throw new Error('رمز عبور باید حداقل ۸ کاراکتر و شامل حرف و عدد باشد.');
    if (payload.displayName !== undefined && payload.displayName.trim() && !isValidDisplayName(payload.displayName)) {
      throw new Error('نام نمایشی باید بین ۲ تا ۴۰ کاراکتر باشد.');
    }

    // Hash BEFORE the uniqueness checks: the checks, the OTP consumption and the insert below must run in one
    // synchronous stretch, otherwise two concurrent submits could both pass the checks and create duplicates.
    const userId = createUuid();
    const verifier = await verifierFor(userId, payload.password);

    if (memoryStore.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
      throw new Error('این نام کاربری قبلاً انتخاب شده است.');
    }
    if (findByEmail(email)) throw new Error('این ایمیل قبلاً ثبت شده است.');

    const school = memoryStore.schools.find((s) => s.id === payload.schoolId && s.isActive);
    if (!school) {
      throw new Error('مدرسه انتخاب‌شده معتبر نیست.');
    }

    consumeOtp('register', email, payload.emailOtpCode);

    const requiresApproval = ROLE_META_MAP[payload.role].requiresApproval;

    // Note: payload.nationalId & payload.password are intentionally NOT stored on UserProfile or LocalStorage
    const newUser: UserProfile = {
      id: userId,
      username,
      displayName: payload.displayName?.trim() || username,
      avatarColor: '#6d28d9',
      role: payload.role,
      roleStatus: requiresApproval ? 'pending' : 'approved',
      schoolId: school.id,
      schoolName: school.name,
      gradeLevel: payload.role === 'student' ? payload.gradeLevel : undefined,
      className: payload.role === 'student' ? payload.className : undefined,
      subject: payload.role !== 'student' ? payload.subject : undefined,
      bio: payload.bio?.trim() || '',
      joinDate: new Date().toISOString(),
      isOnline: true,
      lastSeenText: 'آنلاین',
      privacy: {
        showOnlineStatus: true,
        showLastSeen: true,
        allowDirectMessagesFrom: 'everyone_in_school',
        showClassInfo: true,
      },
      profileCompleted: false,
    };

    memoryStore.verifiers[userId] = verifier;
    memoryStore.accounts[userId] = { email, phone, emailVerified: true };
    joinChannels(memoryStore, newUser);
    memoryStore.users.unshift(newUser);

    pushNotification(userId, {
      kind: 'system',
      title: 'به شاد هوش خوش آمدید',
      body: requiresApproval
        ? 'درخواست نقش شما ثبت شد. تا زمان تایید مدیریت، با دسترسی دانش‌آموز کار می‌کنید.'
        : 'حساب شما ساخته شد. پروفایل خود را کامل کنید.',
      targetRoute: ROUTES.SETTINGS + '?tab=profile',
    });

    if (requiresApproval) {
      memoryStore.pendingRequests.unshift({
        id: createUuid(),
        userId,
        displayName: newUser.displayName,
        username: newUser.username,
        requestedRole: payload.role,
        schoolId: school.id,
        schoolName: school.name,
        subjectOrDepartment: payload.subject,
        submittedAt: new Date().toISOString(),
        status: 'pending',
      });
      for (const approver of memoryStore.users) {
        if (approver.role === 'principal' && approver.roleStatus === 'approved' && approver.schoolId === school.id) {
          pushNotification(approver.id, {
            kind: 'role',
            title: 'درخواست نقش جدید',
            body: `${newUser.username} نقش «${ROLE_META_MAP[payload.role].labelFa}» را درخواست کرده است.`,
            targetRoute: ROUTES.ADMIN,
          });
        }
      }
    }

    const session: AuthSession = {
      sessionId: createUuid(),
      user: clone(newUser),
      isMockSession: true,
      issuedAt: new Date().toISOString(),
    };
    storageService.setItem(SESSION_STORAGE_KEY, session);
    return session;
  }

  async checkRegistrationAvailability(input: { username: string; email: string }) {
    const username = input.username.trim().toLowerCase();
    const email = input.email.trim().toLowerCase();
    return {
      usernameTaken: memoryStore.users.some((u) => u.username.toLowerCase() === username),
      emailTaken: Boolean(findByEmail(email)),
    };
  }

  async sendEmailOtp(email: string, purpose: OtpPurpose = 'register'): Promise<OtpSendResult> {
    const normalized = email.trim().toLowerCase();
    if (!isValidEmail(normalized)) throw new Error('ایمیل معتبر نیست.');
    if (purpose === 'register' && findByEmail(normalized)) throw new Error('این ایمیل قبلاً ثبت شده است.');
    return issueOtp(purpose, normalized, purpose === 'register' || Boolean(findByEmail(normalized)));
  }

  async requestPasswordRecovery(
    email: string,
  ): Promise<{ accepted: boolean; messageFa: string; demoCodeHint?: string }> {
    const normalized = email.trim().toLowerCase();
    if (!isValidEmail(normalized)) throw new Error('ایمیل معتبر نیست.');
    const sent = issueOtp('recovery', normalized, Boolean(findByEmail(normalized)));
    return {
      accepted: true,
      // Same text whether or not the email exists.
      messageFa: 'اگر این ایمیل در شاد هوش ثبت شده باشد، کد بازیابی برای آن ارسال می‌شود.',
      demoCodeHint: sent.demoCodeHint,
    };
  }

  async resetPassword(email: string, otpCode: string, newPassword: string): Promise<void> {
    const normalized = email.trim().toLowerCase();
    if (!isValidPassword(newPassword)) throw new Error('رمز عبور باید حداقل ۸ کاراکتر و شامل حرف و عدد باشد.');
    consumeOtp('recovery', normalized, otpCode);
    const user = findByEmail(normalized);
    if (!user || user.id === ADMIN_USER_ID) throw new Error('کد تایید نادرست یا منقضی شده است.');
    memoryStore.verifiers[user.id] = await verifierFor(user.id, newPassword);
    pushNotification(user.id, { kind: 'system', title: 'رمز عبور تغییر کرد', body: 'رمز عبور حساب شما با بازیابی ایمیلی تغییر کرد.' });
    loginFailures.delete(user.username.toLowerCase());
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    const me = actor();
    if (me.id === ADMIN_USER_ID) {
      throw new Error('رمز حساب مدیر سیستم فقط با اسکریپت scripts/make-admin-verifier.mjs تغییر می‌کند.');
    }
    if (!isValidPassword(newPassword)) throw new Error('رمز جدید باید حداقل ۸ کاراکتر و شامل حرف و عدد باشد.');
    if (currentPassword === newPassword) throw new Error('رمز جدید باید با رمز فعلی متفاوت باشد.');
    if (memoryStore.verifiers[me.id] !== (await verifierFor(me.id, currentPassword))) {
      throw new Error('رمز فعلی نادرست است.');
    }
    memoryStore.verifiers[me.id] = await verifierFor(me.id, newPassword);
  }

  async getMyContactInfo(): Promise<AccountContactInfo | null> {
    const acc = memoryStore.accounts[actor().id];
    return acc ? { emailMasked: maskEmail(acc.email), phoneMasked: maskPhone(acc.phone), emailVerified: acc.emailVerified } : null;
  }

  getActiveSession(): AuthSession | null {
    const stored = storageService.getItem<AuthSession | null>(SESSION_STORAGE_KEY, null);
    if (!stored) return null;
    const latest = memoryStore.users.find((u) => u.id === stored.user.id);
    if (latest) {
      return { ...stored, user: clone(latest) };
    }
    storageService.removeItem(SESSION_STORAGE_KEY);
    return null;
  }

  logout(): void {
    storageService.removeItem(SESSION_STORAGE_KEY);
  }
}

export class MockUserRepository implements IUserRepository {
  async listSchoolUsers(schoolId: UUID): Promise<UserProfile[]> {
    return clone(memoryStore.users.filter((u) => u.schoolId === schoolId));
  }

  /** Mock directory = same list (mock has no privacy filtering). */
  async listSchoolDirectory(schoolId: UUID): Promise<UserProfile[]> {
    return this.listSchoolUsers(schoolId);
  }

  async getUserById(userId: UUID): Promise<UserProfile | null> {
    const found = memoryStore.users.find((u) => u.id === userId);
    return found ? clone(found) : null;
  }

  async updateProfile(userId: UUID, patch: Partial<UserProfile>): Promise<UserProfile> {
    if (actor().id !== userId) deny();
    const index = memoryStore.users.findIndex((u) => u.id === userId);
    if (index === -1) throw new Error('کاربر یافت نشد.');
    const current = memoryStore.users[index]!;
    // Only self-editable fields are copied; identity, role, school and timestamps can never be patched.
    const allowed = ['displayName', 'bio', 'avatarUrl', 'avatarColor', 'gradeLevel', 'className', 'subject', 'privacy', 'profileCompleted'] as const;
    const safe: Partial<UserProfile> = {};
    for (const key of allowed) {
      if (key in patch) Object.assign(safe, { [key]: patch[key] });
    }
    if (safe.displayName !== undefined && !isValidDisplayName(safe.displayName)) {
      throw new Error('نام نمایشی باید بین ۲ تا ۴۰ کاراکتر باشد.');
    }
    if (safe.bio !== undefined && safe.bio.length > 300) throw new Error('متن «درباره من» حداکثر ۳۰۰ کاراکتر است.');
    const updated: UserProfile = { ...current, ...safe };
    memoryStore.users[index] = updated;

    const currentSession = storageService.getItem<AuthSession | null>(SESSION_STORAGE_KEY, null);
    if (currentSession && currentSession.user.id === userId) {
      storageService.setItem(SESSION_STORAGE_KEY, {
        ...currentSession,
        user: clone(updated),
      });
    }
    return clone(updated);
  }
}

const MAX_MESSAGE_LENGTH = 4000;

function previewOf(m: Message | undefined): string {
  if (!m) return 'هنوز پیامی ارسال نشده است';
  if (m.text) return m.text;
  if (m.poll) return 'نظرسنجی';
  return 'پیوست فایل / تصویر';
}

/** Recomputes the list preview from the real last message (after an edit or delete). */
function refreshPreview(conv: Conversation): void {
  const list = memoryStore.messagesByConv[conv.id] ?? [];
  const last = list[list.length - 1];
  conv.lastMessagePreview = previewOf(last);
  if (last) conv.lastMessageAt = last.createdAt;
}

/** Who may open a direct chat with whom (privacy setting of the receiver + school policy). */
function directMessageDenial(me: UserProfile, peer: UserProfile): string | null {
  if (peer.id === me.id) return 'امکان شروع این گفتگو وجود ندارد.';
  if (peer.schoolId !== me.schoolId) return 'کاربر انتخاب‌شده عضو مدرسه شما نیست.';
  const meIsStaff = me.role !== 'student' && me.roleStatus === 'approved';
  if (!meIsStaff) {
    if (peer.role === 'student' && !memoryStore.schoolSettings.allowStudentDirectMessages) {
      return 'پیام مستقیم بین دانش‌آموزان توسط مدیریت مدرسه غیرفعال شده است.';
    }
    const mode = peer.privacy.allowDirectMessagesFrom;
    if (mode === 'staff_only') return 'این کاربر فقط از دبیران و مدیریت پیام مستقیم می‌پذیرد.';
    if (mode === 'contacts_and_staff') {
      const sharesChat = memoryStore.conversations.some(
        (c) => c.type !== 'channel' && c.members.some((m) => m.userId === me.id) && c.members.some((m) => m.userId === peer.id),
      );
      if (!sharesChat) return 'این کاربر فقط از مخاطبین و کادر آموزشی پیام مستقیم می‌پذیرد.';
    }
  }
  return null;
}

export class MockMessagingRepository implements IMessagingRepository {
  async listConversations(schoolId: UUID, userId: UUID): Promise<Conversation[]> {
    if (actor().id !== userId) deny();
    return memoryStore.conversations
      .filter((c) => c.schoolId === schoolId && c.members.some((m) => m.userId === userId))
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
      .map((c) => view(c, userId));
  }

  async markRead(conversationId: UUID): Promise<void> {
    const { me } = memberConv(conversationId);
    (memoryStore.unread[me.id] ??= {})[conversationId] = 0;
    ((memoryStore.readCursors ??= {})[conversationId] ??= {})[me.id] = new Date().toISOString();
  }

  async markNotificationRead(notificationId: UUID): Promise<void> {
    const me = actor();
    const n = memoryStore.notifications.find((x) => x.id === notificationId && x.recipientId === me.id);
    if (n) n.isRead = true;
  }

  async markAllNotificationsRead(): Promise<void> {
    const me = actor();
    for (const n of memoryStore.notifications) if (n.recipientId === me.id) n.isRead = true;
  }

  async searchMessages(query: string, limit = 30): Promise<MessageSearchHit[]> {
    const me = actor();
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const hits: MessageSearchHit[] = [];
    for (const conv of memoryStore.conversations) {
      if (conv.schoolId !== me.schoolId || !conv.members.some((m) => m.userId === me.id)) continue;
      for (const m of memoryStore.messagesByConv[conv.id] ?? []) {
        if (m.isSystemEvent) continue;
        if (m.text.toLowerCase().includes(q) || m.poll?.question.toLowerCase().includes(q)) {
          hits.push({ conversationId: conv.id, message: clone(m) });
        }
      }
    }
    return hits.sort((a, b) => b.message.createdAt.localeCompare(a.message.createdAt)).slice(0, limit);
  }

  /** Metadata only (no messages) of groups and channels the actor may manage. */
  async listManageable(): Promise<Conversation[]> {
    const me = actor();
    if (!hasPermission(me, 'view_admin_dashboard')) return [];
    return memoryStore.conversations
      .filter((c) => c.type !== 'direct' && c.schoolId === me.schoolId && hasPermission(me, 'manage_conversation_info', c))
      .map((c) => view(c, me.id));
  }

  async joinAsManager(conversationId: UUID): Promise<void> {
    const me = actor();
    const conv = (await this.listManageable()).find((c) => c.id === conversationId);
    const target = memoryStore.conversations.find((c) => c.id === conversationId);
    if (!conv || !target) deny();
    if (target.members.some((m) => m.userId === me.id)) return;
    target.members.push({ ...toMember(me), isAdmin: true, joinedAt: new Date().toISOString() });
    memoryStore.auditLogs.unshift({
      id: createUuid(), actorName: me.displayName, actorRole: me.role, actionLabel: 'پیوستن به عنوان مدیر',
      targetLabel: target.title, createdAt: new Date().toISOString(), severity: 'warning',
    });
  }

  async getMessagesPage(
    conversationId: UUID,
    limit: number,
    beforeMessageId?: UUID,
  ): Promise<PaginatedResult<Message>> {
    memberConv(conversationId);
    const list = memoryStore.messagesByConv[conversationId] ?? [];
    const endIdx = beforeMessageId
      ? Math.max(0, list.findIndex((m) => m.id === beforeMessageId))
      : list.length;
    const startIdx = Math.max(0, endIdx - limit);
    const pinnedId = memoryStore.conversations.find((c) => c.id === conversationId)?.pinnedMessageId;
    const cursors = memoryStore.readCursors?.[conversationId] ?? {};
    const items = clone(list.slice(startIdx, endIdx)).map((m) => {
      const readBy = Object.entries(cursors)
        .filter(([uid, at]) => uid !== m.senderId && at >= m.createdAt)
        .map(([uid]) => uid);
      return { ...m, isPinned: m.id === pinnedId, status: readBy.length ? ('read' as const) : ('sent' as const), readBy };
    });
    return {
      items,
      total: list.length,
      hasMore: startIdx > 0,
      nextCursor: items[0]?.id,
    };
  }

  async createConversation(conversation: Conversation): Promise<Conversation> {
    const me = actor();
    const { type } = conversation;
    const category = conversation.groupCategory ?? conversation.channelCategory ?? '';
    if (type !== 'direct' && !getCreatableCategories(me, type).includes(category)) deny();
    if (!conversation.members.some((m) => m.userId === me.id)) deny();
    if (conversation.schoolId !== me.schoolId) deny();

    if (type === 'direct') {
      const peerMember = conversation.members.find((m) => m.userId !== me.id);
      const peer = memoryStore.users.find((u) => u.id === peerMember?.userId);
      if (conversation.members.length !== 2 || !peer) throw new Error('کاربر مقابل یافت نشد.');
      const existing = memoryStore.conversations.find(
        (c) => c.type === 'direct' && c.members.length === 2 &&
          c.members.some((m) => m.userId === me.id) && c.members.some((m) => m.userId === peer.id),
      );
      if (existing) return view(existing, me.id);
      const denial = directMessageDenial(me, peer);
      if (denial) throw new Error(denial);
    }

    const stored = clone(conversation);
    if (type === 'channel') {
      // School channels reach every account of the school; only the creator is a manager.
      for (const u of memoryStore.users) {
        if (u.schoolId === me.schoolId && !stored.members.some((m) => m.userId === u.id)) stored.members.push(toMember(u));
      }
    }
    memoryStore.conversations.unshift(stored);
    return view(stored, me.id);
  }

  async saveMessage(message: Message): Promise<Message> {
    const { me, can } = memberConv(message.conversationId);
    if (message.senderId !== me.id || !can('send_message')) deny();
    if (message.poll && !can('create_poll')) deny();
    if (message.text.length > MAX_MESSAGE_LENGTH) throw new Error('پیام بیش از حد طولانی است.');
    if (!message.text.trim() && !message.attachments?.length && !message.poll) throw new Error('پیام خالی است.');
    const maxBytes = memoryStore.schoolSettings.maxAttachmentSizeMb * 1024 * 1024;
    if (message.attachments?.some((a) => a.sizeBytes > maxBytes)) throw new Error('حجم پیوست بیش از حد مجاز مدرسه است.');
    const list = memoryStore.messagesByConv[message.conversationId] ?? [];
    if (message.replyTo && !list.some((m) => m.id === message.replyTo?.messageId)) {
      throw new Error('پیامی که به آن پاسخ می‌دهید دیگر وجود ندارد.');
    }
    // Sender identity is always derived from the stored account, never trusted from the client copy.
    const stored: Message = {
      ...clone(message),
      senderName: me.displayName,
      senderRole: me.roleStatus === 'approved' ? me.role : 'student',
    };
    list.push(stored);
    memoryStore.messagesByConv[message.conversationId] = list;

    const conv = memoryStore.conversations.find((c) => c.id === message.conversationId);
    if (conv) {
      conv.lastMessagePreview = previewOf(message);
      conv.lastMessageAt = message.createdAt;
      for (const m of conv.members) {
        if (m.userId === message.senderId) continue;
        const counts = (memoryStore.unread[m.userId] ??= {});
        counts[conv.id] = (counts[conv.id] ?? 0) + 1;
        if (memoryStore.muted[m.userId]?.includes(conv.id)) continue;
        const route = conv.type === 'direct' ? 'chats' : conv.type === 'group' ? 'groups' : 'channels';
        memoryStore.notifications.unshift({
          id: createUuid(), recipientId: m.userId, kind: conv.type === 'channel' ? 'announcement' : 'message', isRead: false,
          title: conv.type === 'direct' ? message.senderName : conv.title,
          body: conv.type === 'channel' ? 'اطلاعیه جدید' : 'پیام جدید', createdAt: message.createdAt, targetRoute: `/app/${route}?id=${conv.id}`,
        });
      }
    }
    return clone(stored);
  }

  async updateMessage(conversationId: UUID, messageId: UUID, text: string): Promise<Message> {
    const list = memoryStore.messagesByConv[conversationId] ?? [];
    const msg = list.find((m) => m.id === messageId);
    if (!msg) throw new Error('پیام یافت نشد.');
    const { me, conv, can } = memberConv(conversationId);
    if (conv.type === 'channel' ? !can('edit_channel_post') : msg.senderId !== me.id) deny();
    if (msg.poll) throw new Error('نظرسنجی قابل ویرایش نیست.');
    if (!text.trim()) throw new Error('متن پیام نمی‌تواند خالی باشد.');
    if (text.length > MAX_MESSAGE_LENGTH) throw new Error('پیام بیش از حد طولانی است.');
    msg.text = text;
    msg.editedAt = new Date().toISOString();
    refreshPreview(conv);
    return clone(msg);
  }

  async deleteMessage(conversationId: UUID, messageId: UUID): Promise<void> {
    const list = memoryStore.messagesByConv[conversationId] ?? [];
    const { me, conv, can } = memberConv(conversationId);
    const own = list.some((m) => m.id === messageId && m.senderId === me.id);
    const moderator =
      conv.type === 'channel' ? can('delete_channel_post') : conv.type === 'group' && can('manage_conversation_members');
    if (!own && !moderator) deny();
    memoryStore.messagesByConv[conversationId] = list.filter((m) => m.id !== messageId);
    if (conv.pinnedMessageId === messageId) conv.pinnedMessageId = undefined;
    refreshPreview(conv);
  }

  async votePoll(conversationId: UUID, messageId: UUID, optionId: UUID): Promise<Message> {
    const { me } = memberConv(conversationId);
    const msg = memoryStore.messagesByConv[conversationId]?.find((m) => m.id === messageId);
    const poll = msg?.poll;
    if (!msg || !poll || poll.isClosed) return deny();
    const had = poll.options.some((o) => o.id === optionId && o.voterIds.includes(me.id));
    for (const o of poll.options) {
      if (o.id !== optionId && poll.allowMultiple) continue;
      o.voterIds = o.voterIds.filter((id) => id !== me.id);
      if (o.id === optionId && !had) o.voterIds.push(me.id);
    }
    return clone(msg);
  }

  async updateConversation(
    conversationId: UUID,
    patch: Partial<Conversation>,
  ): Promise<Conversation> {
    const idx = memoryStore.conversations.findIndex((c) => c.id === conversationId);
    if (idx === -1) throw new Error('گفتگو یافت نشد.');
    const { conv, can } = memberConv(conversationId);
    const needed: Partial<Record<keyof Conversation, PermissionAction>> = {
      title: 'manage_conversation_info',
      description: 'manage_conversation_info',
      avatarColor: 'manage_conversation_info',
      avatarUrl: 'manage_conversation_info',
      pinnedMessageId: 'pin_message',
      groupStatus: 'temporarily_close_group',
      restrictStudentMessages: 'restrict_group_sending',
      muteStudents: 'mute_students',
      members: 'manage_conversation_members',
      assignedManagerIds: 'manage_conversation_members',
    };
    if (patch.isMutedByMe !== undefined) {
      const me = actor();
      const others = (memoryStore.muted[me.id] ?? []).filter((id) => id !== conversationId);
      memoryStore.muted[me.id] = patch.isMutedByMe ? [...others, conversationId] : others;
      delete patch.isMutedByMe;
    }
    for (const key of Object.keys(patch) as (keyof Conversation)[]) {
      if (key === 'isMutedByMe' || (key === 'pinnedMessageId' && conv.type === 'direct')) continue;
      const action = needed[key];
      if (!action || !can(action)) deny();
    }
    const updated: Conversation = {
      ...memoryStore.conversations[idx]!,
      ...patch,
      id: conversationId,
    };
    memoryStore.conversations[idx] = updated;
    return view(updated, actor().id);
  }

  async listNotifications(userId: UUID): Promise<NotificationItem[]> {
    if (actor().id !== userId) deny();
    return clone(memoryStore.notifications.filter((n) => n.recipientId === userId));
  }
}

export class MockAdminRepository implements IAdminRepository {
  async listPendingRoleRequests(schoolId: UUID): Promise<PendingRoleRequest[]> {
    if (!hasPermission(actor(), 'approve_pending_roles')) return [];
    return clone(memoryStore.pendingRequests.filter((r) => r.schoolId === schoolId));
  }

  async resolveRoleRequest(requestId: UUID, decision: 'approved' | 'rejected'): Promise<void> {
    requireAdmin('approve_pending_roles');
    const req = memoryStore.pendingRequests.find((r) => r.id === requestId);
    if (!req || req.status !== 'pending') return;
    req.status = decision;
    const approver = actor();

    const user = memoryStore.users.find((u) => u.id === req.userId);
    if (user) {
      user.roleStatus = decision;
      pushNotification(user.id, {
        kind: 'role',
        title: decision === 'approved' ? 'نقش شما تایید شد' : 'درخواست نقش رد شد',
        body: decision === 'approved'
          ? `اکنون با نقش «${ROLE_META_MAP[user.role].labelFa}» به امکانات مربوط دسترسی دارید.`
          : 'مدیریت مدرسه درخواست نقش شما را رد کرد؛ با دسترسی دانش‌آموز ادامه می‌دهید.',
      });
    }

    memoryStore.auditLogs.unshift({
      id: createUuid(),
      actorName: approver.displayName,
      actorRole: approver.role,
      actionLabel: decision === 'approved' ? 'تایید درخواست نقش' : 'رد درخواست نقش',
      targetLabel: req.displayName,
      createdAt: new Date().toISOString(),
      severity: decision === 'approved' ? 'info' : 'warning',
    });
  }

  async listModerationReports(_schoolId: UUID): Promise<ModerationReport[]> {
    if (!hasPermission(actor(), 'manage_moderation_reports')) return [];
    return clone(memoryStore.reports);
  }

  async resolveModerationReport(
    reportId: UUID,
    status: 'resolved' | 'dismissed',
  ): Promise<void> {
    requireAdmin('manage_moderation_reports');
    const report = memoryStore.reports.find((r) => r.id === reportId);
    if (report) report.status = status;
  }

  async listAuditLogs(_schoolId: UUID): Promise<AuditLogEntry[]> {
    if (!hasPermission(actor(), 'view_audit_logs')) return [];
    return clone(memoryStore.auditLogs);
  }

  async getSchoolSettings(_schoolId: UUID): Promise<SchoolSettings> {
    requireAdmin('view_admin_dashboard');
    return clone(memoryStore.schoolSettings);
  }

  async updateSchoolSettings(settings: SchoolSettings): Promise<SchoolSettings> {
    requireAdmin('manage_school_settings');
    memoryStore.schoolSettings = clone(settings);
    return clone(settings);
  }
}

/** Counts shown in the Mock tools panel. */
export function getMockStoreStats(): { users: number; conversations: number; messages: number; kilobytes: number } {
  const messages = Object.values(memoryStore.messagesByConv).reduce((n, list) => n + list.length, 0);
  return {
    users: memoryStore.users.length,
    conversations: memoryStore.conversations.length,
    messages,
    kilobytes: Math.round(JSON.stringify(memoryStore).length / 1024),
  };
}

/** MOCK ONLY: wipes the local database (the seeded admin account is restored on reload) and reloads the app. */
export function resetMockData(): void {
  storageService.removeItem(DB_KEY);
  storageService.removeItem(`${DB_KEY}_backup`);
  storageService.removeItem(SESSION_STORAGE_KEY);
  window.location.hash = '#/auth/login';
  window.location.reload();
}

export const repositories: {
  schools: ISchoolRepository;
  auth: MockAuthRepository;
  users: IUserRepository;
  messaging: IMessagingRepository;
  admin: IAdminRepository;
  education: IEducationRepository;
} = {
  schools: new MockSchoolRepository(),
  auth: persisted(new MockAuthRepository()),
  users: persisted(new MockUserRepository()),
  messaging: persisted(new MockMessagingRepository()),
  admin: persisted(new MockAdminRepository()),
  education: new MockEducationRepository(),
};
