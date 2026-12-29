import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError, UnconfiguredApiClient } from '../src/services/api/apiClient';

test('unconfigured API client fails explicitly instead of pretending to connect', async () => {
  const client = new UnconfiguredApiClient();
  assert.equal(client.isConnectedToBackend, false);
  await assert.rejects(client.request({ method: 'GET', path: '/health' }), /VITE_API_BASE_URL/);
});

test('API errors preserve HTTP status and payload', () => {
  const error = new ApiError('Unauthorized', 401, { message: 'Unauthorized' });
  assert.equal(error.status, 401);
  assert.deepEqual(error.payload, { message: 'Unauthorized' });
});
