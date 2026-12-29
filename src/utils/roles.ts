import type { RoleApprovalStatus, UserRole } from '@/types/user.types';

export interface RoleMeta {
  role: UserRole;
  labelFa: string;
  descriptionFa: string;
  requiresApproval: boolean;
  badgeTone: 'brand' | 'info' | 'success' | 'warning' | 'neutral';
}

export const ROLE_META_MAP: Record<UserRole, RoleMeta> = {
  student: {
    role: 'student',
    labelFa: 'دانش‌آموز',
    descriptionFa: 'دسترسی به گروه‌های درسی، کانال‌های مدرسه و گفتگوهای مجاز',
    requiresApproval: false,
    badgeTone: 'neutral',
  },
  teacher: {
    role: 'teacher',
    labelFa: 'دبیر / آموزگار',
    descriptionFa: 'مدیریت گروه‌ها و کانال‌های درسی واگذارشده پس از تایید مدیریت',
    requiresApproval: true,
    badgeTone: 'info',
  },
  education_deputy: {
    role: 'education_deputy',
    labelFa: 'معاون آموزشی',
    descriptionFa: 'مدیریت گروه‌ها و کانال‌های آموزشی و برنامه‌های امتحانی واگذارشده',
    requiresApproval: true,
    badgeTone: 'brand',
  },
  student_affairs_deputy: {
    role: 'student_affairs_deputy',
    labelFa: 'معاون پرورشی / امور دانش‌آموزی',
    descriptionFa: 'مدیریت امور دانش‌آموزی، انضباطی و کانال‌های مرتبط پس از تایید',
    requiresApproval: true,
    badgeTone: 'warning',
  },
  principal: {
    role: 'principal',
    labelFa: 'مدیر مدرسه',
    descriptionFa: 'دسترسی کامل به مدیریت مدرسه، تایید نقش‌ها، گروه‌ها و کانال‌ها',
    requiresApproval: true,
    badgeTone: 'success',
  },
};

/** Legacy role identifiers still found in older stored data / API payloads -> canonical identifier. */
const LEGACY_ROLE_ALIASES: Record<string, UserRole> = { academic_deputy: 'education_deputy' };

/** Maps a legacy role identifier to the canonical one; any other value is returned unchanged. */
export function normalizeRole<T>(role: T): T | UserRole {
  return typeof role === 'string' && Object.hasOwn(LEGACY_ROLE_ALIASES, role) ? LEGACY_ROLE_ALIASES[role]! : role;
}

const ROLE_KEYS = new Set(['role', 'senderRole', 'actorRole', 'requestedRole']);
/** In-place migration of legacy role identifiers anywhere in persisted data. */
export function migrateLegacyRoles<T>(value: T): T {
  if (Array.isArray(value)) value.forEach(migrateLegacyRoles);
  else if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    for (const k of Object.keys(o)) {
      if (ROLE_KEYS.has(k)) o[k] = normalizeRole(o[k]);
      else migrateLegacyRoles(o[k]);
    }
  }
  return value;
}

export function getRoleLabelFa(role: UserRole): string {
  return ROLE_META_MAP[role].labelFa;
}

export function getRoleStatusLabelFa(status: RoleApprovalStatus): string {
  switch (status) {
    case 'approved':
      return 'تاییدشده';
    case 'pending':
      return 'در انتظار تایید مدیریت';
    case 'rejected':
      return 'ردشده';
  }
}
