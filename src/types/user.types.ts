import type { ISODateString, UUID } from './common.types';

export type UserRole =
  | 'student'
  | 'teacher'
  | 'principal'
  | 'student_affairs_deputy'
  | 'education_deputy';

export type RoleApprovalStatus = 'approved' | 'pending' | 'rejected';

export interface UserPrivacySettings {
  showOnlineStatus: boolean;
  showLastSeen: boolean;
  allowDirectMessagesFrom: 'everyone_in_school' | 'contacts_and_staff' | 'staff_only';
  showClassInfo: boolean;
}

/**
 * Public-safe user profile model.
 * National ID and credentials are NEVER stored on this object or in browser LocalStorage.
 */
export interface UserProfile {
  id: UUID;
  username: string;
  displayName: string;
  avatarUrl?: string;
  avatarColor: string;
  role: UserRole;
  roleStatus: RoleApprovalStatus;
  schoolId: UUID;
  schoolName: string;
  gradeLevel?: string;
  className?: string;
  subject?: string;
  bio: string;
  joinDate: ISODateString;
  isOnline: boolean;
  lastSeenText: string;
  privacy: UserPrivacySettings;
  /** `false` only for freshly registered accounts that still have to finish the initial profile step. */
  profileCompleted?: boolean;
}

export interface AuthSession {
  sessionId: UUID;
  user: UserProfile;
  isMockSession: boolean;
  issuedAt: ISODateString;
}

export interface RegistrationPayload {
  role: UserRole;
  schoolId: UUID;
  username: string;
  nationalId: string; // Collected for future backend verification only; never persisted locally
  email: string;
  phoneNumber: string; // Collected without SMS verification in this phase
  emailOtpCode: string;
  password: string;
  /** Optional at registration; collected during initial profile completion (defaults to the username). */
  displayName?: string;
  gradeLevel?: string;
  className?: string;
  subject?: string;
  bio?: string;
}

/** Masked contact data of the signed-in account. Full email/phone never leave the (mock) account store. */
export interface AccountContactInfo {
  emailMasked: string;
  phoneMasked: string;
  emailVerified: boolean;
}

export type OtpPurpose = 'register' | 'recovery';

export interface OtpSendResult {
  sent: boolean;
  /** Seconds until another code may be requested. */
  retryAfterSeconds: number;
  /** MOCK ONLY: the code is shown on screen because no email service exists. Absent with a real backend. */
  demoCodeHint?: string;
}

export interface PendingRoleRequest {
  id: UUID;
  userId: UUID;
  displayName: string;
  username: string;
  requestedRole: UserRole;
  schoolId: UUID;
  schoolName: string;
  subjectOrDepartment?: string;
  submittedAt: ISODateString;
  status: RoleApprovalStatus;
}
