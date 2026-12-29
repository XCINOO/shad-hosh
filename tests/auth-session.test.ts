import './_helpers';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { checkSession } = await import('../src/app/providers/AuthProvider');
const { ApiError } = await import('../src/services/api/apiClient');
const { repositories: mock } = await import('../src/data/repositories/mockRepositories');
type Auth = Parameters<typeof checkSession>[0];

const session = { sessionId: 's', user: { id: 'u1' }, isMockSession: false, issuedAt: '' } as never;
const apiAuth = (hydrate: () => Promise<unknown>): Auth => ({ ...mock.auth, getActiveSession: () => null, hydrateSession: hydrate } as unknown as Auth);

test('mock mode restores the stored session synchronously (and null when logged out)', async () => {
  assert.deepEqual(await checkSession(mock.auth, 'mock'), { kind: 'session', session: null });
  const { user } = await mock.auth.loginWithCredentials('admin', 'admin');
  const restored = await checkSession(mock.auth, 'mock');
  assert.equal(restored.kind === 'session' && restored.session?.user.id, user.id);
  mock.auth.logout();
  assert.deepEqual(await checkSession(mock.auth, 'mock'), { kind: 'session', session: null });
});

test('api mode: valid session / expired session (null)', async () => {
  assert.deepEqual(await checkSession(apiAuth(async () => session), 'api'), { kind: 'session', session });
  assert.deepEqual(await checkSession(apiAuth(async () => null), 'api'), { kind: 'session', session: null });
});

test('api mode: temporary network/server failures do NOT log the user out', async () => {
  for (const err of [new ApiError('offline', 0, undefined, 'network'), new ApiError('slow', 0, undefined, 'timeout'), new ApiError('down', 503), new ApiError('busy', 429)]) {
    const result = await checkSession(apiAuth(async () => { throw err; }), 'api');
    assert.equal(result.kind, 'unavailable', `${err.kind}/${err.status} must be "unavailable"`);
  }
});

test('api mode: invalid session answers (malformed body, 403, config) are treated as unauthenticated', async () => {
  for (const err of [new ApiError('bad', 200, undefined, 'parse'), new ApiError('forbidden', 403), new ApiError('cfg', 0, undefined, 'config'), new Error('x')]) {
    assert.deepEqual(await checkSession(apiAuth(async () => { throw err; }), 'api'), { kind: 'session', session: null });
  }
});
