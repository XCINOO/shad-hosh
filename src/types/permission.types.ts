import type { ISODateString, UUID } from './common.types';
import type { UserRole } from './user.types';

export type PermissionAction =
  | 'view_admin_dashboard'
  | 'approve_pending_roles'
  | 'manage_users'
  | 'manage_school_settings'
  | 'view_audit_logs'
  | 'manage_moderation_reports'
  | 'manage_all_groups'
  | 'manage_all_channels'
  | 'revoke_admin_permissions'
  | 'manage_conversation_info'
  | 'manage_conversation_members'
  | 'assign_conversation_admins'
  | 'send_message'
  | 'publish_channel_post'
  | 'edit_channel_post'
  | 'delete_channel_post'
  | 'create_poll'
  | 'pin_message'
  | 'mute_students'
  | 'restrict_group_sending'
  | 'temporarily_close_group'
  | 'permanently_close_group'
  | 'use_ai_teacher'
  | 'view_own_progress'
  | 'view_assigned_analytics'
  | 'view_school_analytics'
  // Phase 4 — educational core
  | 'access_education'
  | 'manage_class'
  | 'create_assignment'
  | 'grade_submission'
  | 'create_exam'
  | 'grade_exam'
  | 'manage_resources'
  | 'manage_schedule'
  | 'view_gradebook';

export interface PermissionCheckContext {
  conversationId?: UUID;
  conversationType?: 'direct' | 'group' | 'channel';
  groupCategory?: 'class' | 'subject' | 'teachers' | 'community';
  channelCategory?:
    | 'school_announcements'
    | 'academic_announcements'
    | 'exam_schedules'
    | 'student_affairs'
    | 'school_news';
  assignedManagerIds?: UUID[];
  groupStatus?: 'active' | 'temporarily_closed' | 'permanently_closed';
  restrictStudentMessages?: boolean;
  isMemberMuted?: boolean;
  /** Phase 4: class-scoped checks. `isClassTeacher` = actor teaches this class. */
  classId?: string;
  isClassTeacher?: boolean;
}

export interface ModerationReport {
  id: UUID;
  reporterName: string;
  targetName: string;
  conversationTitle: string;
  reason: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: ISODateString;
}

export interface AuditLogEntry {
  id: UUID;
  actorName: string;
  actorRole: UserRole;
  actionLabel: string;
  targetLabel: string;
  createdAt: ISODateString;
  severity: 'info' | 'warning' | 'critical';
}

export interface SchoolSettings {
  schoolId: UUID;
  schoolName: string;
  allowStudentDirectMessages: boolean;
  requirePrincipalApprovalForStaff: boolean;
  enablePublicSchoolChannels: boolean;
  maxAttachmentSizeMb: number;
}
