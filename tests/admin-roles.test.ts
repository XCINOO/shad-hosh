import { mem } from './_helpers';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { UserProfile, UserRole, RoleApprovalStatus } from '../src/types/user.types';
import type { PermissionAction } from '../src/types/permission.types';

const { ADMIN_USER_ID, ADMIN_VERIFIER, MOCK_USERS } = await import('../src/data/mock/users.mock');
const { repositories: r } = await import('../src/data/repositories/mockRepositories');
const { hasPermission, canAccessAdminSection, getCreatableCategories } = await import('../src/permissions/permissionChecker');

test('administrator account is preserved exactly (id, username, role, verifier)', async () => {
  assert.equal(ADMIN_USER_ID, '0f2a1001-7b4c-4c32-9a10-000000000001');
  assert.equal(ADMIN_VERIFIER, '65ce03add63076484aaf57395bb4e4756343232fe841848d52efc31f0191bd90');
  const admin = MOCK_USERS.find((u) => u.id === ADMIN_USER_ID);
  assert.ok(admin);
  assert.equal(admin.username, 'admin');
  assert.equal(admin.role, 'principal');
  assert.equal(admin.roleStatus, 'approved');
  assert.equal(admin.schoolId, 'school-garous-01');
  const { user } = await r.auth.loginWithCredentials('admin', 'admin');
  assert.equal(user.id, ADMIN_USER_ID);
  assert.ok(canAccessAdminSection(user));
  await r.messaging.markAllNotificationsRead(); // any persisted write
  assert.ok(mem.get('shadhosh_v1_app_db_v2')?.includes(ADMIN_VERIFIER), 'persisted store keeps the original verifier');
  r.auth.logout();
});

const mk = (role: UserRole, roleStatus: RoleApprovalStatus = 'approved', id = `${role}-1`): UserProfile =>
  ({ id, username: id, displayName: id, avatarColor: '#000', role, roleStatus, schoolId: 's', schoolName: 's', bio: '', joinDate: '', isOnline: false, lastSeenText: '',
    privacy: { showOnlineStatus: true, showLastSeen: true, allowDirectMessagesFrom: 'everyone_in_school', showClassInfo: true } } as UserProfile);

const ROLES: UserRole[] = ['student', 'teacher', 'principal', 'student_affairs_deputy', 'education_deputy'];

test('admin-level actions per role (approved accounts)', () => {
  const expectations: Record<PermissionAction & string, boolean[]> = {
    // order: student, teacher, principal, student_affairs_deputy, education_deputy
    view_admin_dashboard: [false, false, true, true, true],
    manage_moderation_reports: [false, false, true, true, true],
    approve_pending_roles: [false, false, true, false, false],
    manage_users: [false, false, true, false, false],
    manage_school_settings: [false, false, true, false, false],
    view_audit_logs: [false, false, true, false, false],
    manage_all_groups: [false, false, true, false, false],
  } as never;
  for (const [action, want] of Object.entries(expectations)) {
    assert.deepEqual(ROLES.map((role) => hasPermission(mk(role), action as PermissionAction)), want, action);
  }
});

test('scoped moderation: deputies only in their scope, teachers only when assigned', () => {
  const teacher = mk('teacher');
  assert.equal(hasPermission(teacher, 'pin_message', { groupCategory: 'class' }), false);
  assert.equal(hasPermission(teacher, 'pin_message', { groupCategory: 'class', assignedManagerIds: [teacher.id] }), true);
  assert.equal(hasPermission(mk('education_deputy'), 'mute_students', { groupCategory: 'class' }), true);
  assert.equal(hasPermission(mk('education_deputy'), 'mute_students', { groupCategory: 'community' }), false);
  assert.equal(hasPermission(mk('student_affairs_deputy'), 'mute_students', { groupCategory: 'community' }), true);
  assert.equal(hasPermission(mk('student_affairs_deputy'), 'mute_students', { groupCategory: 'class' }), false);
  assert.equal(hasPermission(mk('student'), 'send_message', { conversationType: 'channel' }), false);
  assert.equal(hasPermission(mk('student'), 'send_message', { conversationType: 'group', restrictStudentMessages: true }), false);
  assert.equal(hasPermission(mk('principal'), 'send_message', { groupStatus: 'temporarily_closed' }), false, 'closed group blocks everyone');
});

test('pending/rejected roles fall back to student powers; null user has none', () => {
  for (const role of ROLES) {
    for (const status of ['pending', 'rejected'] as const) {
      const u = mk(role, status);
      assert.equal(canAccessAdminSection(u), false, `${role}/${status}`);
      assert.deepEqual(getCreatableCategories(u, 'group'), []);
    }
  }
  assert.equal(hasPermission(null, 'send_message'), false);
});

test('legacy role id academic_deputy is normalized to education_deputy', async () => {
  const { normalizeRole, migrateLegacyRoles } = await import('../src/utils/roles');
  assert.equal(normalizeRole('academic_deputy'), 'education_deputy');
  assert.equal(normalizeRole('principal'), 'principal');
  assert.equal(normalizeRole('toString'), 'toString');
  const data = { users: [{ role: 'academic_deputy', name: 'academic_deputy' }], log: [{ actorRole: 'academic_deputy' }], req: { requestedRole: 'academic_deputy' } };
  migrateLegacyRoles(data);
  assert.deepEqual(data, { users: [{ role: 'education_deputy', name: 'academic_deputy' }], log: [{ actorRole: 'education_deputy' }], req: { requestedRole: 'education_deputy' } });
});
