import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiAttachmentRepository } from '../src/services/storage/attachmentRepository';
import { ApiError, UnconfiguredApiClient, type IApiClient, type RequestConfig } from '../src/services/api/apiClient';
import { isSafeHttpUrl, safeImageSrc } from '../src/utils/safeUrl';

const stubClient = (answer: unknown, seen: RequestConfig[] = []): IApiClient => ({
  isConnectedToBackend: true,
  async request<T>(config: RequestConfig) { seen.push(config); return answer as T; },
});

test('unconfigured backend: attachment URLs fail explicitly (no fake upload)', async () => {
  const repo = new ApiAttachmentRepository(new UnconfiguredApiClient());
  await assert.rejects(repo.createUploadUrl({ fileName: 'a.pdf', contentType: 'application/pdf', size: 10 }), (e: unknown) => e instanceof ApiError && e.kind === 'config');
});

test('signed upload URL: request shape and https-only validation', async () => {
  const seen: RequestConfig[] = [];
  const ok = new ApiAttachmentRepository(stubClient({ uploadUrl: 'https://cdn.example.test/u?sig=1', storagePath: 'c1/a.pdf', expiresAt: 'x' }, seen));
  const res = await ok.createUploadUrl({ fileName: 'a.pdf', contentType: 'application/pdf', size: 10, conversationId: 'c1' });
  assert.equal(res.storagePath, 'c1/a.pdf');
  assert.deepEqual(seen[0], { method: 'POST', path: '/attachments/upload-url', body: { fileName: 'a.pdf', contentType: 'application/pdf', size: 10, conversationId: 'c1' } });

  for (const bad of ['javascript:alert(1)', 'http://cdn.example.test/u', 'data:text/html,x', '', 42]) {
    const repo = new ApiAttachmentRepository(stubClient({ uploadUrl: bad, storagePath: 'p', expiresAt: 'x' }));
    await assert.rejects(repo.createUploadUrl({ fileName: 'a', contentType: 't', size: 1 }), /نشانی امن/, String(bad));
  }
  await assert.rejects(ok.createUploadUrl({ fileName: ' ', contentType: 't', size: 1 }), /معتبر/);
  await assert.rejects(ok.createUploadUrl({ fileName: 'a', contentType: 't', size: 0 }), /معتبر/);
});

test('signed download URL: missing fields / unsafe scheme rejected; http allowed only when opted in', async () => {
  await assert.rejects(new ApiAttachmentRepository(stubClient({})).createDownloadUrl('p'), (e: unknown) => e instanceof ApiError && e.kind === 'parse');
  await assert.rejects(new ApiAttachmentRepository(stubClient({ downloadUrl: 'javascript:x', expiresAt: 'x' })).createDownloadUrl('p'), /نشانی امن/);
  const dev = new ApiAttachmentRepository(stubClient({ downloadUrl: 'http://localhost:8787/f', expiresAt: 'x' }), true);
  assert.equal((await dev.createDownloadUrl('p')).downloadUrl, 'http://localhost:8787/f');
  await assert.rejects(new ApiAttachmentRepository(stubClient({})).createDownloadUrl('  '), /معتبر/);
});

test('image preview sources: Mock data URLs keep working, dangerous schemes are dropped', () => {
  assert.equal(safeImageSrc('data:image/png;base64,iVBORw0KGgo='), 'data:image/png;base64,iVBORw0KGgo=');
  assert.equal(safeImageSrc('https://cdn.example.test/a.png'), 'https://cdn.example.test/a.png');
  assert.equal(safeImageSrc('blob:https://app/1'), 'blob:https://app/1');
  for (const bad of ['javascript:alert(1)', 'data:text/html;base64,PHNjcmlwdD4=', 'data:image/svg+xml;base64,PHN2Zz4=', undefined, 7]) {
    assert.equal(safeImageSrc(bad), undefined, String(bad));
  }
  assert.equal(isSafeHttpUrl('/relative'), false);
});
