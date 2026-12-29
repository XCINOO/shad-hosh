import type { PermissionAction, PermissionCheckContext } from '@/types/permission.types';
import type { UserProfile } from '@/types/user.types';

/**
 * Centralized role-based & resource-level permission checker.
 * NOTE: UI permissions improve UX only; authoritative authorization
 * MUST be enforced on the future backend server.
 */
export function hasPermission(
  user: UserProfile | null | undefined,
  action: PermissionAction,
  context: PermissionCheckContext = {},
): boolean {
  if (!user) return false;

  const isApproved = user.roleStatus === 'approved';
  const effectiveRole = isApproved ? user.role : 'student';

  // Closed groups block new messages for everyone except lifecycle reopen by authorized managers
  if (action === 'send_message' && context.groupStatus && context.groupStatus !== 'active') {
    return false;
  }

  // Muted member cannot send messages
  if (action === 'send_message' && context.isMemberMuted) {
    return false;
  }

  // AI teacher / analytics actions (resource-level scoping lives in the analytics repository)
  switch (action) {
    case 'use_ai_teacher':
      return user.roleStatus !== 'rejected';
    case 'view_own_progress':
      return user.role === 'student' && isApproved;
    case 'view_assigned_analytics':
      return user.role === 'teacher' && isApproved;
    case 'view_school_analytics':
      return isApproved && (user.role === 'principal' || user.role === 'education_deputy');
    default:
      break;
  }

  // School Principal has full management access across all school modules, groups, and channels
  if (effectiveRole === 'principal') {
    return true;
  }

  const isAssignedManager =
    Boolean(context.assignedManagerIds?.includes(user.id)) || false;

  switch (action) {
    case 'view_admin_dashboard':
    case 'manage_moderation_reports':
      return effectiveRole === 'education_deputy' || effectiveRole === 'student_affairs_deputy';

    case 'approve_pending_roles':
    case 'manage_users':
    case 'manage_school_settings':
    case 'view_audit_logs':
    case 'manage_all_groups':
    case 'manage_all_channels':
    case 'revoke_admin_permissions':
      return false; // Principal only

    case 'manage_conversation_info':
    case 'manage_conversation_members':
    case 'assign_conversation_admins':
    case 'publish_channel_post':
    case 'edit_channel_post':
    case 'delete_channel_post':
    case 'create_poll':
    case 'pin_message':
    case 'mute_students':
    case 'restrict_group_sending':
    case 'temporarily_close_group':
    case 'permanently_close_group':
      if (effectiveRole === 'teacher') {
        return isAssignedManager;
      }
      if (effectiveRole === 'education_deputy') {
        const isEducationalScope =
          context.groupCategory === 'class' ||
          context.groupCategory === 'subject' ||
          context.channelCategory === 'academic_announcements' ||
          context.channelCategory === 'exam_schedules';
        return isAssignedManager || isEducationalScope;
      }
      if (effectiveRole === 'student_affairs_deputy') {
        const isAffairsScope =
          context.groupCategory === 'community' ||
          context.channelCategory === 'student_affairs' ||
          context.channelCategory === 'school_news';
        return isAssignedManager || isAffairsScope;
      }
      return false;

    // ---- Phase 4: educational core ----
    // Every approved school member may open the education section; repositories
    // still scope rows to the classes the actor belongs to or teaches.
    case 'access_education':
      return isApproved;

    case 'view_gradebook':
      // Teachers see their own classes (repository enforces the class scope);
      // principals and the education deputy oversee the whole school.
      return (
        effectiveRole === 'teacher' ||
        effectiveRole === 'education_deputy' ||
        effectiveRole === 'student_affairs_deputy'
      );

    case 'manage_class':
    case 'create_assignment':
    case 'grade_submission':
    case 'create_exam':
    case 'grade_exam':
    case 'manage_resources':
    case 'manage_schedule':
      // Class-scoped management: the education deputy oversees all classes;
      // a teacher must actually teach the target class (context.isClassTeacher).
      if (effectiveRole === 'education_deputy') return true;
      if (effectiveRole === 'teacher') return Boolean(context.isClassTeacher);
      return false;

    case 'send_message': {
      if (context.conversationType === 'channel') {
        return hasPermission(user, 'publish_channel_post', context);
      }
      if (
        context.conversationType === 'group' &&
        context.restrictStudentMessages &&
        effectiveRole === 'student'
      ) {
        return false;
      }
      return true;
    }

    default:
      return false;
  }
}

export function canAccessAdminSection(user: UserProfile | null | undefined): boolean {
  return hasPermission(user, 'view_admin_dashboard');
}

/** Whether the «تحلیل عملکرد» / «پیشرفت من» section should be offered (data scope is enforced by the repository). */
export function canAccessAnalyticsSection(user: UserProfile | null | undefined): boolean {
  if (!user || user.roleStatus !== 'approved') return false;
  return (
    hasPermission(user, 'view_own_progress') ||
    hasPermission(user, 'view_assigned_analytics') ||
    hasPermission(user, 'view_school_analytics') ||
    user.role === 'student_affairs_deputy'
  );
}

/** Categories an approved user may open a new group or channel in (empty = not allowed). */
export function getCreatableCategories(
  user: UserProfile | null | undefined,
  type: 'group' | 'channel',
): string[] {
  if (!user || user.roleStatus !== 'approved') return [];
  const groups = type === 'group';
  switch (user.role) {
    case 'principal':
      return groups
        ? ['class', 'subject', 'teachers', 'community']
        : ['school_announcements', 'academic_announcements', 'exam_schedules', 'student_affairs', 'school_news'];
    case 'education_deputy':
      return groups ? ['class', 'subject'] : ['academic_announcements', 'exam_schedules'];
    case 'student_affairs_deputy':
      return groups ? ['community'] : ['student_affairs', 'school_news'];
    case 'teacher':
      return groups ? ['class', 'subject'] : [];
    default:
      return [];
  }
}
