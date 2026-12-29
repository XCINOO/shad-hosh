import { ApiError, apiClient, type IApiClient } from '@/services/api/apiClient';
import { expectObject } from '@/services/api/responseGuards';
import { isSafeHttpUrl } from '@/utils/safeUrl';

/**
 * Contract for a future server-mediated Supabase Storage integration.
 * NOT CONNECTED: nothing in the app calls this yet, and a signed URL alone does not mean an upload succeeded —
 * the caller must PUT the bytes to `uploadUrl` and the server must confirm the object before it is referenced.
 */
export interface SignedUpload {
  uploadUrl: string;
  storagePath: string;
  expiresAt: string;
}
export interface SignedDownload {
  downloadUrl: string;
  expiresAt: string;
}
export interface AttachmentUploadInput {
  fileName: string;
  contentType: string;
  size: number;
  conversationId?: string;
}
export interface IAttachmentRepository {
  createUploadUrl(input: AttachmentUploadInput): Promise<SignedUpload>;
  createDownloadUrl(storagePath: string): Promise<SignedDownload>;
}

function assertSafeSignedUrl(url: unknown, path: string, allowHttp: boolean): void {
  if (!isSafeHttpUrl(url, allowHttp)) {
    throw new ApiError(`پاسخ سرور برای ${path} نشانی امن معتبری ندارد.`, 200, undefined, 'parse');
  }
}

export class ApiAttachmentRepository implements IAttachmentRepository {
  /** `allowHttp` only for local development backends; production signed URLs must be https. */
  constructor(private readonly client: IApiClient = apiClient, private readonly allowHttp = false) {}

  async createUploadUrl(input: AttachmentUploadInput) {
    if (!input.fileName.trim() || input.size <= 0) throw new Error('فایل انتخاب‌شده معتبر نیست.');
    const res = expectObject<SignedUpload>(
      await this.client.request<unknown>({ method: 'POST', path: '/attachments/upload-url', body: input }),
      'POST /attachments/upload-url', ['uploadUrl', 'storagePath', 'expiresAt']);
    assertSafeSignedUrl(res.uploadUrl, 'POST /attachments/upload-url', this.allowHttp);
    return res;
  }
  async createDownloadUrl(storagePath: string) {
    if (!storagePath.trim()) throw new Error('مسیر فایل معتبر نیست.');
    const res = expectObject<SignedDownload>(
      await this.client.request<unknown>({ method: 'POST', path: '/attachments/download-url', body: { storagePath } }),
      'POST /attachments/download-url', ['downloadUrl', 'expiresAt']);
    assertSafeSignedUrl(res.downloadUrl, 'POST /attachments/download-url', this.allowHttp);
    return res;
  }
}
export const apiAttachmentRepository = new ApiAttachmentRepository();
