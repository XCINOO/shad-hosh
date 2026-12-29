import { apiClient, ApiError, getApiBaseUrl } from '@/services/api/apiClient';

/**
 * Phase 3C file-upload client. Mirrors the backend `/files` contract:
 *   POST /files/upload-sessions  → pending record + upload authorization
 *   PUT  /files/:id/content      → bytes through the API (size cap enforced
 *                                  server-side BEFORE reaching object storage)
 *   PUT  /files/:id/thumbnail    → optional image thumbnail (same rules)
 *   POST /files/:id/complete     → server verifies objects, marks uploaded
 *   POST /files/:id/download-url → short-lived signed GET URL (on demand)
 *
 * Signed download URLs are never persisted; they are used immediately.
 */

export interface UploadSession {
  file: {
    id: string;
    name: string;
    mimeType: string;
    sizeBytes: number;
    mediaCategory: 'image' | 'document' | 'video';
    status: string;
    hasThumbnail?: boolean;
  };
  upload: {
    /** API-relative path (e.g. /files/<id>/content) or absolute URL. */
    url: string;
    method: string;
    headers: Record<string, string>;
    expiresAt: string;
  };
  thumbnailUpload?: {
    url: string;
    method: string;
    headers: Record<string, string>;
    expiresAt: string;
  };
  expiresAt: string;
}

export interface DownloadAuthorization {
  url: string;
  expiresAt: string;
  file: { id: string; name: string; mimeType: string; sizeBytes: number };
}

export async function createUploadSession(input: {
  conversationId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  thumbnail?: { mimeType: string; sizeBytes: number };
}): Promise<UploadSession> {
  return apiClient.request<UploadSession>({
    method: 'POST',
    path: '/files/upload-sessions',
    body: input,
  });
}

export interface PutHandlers {
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

/** Resolves API-relative upload paths against the configured API origin. */
function resolveUploadUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  return `${getApiBaseUrl()}${url.startsWith('/') ? url : `/${url}`}`;
}

/**
 * PUTs bytes to the server-mediated upload endpoint. Uses XHR for real
 * upload progress + abort; session cookie rides along (withCredentials).
 */
export function putToSignedUrl(
  upload: { url: string; method: string; headers?: Record<string, string> },
  blob: Blob,
  handlers: PutHandlers = {},
): Promise<{ attemptId?: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(upload.method || 'PUT', resolveUploadUrl(upload.url));
    xhr.withCredentials = true;
    for (const [name, value] of Object.entries(upload.headers ?? {})) {
      xhr.setRequestHeader(name, value);
    }
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && handlers.onProgress) {
        handlers.onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        // The upload attempt identity must be echoed back at /complete —
        // the server fences finalization on it.
        let attemptId: string | undefined;
        try {
          const parsed = JSON.parse(xhr.responseText) as { attemptId?: string };
          attemptId = parsed?.attemptId;
        } catch {
          /* non-JSON body — attemptId stays undefined */
        }
        resolve({ attemptId });
      } else {
        let message = `آپلود فایل ناموفق بود (${xhr.status}).`;
        try {
          const parsed = JSON.parse(xhr.responseText) as { error?: { message?: string } };
          if (parsed?.error?.message) message = parsed.error.message;
        } catch {
          /* keep the generic message */
        }
        reject(new ApiError(message, xhr.status));
      }
    };
    xhr.onerror = () => reject(new ApiError('آپلود فایل ناموفق بود. اتصال را بررسی کنید.', 0, undefined, 'network'));
    xhr.onabort = () => reject(new ApiError('آپلود لغو شد.', 0, undefined, 'network'));
    handlers.signal?.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.send(blob);
  });
}

export async function completeUpload(
  fileId: string,
  dims?: { width?: number; height?: number; attemptId?: string },
): Promise<void> {
  await apiClient.request<unknown>({
    method: 'POST',
    path: `/files/${encodeURIComponent(fileId)}/complete`,
    body: dims ?? {},
  });
}

export async function getDownloadUrl(
  fileId: string,
  variant: 'original' | 'thumbnail' = 'original',
): Promise<DownloadAuthorization> {
  return apiClient.request<DownloadAuthorization>({
    method: 'POST',
    path: `/files/${encodeURIComponent(fileId)}/download-url`,
    body: { variant },
  });
}
