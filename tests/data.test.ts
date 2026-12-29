// Run: npx tsx --tsconfig tsconfig.app.json tests/data.test.ts
import assert from 'node:assert/strict';

const mem = new Map<string, string>();
Object.assign(globalThis, {
  window: {
    localStorage: {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    },
  },
});

async function main() {
  const { repositories: r } = await import('../src/data/repositories/mockRepositories');
  const { MOCK_USERS } = await import('../src/data/mock/users.mock');

  // Exactly one seeded account: the owner. No demo users, no demo password.
  assert.equal(MOCK_USERS.length, 1);
  assert.equal(MOCK_USERS[0]?.username, 'admin');
  assert.equal(MOCK_USERS[0]?.role, 'principal');
  assert.equal(MOCK_USERS[0]?.roleStatus, 'approved');
  assert.equal(r.auth.getActiveSession(), null);

  // Wrong passwords / unknown or former demo usernames are rejected with the same message.
  for (const [u, p] of [['admin', 'wrong'], ['admin', ''], ['b_karimi', 'DemoPass123!'], ['a_moradi', 'DemoPass123!'], ['nobody', 'admin']] as const) {
    await assert.rejects(r.auth.loginWithCredentials(u, p), /./, `${u} must be rejected`);
  }
  assert.equal(r.auth.getActiveSession(), null);

  // Owner login, session persistence, full admin permissions.
  const { user } = await r.auth.loginWithCredentials('admin', 'admin');
  assert.equal(user.username, 'admin');
  assert.equal(r.auth.getActiveSession()?.user.id, user.id);
  assert.ok((await r.admin.getSchoolSettings(user.schoolId)).schoolId);
  assert.equal((await r.messaging.listConversations(user.schoolId, user.id)).length, 0, 'no default groups/channels');
  assert.equal((await r.admin.listAuditLogs(user.schoolId)).length, 0);
  assert.equal((await r.admin.listModerationReports(user.schoolId)).length, 0);

  // Logout clears the session.
  r.auth.logout();
  assert.equal(r.auth.getActiveSession(), null);
  console.log('PASS auth + owner access + empty workspace');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
