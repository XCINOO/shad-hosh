/**
 * Central typed fetch client. API mode is intentionally unconfigured by default;
 * no connectivity/authentication is claimed until a real Hono API is supplied.
 *
 * Security notes (enforced by the backend, not here):
 * - Auth uses an HttpOnly session cookie (`credentials: 'include'`); no token is stored by the frontend.
 * - Every request is re-authorized on the server; ids/roles sent by this client are hints only.
 */
export type QueryValue = string | number | boolean | null | undefined;

export interface RequestConfig {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  body?: unknown;
  query?: Record<string, QueryValue>;
  /** Overrides the default timeout (ms). */
  timeoutMs?: number;
  /** Set for endpoints where 401 means "wrong credentials", not "session expired" (e.g. login). */
  skipUnauthorizedHandler?: boolean;
}
export interface IApiClient {
  readonly isConnectedToBackend: boolean;
  request<TResponse>(config: RequestConfig): Promise<TResponse>;
}

/** `http` = server answered with a non-2xx status; `network`/`timeout` = no usable answer; `parse` = invalid body. */
export type ApiErrorKind = 'http' | 'network' | 'timeout' | 'parse' | 'config';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly payload?: unknown,
    public readonly kind: ApiErrorKind = 'http',
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Session is missing/expired/invalid according to the server. */
export function isUnauthorizedError(error: unknown): boolean {
  return error instanceof ApiError && error.kind === 'http' && error.status === 401;
}

/** Temporary failure (offline, timeout, 5xx, 429): must not be treated as "logged out". */
export function isTransientApiError(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  if (error.kind === 'network' || error.kind === 'timeout') return true;
  return error.kind === 'http' && (error.status >= 500 || error.status === 429 || error.status === 408);
}

const DEFAULT_TIMEOUT_MS = 15000;

function readEnv(key: 'VITE_API_BASE_URL'): string {
  // `import.meta.env` only exists under Vite; tests and other runtimes must not crash on it.
  const env = (import.meta as ImportMeta & { env?: Partial<ImportMetaEnv> }).env;
  return (env?.[key] ?? '').trim();
}

export function normalizeBaseUrl(raw: string): string {
  const base = raw.trim().replace(/\/+$/, '');
  // A bare host (`api.example.com`) would be requested as a path under the current site.
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/|$)/i.test(base) ? `https://${base}` : base;
}

/** Builds the request URL. Supports absolute (`https://api.x`) and same-origin relative (`/api`) base URLs. */
export function buildRequestUrl(baseUrl: string, path: string, query?: Record<string, QueryValue>): string {
  const base = normalizeBaseUrl(baseUrl);
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null) continue;
    params.append(key, String(value));
  }
  const qs = params.toString();
  return `${base}${cleanPath}${qs ? `?${qs}` : ''}`;
}

function extractErrorMessage(payload: unknown, status: number): string {
  if (payload && typeof payload === 'object') {
    const p = payload as { message?: unknown; error?: unknown };
    if (typeof p.message === 'string' && p.message) return p.message;
    if (typeof p.error === 'string' && p.error) return p.error;
    if (p.error && typeof p.error === 'object' && typeof (p.error as { message?: unknown }).message === 'string') {
      return (p.error as { message: string }).message;
    }
  }
  if (status === 401) return 'نشست شما منقضی شده است. دوباره وارد شوید.';
  if (status === 403) return 'شما اجازه انجام این کار را ندارید.';
  if (status === 404) return 'مورد درخواستی یافت نشد.';
  if (status === 429) return 'تعداد درخواست‌ها زیاد است. کمی بعد دوباره تلاش کنید.';
  if (status >= 500) return 'سرور موقتاً در دسترس نیست. کمی بعد دوباره تلاش کنید.';
  return `درخواست ناموفق بود (${status}).`;
}

type UnauthorizedListener = () => void;

export class FetchApiClient implements IApiClient {
  readonly isConnectedToBackend: boolean;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly unauthorizedListeners = new Set<UnauthorizedListener>();

