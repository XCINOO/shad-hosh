import './_helpers';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFetchStub, jsonResponse } from './_fetchStub';

const { FetchApiClient, ApiError, isTransientApiError } = await import('../src/services/api/apiClient');
const { resolveBackendMode } = await import('../src/config/app.config');
const index = await import('../src/data/repositories/index');
const { apiRepositories, setApiRepositoryClient } = await import('../src/data/repositories/apiRepositories');
const { repositories: mockRepositories } = await import('../src/data/repositories/mockRepositories');

const BASE = 'https://api.example.test';
const USER = { id: 'u1', username: 'stu', role: 'student', roleStatus: 'approved', schoolId: 's1' };

function useStub(responder: Parameters<typeof createFetchStub>[0]) {
  const stub = createFetchStub(responder);
  setApiRepositoryClient(new FetchApiClient({ baseUrl: BASE, fetchImpl: stub.fetchImpl }));
  return stub;
}

test('backend mode parsing defaults to mock for anything except "api"', () => {
  assert.equal(resolveBackendMode(undefined), 'mock');
  assert.equal(resolveBackendMode(''), 'mock');
  assert.equal(resolveBackendMode('API '), 'api');
  assert.equal(resolveBackendMode('production'), 'mock');
});

test('repository selection: mock and api sets are fully separate', () => {
  assert.equal(index.backendMode, 'mock', 'tests run without VITE_BACKEND_MODE -> mock');
  assert.equal(index.isMockMode, true);
  assert.equal(index.repositories, mockRepositories);
  assert.equal(index.selectRepositories('mock'), mockRepositories);
  assert.equal(index.selectRepositories('api'), apiRepositories);
  for (const key of ['schools', 'auth', 'users', 'messaging', 'admin'] as const) {
    assert.notEqual(apiRepositories[key], mockRepositories[key] as unknown, `${key} must not be shared`);
  }
  assert.equal(typeof apiRepositories.auth.hydrateSession, 'function');
  assert.equal(apiRepositories.auth.getActiveSession(), null, 'API mode keeps no client-side session copy');
});

test('listSchoolUsers: GET without body, schoolId in the query string', async () => {
  const { calls } = useStub(() => jsonResponse(200, [USER]));
  const users = await apiRepositories.users.listSchoolUsers('school/ 1');
  assert.equal(users.length, 1);
  assert.equal(calls[0]!.init.method, 'GET');
  assert.equal(calls[0]!.init.body, undefined);
  assert.equal(calls[0]!.url, `${BASE}/users?schoolId=school%2F+1`);
});

test('path ids are encoded and empty results are passed through', async () => {
  const { calls } = useStub(() => jsonResponse(200, { items: [], total: 0, hasMore: false }));
  const page = await apiRepositories.messaging.getMessagesPage('c/1?x', 25);
  assert.deepEqual(page.items, []);
  assert.equal(calls[0]!.url, `${BASE}/conversations/c%2F1%3Fx/messages?limit=25`);
});

test('find-one methods map 404 to null; other errors propagate', async () => {
  useStub(() => jsonResponse(404, { message: 'not found' }));
  assert.equal(await apiRepositories.users.getUserById('nope'), null);
  assert.equal(await apiRepositories.schools.getSchoolById('nope'), null);
  useStub(() => jsonResponse(500, {}));
  await assert.rejects(apiRepositories.users.getUserById('x'), (e: unknown) => e instanceof ApiError && e.status === 500);
});

test('malformed API responses are rejected with a parse error', async () => {
  useStub(() => jsonResponse(200, { not: 'an array' }));
  await assert.rejects(apiRepositories.messaging.listConversations('s1', 'u1'), (e: unknown) => e instanceof ApiError && e.kind === 'parse');
  useStub(() => jsonResponse(200, [{ id: 'c1' }]));
  await assert.rejects(apiRepositories.messaging.listConversations('s1', 'u1'), /type|members/);
  useStub(() => jsonResponse(200, { items: [], total: 0 }));
  await assert.rejects(apiRepositories.messaging.getMessagesPage('c1', 10), /hasMore/);
});

test('hydrateSession: 401/empty -> null, valid -> session, outage -> transient error', async () => {
  useStub(() => jsonResponse(401, { message: 'no session' }));
  assert.equal(await apiRepositories.auth.hydrateSession(), null);
  useStub(() => new Response(null, { status: 204 }));
  assert.equal(await apiRepositories.auth.hydrateSession(), null);
  useStub(() => jsonResponse(200, { sessionId: 's', user: USER, isMockSession: false, issuedAt: '2026-01-01T00:00:00Z' }));
  assert.equal((await apiRepositories.auth.hydrateSession())?.user.id, 'u1');
  useStub(() => jsonResponse(503, {}));
  await assert.rejects(apiRepositories.auth.hydrateSession(), (e: unknown) => isTransientApiError(e));
});

test('login posts credentials once and does not trigger the session-expired handler on 401', async () => {
  const stub = createFetchStub(() => jsonResponse(401, { message: 'نام کاربری یا رمز عبور نادرست است.' }));
  const client = new FetchApiClient({ baseUrl: BASE, fetchImpl: stub.fetchImpl });
  let expired = 0;
  client.onUnauthorized(() => { expired += 1; });
  setApiRepositoryClient(client);
  await assert.rejects(apiRepositories.auth.loginWithCredentials('stu', 'secret-pass1'), /نادرست/);
  assert.equal(expired, 0);
  assert.equal(stub.calls[0]!.init.method, 'POST');
  assert.equal(stub.calls[0]!.url, `${BASE}/auth/login`);
});

test('mock mode never surfaces API-mode storage warnings and keeps working without a backend', async () => {
  assert.equal(typeof index.storageWarning, 'string');
  assert.ok((await mockRepositories.schools.listSchools()).length > 0);
});
