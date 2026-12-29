import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ApiError,
  FetchApiClient,
  UnconfiguredApiClient,
  buildRequestUrl,
  createApiClient,
  isTransientApiError,
  isUnauthorizedError,
} from '../src/services/api/apiClient';
import { createFetchStub, jsonResponse } from './_fetchStub';

const BASE = 'https://api.example.test/v1/';

test('buildRequestUrl joins base/path, drops undefined/null and encodes query values', () => {
  assert.equal(buildRequestUrl(BASE, 'users', { schoolId: 'a b&c=d/ü', empty: undefined, nil: null, n: 5, flag: false }),
    'https://api.example.test/v1/users?schoolId=a+b%26c%3Dd%2F%C3%BC&n=5&flag=false');
  assert.equal(buildRequestUrl('/api', '/health'), '/api/health', 'same-origin relative base URL is supported');
  assert.equal(buildRequestUrl(BASE, '/x', {}), 'https://api.example.test/v1/x');
});

test('createApiClient: empty base URL gives an explicit unconfigured client', async () => {
  const client = createApiClient('   ');
  assert.ok(client instanceof UnconfiguredApiClient);
  await assert.rejects(client.request({ method: 'GET', path: '/x' }), (e: unknown) => e instanceof ApiError && e.kind === 'config');
});

test('GET sends no body, includes credentials and encodes query parameters', async () => {
  const { fetchImpl, calls } = createFetchStub(() => jsonResponse(200, [{ id: 'u1' }]));
  const client = new FetchApiClient({ baseUrl: BASE, fetchImpl });
  const res = await client.request<unknown[]>({ method: 'GET', path: '/users', query: { schoolId: 'school/01 x' } });
  assert.deepEqual(res, [{ id: 'u1' }]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.url, 'https://api.example.test/v1/users?schoolId=school%2F01+x');
  assert.equal(calls[0]!.init.method, 'GET');
  assert.equal(calls[0]!.init.body, undefined);
  assert.equal(calls[0]!.init.credentials, 'include');
  assert.deepEqual(calls[0]!.init.headers, { Accept: 'application/json' });
});

test('GET with a body is rejected before any request is made', async () => {
  const { fetchImpl, calls } = createFetchStub(() => jsonResponse(200, {}));
  const client = new FetchApiClient({ baseUrl: BASE, fetchImpl });
  await assert.rejects(client.request({ method: 'GET', path: '/users', body: {} }), /must not carry a request body/);
  assert.equal(calls.length, 0);
});

test('POST serializes JSON with Content-Type; 204 resolves to undefined', async () => {
  const { fetchImpl, calls } = createFetchStub(() => new Response(null, { status: 204 }));
  const client = new FetchApiClient({ baseUrl: BASE, fetchImpl });
  assert.equal(await client.request({ method: 'POST', path: '/auth/logout', body: { a: 1 } }), undefined);
  assert.equal(calls[0]!.init.body, '{"a":1}');
  assert.deepEqual(calls[0]!.init.headers, { Accept: 'application/json', 'Content-Type': 'application/json' });
});

test('HTTP errors keep status/payload and read {message} or {error:{message}}', async () => {
  const bodies = [{ message: 'پیام خطا' }, { error: { code: 'X', message: 'nested' } }, { error: 'flat' }];
  for (const [i, body] of bodies.entries()) {
    const { fetchImpl } = createFetchStub(() => jsonResponse(400, body));
    const client = new FetchApiClient({ baseUrl: BASE, fetchImpl });
    await assert.rejects(client.request({ method: 'POST', path: '/x', body: {} }), (e: unknown) => {
      assert.ok(e instanceof ApiError);
      assert.equal(e.status, 400);
      assert.equal(e.kind, 'http');
      assert.deepEqual(e.payload, body);
      assert.equal(e.message, ['پیام خطا', 'nested', 'flat'][i]);
      return true;
    });
  }
});

test('non-JSON error bodies (e.g. proxy HTML) get a Persian fallback message', async () => {
  const { fetchImpl } = createFetchStub(() => new Response('<html>Bad gateway</html>', { status: 502, headers: { 'content-type': 'text/html' } }));
  const client = new FetchApiClient({ baseUrl: BASE, fetchImpl });
  await assert.rejects(client.request({ method: 'GET', path: '/x' }), (e: unknown) => {
    assert.ok(e instanceof ApiError && e.status === 502 && /سرور/.test(e.message));
    assert.ok(isTransientApiError(e), '5xx is transient');
    return true;
  });
});

test('invalid JSON in a 200 response is a parse error, not a crash', async () => {
  const { fetchImpl } = createFetchStub(() => new Response('{oops', { status: 200, headers: { 'content-type': 'application/json' } }));
  const client = new FetchApiClient({ baseUrl: BASE, fetchImpl });
  await assert.rejects(client.request({ method: 'GET', path: '/x' }), (e: unknown) => e instanceof ApiError && e.kind === 'parse');
});

test('network failure and timeout are classified as transient (not unauthorized)', async () => {
  const offline = new FetchApiClient({ baseUrl: BASE, fetchImpl: (async () => { throw new TypeError('Failed to fetch'); }) as typeof fetch });
  await assert.rejects(offline.request({ method: 'GET', path: '/x' }), (e: unknown) => {
    assert.ok(e instanceof ApiError && e.kind === 'network' && e.status === 0);
    assert.ok(isTransientApiError(e));
    assert.ok(!isUnauthorizedError(e));
    return true;
  });

  const hanging = (async (_: RequestInfo | URL, init: RequestInit = {}) =>
    new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    })) as typeof fetch;
  const slow = new FetchApiClient({ baseUrl: BASE, fetchImpl: hanging, timeoutMs: 20 });
  await assert.rejects(slow.request({ method: 'GET', path: '/x' }), (e: unknown) => e instanceof ApiError && e.kind === 'timeout' && isTransientApiError(e));
});

test('401 notifies unauthorized listeners except for public endpoints (login)', async () => {
  const { fetchImpl } = createFetchStub(() => jsonResponse(401, { message: 'expired' }));
  const client = new FetchApiClient({ baseUrl: BASE, fetchImpl });
  let fired = 0;
  const off = client.onUnauthorized(() => { fired += 1; });
  await assert.rejects(client.request({ method: 'GET', path: '/conversations' }), (e: unknown) => isUnauthorizedError(e));
  assert.equal(fired, 1);
  await assert.rejects(client.request({ method: 'POST', path: '/auth/login', body: {}, skipUnauthorizedHandler: true }));
  assert.equal(fired, 1, 'wrong credentials on login must not be treated as session expiry');
  off();
  await assert.rejects(client.request({ method: 'GET', path: '/conversations' }));
  assert.equal(fired, 1, 'unsubscribed listener is not called');
});

test('403/404/400 are not transient; 429 and 503 are', () => {
  const mk = (s: number) => new ApiError('x', s);
  assert.deepEqual([400, 403, 404, 429, 503].map((s) => isTransientApiError(mk(s))), [false, false, false, true, true]);
  assert.equal(isTransientApiError(new Error('plain')), false);
});
