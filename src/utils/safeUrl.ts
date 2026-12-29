/**
 * URL allow-lists for content that may come from other users or the server.
 * Blocks `javascript:`, `data:text/html`, `vbscript:` and similar schemes.
 */
const SAFE_IMAGE_DATA_URL = /^data:image\/(png|jpe?g|gif|webp|avif|bmp);base64,[a-z0-9+/=\s]+$/i;

/** http(s) only (relative URLs are rejected). `allowHttp` is meant for local development backends. */
export function isSafeHttpUrl(value: unknown, allowHttp = false): value is string {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || (allowHttp && url.protocol === 'http:');
  } catch {
    return false;
  }
}

/** Image sources accepted for previews: inline raster data URLs (Mock attachments), blob: and http(s) URLs. */
export function safeImageSrc(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const v = value.trim();
  if (SAFE_IMAGE_DATA_URL.test(v)) return v;
  if (v.startsWith('blob:')) return v;
  return isSafeHttpUrl(v, true) ? v : undefined;
}
