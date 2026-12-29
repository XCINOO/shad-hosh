import type {
  AuditLogEntry,
  ModerationReport,
  SchoolSettings,
} from '@/types/permission.types';

export const MOCK_MODERATION_REPORTS: ModerationReport[] = [];

export const MOCK_AUDIT_LOGS: AuditLogEntry[] = [];

export const MOCK_SCHOOL_SETTINGS: SchoolSettings = {
  schoolId: 'school-garous-01',
  schoolName: 'مدرسه دانش‌افزای گروس',
  allowStudentDirectMessages: true,
  requirePrincipalApprovalForStaff: true,
  enablePublicSchoolChannels: true,
  maxAttachmentSizeMb: 25,
};
