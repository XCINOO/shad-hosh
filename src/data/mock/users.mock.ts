import type { PendingRoleRequest, UserProfile } from '@/types/user.types';

/** Single owner account. Its password is stored only as a salted PBKDF2 hash (see ADMIN_VERIFIER). */
export const ADMIN_USER_ID = '0f2a1001-7b4c-4c32-9a10-000000000001';

/** PBKDF2-SHA256, 100000 iterations, salt = ADMIN_USER_ID. Regenerate with scripts/make-admin-verifier.mjs. */
export const ADMIN_VERIFIER = '65ce03add63076484aaf57395bb4e4756343232fe841848d52efc31f0191bd90';

export const MOCK_USERS: UserProfile[] = [
  {
    id: ADMIN_USER_ID,
    username: 'admin',
    displayName: 'مدیر سیستم',
    avatarColor: '#4c1d95',
    role: 'principal',
    roleStatus: 'approved',
    schoolId: 'school-garous-01',
    schoolName: 'مدرسه دانش‌افزای گروس',
    bio: '',
    joinDate: '2026-12-13T00:00:00.000Z',
    isOnline: true,
    lastSeenText: 'آنلاین',
    privacy: {
      showOnlineStatus: true,
      showLastSeen: true,
      allowDirectMessagesFrom: 'everyone_in_school',
      showClassInfo: true,
    },
  },
];

export const MOCK_PENDING_ROLE_REQUESTS: PendingRoleRequest[] = [];