  constructor(options: { baseUrl: string; fetchImpl?: typeof fetch; timeoutMs?: number }) {
    this.baseUrl = normalizeBaseUrl(options.baseUrl);
    this.isConnectedToBackend = Boolean(this.baseUrl);
    this.fetchImpl = options.fetchImpl ?? ((...args) => globalThis.fetch(...args));
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  /** Called when any non-login request answers 401 (session expired/revoked). Returns an unsubscribe function. */
  onUnauthorized(listener: UnauthorizedListener): () => void {
    this.unauthorizedListeners.add(listener);
    return () => this.unauthorizedListeners.delete(listener);
  }

  async request<TResponse>(config: RequestConfig): Promise<TResponse> {
    if (!this.baseUrl) {
      throw new ApiError('API mode selected but VITE_API_BASE_URL is not configured.', 0, undefined, 'config');
    }
    if (config.method === 'GET' && config.body !== undefined) {
      throw new ApiError(`GET ${config.path} must not carry a request body; use query parameters.`, 0, undefined, 'config');
    }
    const url = buildRequestUrl(this.baseUrl, config.path, config.query);
    const hasBody = config.body !== undefined;
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, config.timeoutMs ?? this.timeoutMs);

    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: config.method,
        credentials: 'include',
        headers: hasBody
          ? { Accept: 'application/json', 'Content-Type': 'application/json' }
          : { Accept: 'application/json' },
        body: hasBody ? JSON.stringify(config.body) : undefined,
        signal: controller.signal,
      });
    } catch {
      clearTimeout(timer);
      throw timedOut
        ? new ApiError('پاسخ سرور بیش از حد طول کشید. اتصال خود را بررسی کنید.', 0, undefined, 'timeout')
        : new ApiError('اتصال به سرور برقرار نشد. اتصال اینترنت را بررسی کنید.', 0, undefined, 'network');
    }

    let payload: unknown = null;
    try {
      const text = response.status === 204 ? '' : await response.text();
      const contentType = response.headers.get('content-type') ?? '';
      if (text && contentType.includes('json')) {
        try {
          payload = JSON.parse(text) as unknown;
        } catch {
          if (response.ok) throw new ApiError('پاسخ سرور قابل خواندن نیست.', response.status, text, 'parse');
          payload = text;
        }
      } else {
        payload = text || null;
      }
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw timedOut
        ? new ApiError('پاسخ سرور بیش از حد طول کشید. اتصال خود را بررسی کنید.', 0, undefined, 'timeout')
        : new ApiError('دریافت پاسخ سرور ناموفق بود.', response.status, undefined, 'network');
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      if (response.status === 401 && !config.skipUnauthorizedHandler) {
        this.unauthorizedListeners.forEach((listener) => listener());
      }
      throw new ApiError(extractErrorMessage(payload, response.status), response.status, payload, 'http');
    }
    return (payload ?? undefined) as TResponse;
  }
}

export class UnconfiguredApiClient implements IApiClient {
  readonly isConnectedToBackend = false;
  async request<TResponse>(config: RequestConfig): Promise<TResponse> {
    throw new ApiError(
      `API endpoint "${config.method} ${config.path}" requires VITE_API_BASE_URL and backend integration.`,
      0,
      undefined,
      'config',
    );
  }
  onUnauthorized(): () => void {
    return () => undefined;
  }
}

export function createApiClient(baseUrl: string): FetchApiClient | UnconfiguredApiClient {
  return normalizeBaseUrl(baseUrl) ? new FetchApiClient({ baseUrl }) : new UnconfiguredApiClient();
}

export const apiClient = createApiClient(readEnv('VITE_API_BASE_URL'));

/** Absolute API origin ('' when unconfigured) — for non-fetch uploads like XHR. */
export function getApiBaseUrl(): string {
  return normalizeBaseUrl(readEnv('VITE_API_BASE_URL'));
}
