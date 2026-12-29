# Frontend backend-readiness notes

Status: the frontend is **structurally ready** for a Hono + Supabase backend. **No backend exists yet**; API mode
has only been exercised against stubbed HTTP responses (unit tests) and a local stub server (manual check).

## Configuration
| Variable | Values | Notes |
|---|---|---|
| `VITE_BACKEND_MODE` | `mock` (default) / `api` | Anything other than `api` (case-insensitive) falls back to `mock`. |
| `VITE_API_BASE_URL` | absolute (`https://api.example.com`) or same-origin relative (`/api`) | Trailing slashes are removed. Empty in API mode ⇒ every call fails with an explicit `config` error (no fake data). |

`import.meta.env` is read defensively, so config modules also load under Node/tsx (tests).

## Composition root
`src/data/repositories/index.ts`
- `AppRepositories` is the contract (`ISchoolRepository`, `IAuthRepository` + optional `hydrateSession`, `IUserRepository`, `IMessagingRepository`, `IAdminRepository`). Features only see this type, so both modes must satisfy the same signatures.
- `selectRepositories(mode)` returns the Mock or API set; `repositories` is chosen once at startup. The two sets share no objects.
- `storageWarning` (corrupt Mock store notice) is forced to `''` in API mode.
- Mock tools (`getMockStoreStats`, `resetMockData`, Mock settings tab) are kept and hidden/disabled in API mode.

Known limitation: the Mock repository module is still bundled and evaluated in API mode (it reads its LocalStorage copy at import). It is never used for data in API mode.

## API client (`src/services/api/apiClient.ts`)
- `credentials: 'include'`, `Accept: application/json`; `Content-Type: application/json` only when a body exists.
- GET with a body is rejected before sending. Query values are URL-encoded; `undefined`/`null` are dropped.
- Timeout (default 15 s) via `AbortController`.
- Every failure is an `ApiError` with `status`, `payload` and `kind`: `http` | `network` | `timeout` | `parse` | `config`.
- Error message is read from `{message}`, `{error: string}` or `{error: {message}}`; otherwise a Persian fallback by status.
- `isUnauthorizedError` (HTTP 401) and `isTransientApiError` (network, timeout, 408, 429, 5xx) classify errors.
- `onUnauthorized(listener)`: fired on 401 from protected endpoints; public auth endpoints (login, register, OTP, recovery, session check) opt out.
- 204/empty body resolves to `undefined`.

## API repositories (`src/data/repositories/apiRepositories.ts`)
- Responses are validated structurally (`src/services/api/responseGuards.ts`); a wrong shape raises `ApiError(kind: 'parse')` instead of breaking the UI later.
- Find-one methods (`getSchoolById`, `getUserById`, `getMyContactInfo`) map 404 to `null`, as the interfaces require.
- `getActiveSession()` returns `null` in API mode (no client-side session copy); `hydrateSession()` uses `GET /auth/session`.

## Authentication states (`src/app/providers/AuthProvider.tsx`)
`status`: `loading` → `authenticated` | `unauthenticated` | `unavailable`.
- 401 / empty session ⇒ `unauthenticated` (redirect to login).
- Network error, timeout, 408/429/5xx ⇒ `unavailable`: protected routes show “سرور در دسترس نیست” with a retry button; the user is **not** logged out.
- Malformed session response, 403, config error ⇒ treated as unauthenticated (cannot prove a session).
- `refreshSessionUser()` keeps the current session on transient errors.
- Any 401 from a protected endpoint clears the session (expired/revoked cookie).
- No password, token or session secret is written to LocalStorage by API mode. Mock mode keeps its existing behaviour (public session copy + salted PBKDF2 verifiers in the Mock store).

## Messaging and attachments
- `sendMessage` uses the message returned by `saveMessage` (server id, sender name/role) and falls back to the local draft only if nothing is returned.
- In API mode, sending a message with attachments is refused with a Persian error, because no storage upload is wired up. The composer keeps the draft and attachments.
- `ApiAttachmentRepository` (signed upload/download URL contract) validates fields and accepts only `https:` URLs (`http:` only with an explicit dev opt-in). It is **not called anywhere yet**.
- Message image previews pass through `safeImageSrc` (raster `data:image/*`, `blob:`, `http(s)` only).
- Initial conversation/notification/user load failures show a toast instead of an unhandled rejection.

## Realtime
Not implemented. `MessagingProvider` is still request/response. Supabase Realtime needs a backend event contract and a subscription lifecycle (subscribe on login, unsubscribe on logout/user change, de-duplicate by message id).

## Authorization (backend responsibility)
Frontend permission checks (`src/permissions/permissionChecker.ts`) are UX only. The backend must derive user id, role, role status, school and memberships from the session and authorize every read/write. `userId`, `schoolId`, `role`, `senderId`, `members`, `assignedManagerIds` sent by the client are hints and must never be trusted.

## Cookie, CSRF and CORS requirements (backend)
- Session cookie: `HttpOnly; Secure; SameSite=Lax` (or `Strict`); short idle timeout plus rotation on login/privilege change.
- CSRF: with cookie auth, state-changing routes (POST/PUT/PATCH/DELETE) need CSRF protection, e.g. strict `Origin`/`Referer` checking against an allow-list plus either `SameSite` cookies or a double-submit token. If a token header is chosen, the frontend client must be extended to send it (not implemented, to avoid inventing a contract).
- CORS (cross-origin deployment): `Access-Control-Allow-Origin` = the exact app origin (never `*`), `Access-Control-Allow-Credentials: true`, allow `Content-Type`, `Accept`; handle `OPTIONS` preflight.
- Same-origin deployment behind `/api` avoids CORS entirely (relative `VITE_API_BASE_URL` is supported).
