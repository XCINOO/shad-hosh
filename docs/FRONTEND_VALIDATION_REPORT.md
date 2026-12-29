# Frontend validation report — Shad Hosh v7

Environment: Linux, Node v24.22.3, npm 10.8.3. Backend: **none** (Mock mode tested end to end; API mode tested with stubbed `fetch` and a local stub server).

## Overall status
**Ready for backend integration work (frontend side).** All checks pass. Real Hono/Supabase integration is **not verified** because no backend exists.

## Commands and results
| Command | Result |
|---|---|
| `npm ci` | OK — 80 packages, 0 vulnerabilities, lockfile unchanged |
| `npm run typecheck` (`tsc -b --noEmit`) | OK — 0 errors (baseline: 3 errors) |
| `npm run typecheck:tests` (new, `tsconfig.test.json`) | OK — 0 errors |
| `npm test` | OK — 3 scenario suites PASS + 34/34 `node:test` cases pass, 0 failed (baseline: crashed on `import.meta.env`) |
| `npm run build` | OK — `tsc -b && vite build`, main chunk 72.5 kB (23.3 kB gzip) |
| `VITE_BACKEND_MODE=api VITE_API_BASE_URL=… vite build` | OK — API-mode bundle builds; base URL embedded |

## Fixed issues
| # | Issue (root cause) | Fix | Files |
|---|---|---|---|
| 1 | Typecheck failed: `storageWarning` imported from the composition root but not exported | Exported it; empty in API mode | `src/data/repositories/index.ts` |
| 2 | Typecheck failed: Mock stats used while possibly `null` | Narrowed with early return | `src/features/settings/MockToolsPanel.tsx` |
| 3 | Typecheck failed: `demoCodeHint` missing on API recovery result type | API adapter returns the full interface type | `src/data/repositories/apiRepositories.ts` |
| 4 | `npm test` crashed: `import.meta.env` undefined outside Vite | Defensive env access + `resolveBackendMode` (unknown ⇒ `mock`) | `src/config/app.config.ts` |
| 5 | `GET /users` was sent with a JSON body (`{}`), which `fetch` rejects | Uses `?schoolId=` query; client refuses any GET body | `apiRepositories.ts`, `src/services/api/apiClient.ts` |
| 6 | API client: no timeout, network errors not wrapped, 204/non-JSON bodies crashed, relative base URLs broke `new URL` | Timeout via `AbortController`, `ApiError.kind`, safe body parsing, relative base support, nested error messages | `apiClient.ts` |
| 7 | API find-one methods threw on 404 instead of returning `null` (interface contract) | 404 ⇒ `null` | `apiRepositories.ts` |
| 8 | API responses used without any shape check | Structural guards ⇒ `ApiError(kind: 'parse')` | `src/services/api/responseGuards.ts`, `apiRepositories.ts` |
| 9 | Any session-check failure logged the user out (outage = logout) | `unavailable` auth status with retry screen; refresh keeps session on transient errors | `src/app/providers/AuthProvider.tsx`, `src/app/router/AppRouter.tsx` |
| 10 | Expired cookie on a protected call was not detected | 401 listener clears session (not for login/public auth routes) | `apiClient.ts`, `AuthProvider.tsx` |
| 11 | API mode would “send” attachments that were never uploaded | Refused with a Persian error; draft kept | `src/app/providers/MessagingProvider.tsx` |
| 12 | Sent message ignored the server-returned message (server id/sender) | Uses `saveMessage` result | `MessagingProvider.tsx` |
| 13 | Initial data load errors were unhandled promise rejections | Caught; toast shown | `MessagingProvider.tsx` |
| 14 | Image preview `src` not restricted | `safeImageSrc` (raster data URLs, blob, http/s) | `src/utils/safeUrl.ts`, `src/features/chats/MessageBubble.tsx` |
| 15 | Signed attachment URLs not validated | Field + `https:` validation (http only with dev opt-in) | `src/services/storage/attachmentRepository.ts` |
| 16 | Composer textarea stayed one line high; long drafts were cut off (seen at 360 px) | Auto-grows up to the existing 120 px max, then scrolls | `MessengerWorkspace.tsx`, `Messenger.css` |
| 17 | Tests were never typechecked; 2 unused declarations in `messenger.test.ts` | `tsconfig.test.json` + script; removed unused names only (no assertions changed) | `tsconfig.test.json`, `package.json`, `tests/messenger.test.ts` |

## Verified (no change needed)
- Mock repositories, Mock data, Mock/Demo/Developer tools: untouched (`mockRepositories.ts`, `src/data/mock/*` have no diff).
- **Administrator preserved**: id `0f2a1001-7b4c-4c32-9a10-000000000001`, username `admin`, role `principal`, `approved`, school `school-garous-01`, password verifier unchanged; login works and the persisted store keeps the original verifier (`tests/admin-roles.test.ts`).
- Role permissions for all 5 roles (admin actions, scoped moderation, pending/rejected fallback) — existing matrix test plus new tests.
- Mock auth: registration, OTP, throttling, recovery, password change, no secrets in storage (existing suite).
- Responsive, Mock mode, admin logged in, at **360, 375, 768, 1024, 1280, 1440 px**: login, register, forgot password, chats, groups list, open group (30 messages incl. a long unbroken URL), composer with long text, contacts, search, notifications, settings (general/profile/Mock), admin dashboard — **no horizontal overflow, no console errors** (Playwright + screenshots).
- API mode in the browser: unreachable backend ⇒ “سرور در دسترس نیست” + retry, user stays on the protected route; backend answering 401 on `/auth/session` ⇒ redirect to login.

## New tests (34 `node:test` cases)
`tests/api-client.test.ts` (URL/query encoding, no GET body, credentials, 204, error payloads, non-JSON errors, parse errors, network/timeout, 401 listener, transient classification) ·
`tests/repositories.test.ts` (mode parsing, Mock/API separation, `listSchoolUsers` query, path encoding, 404⇒null, malformed responses, `hydrateSession`, login 401) ·
`tests/auth-session.test.ts` (Mock restore, API valid/expired/outage/invalid) ·
`tests/admin-roles.test.ts` (admin preservation, role matrix) ·
`tests/attachments.test.ts` (signed URLs, unsafe schemes, image src) · existing `tests/backend-readiness.test.ts`.

## Not verified / blocked
- **Real backend** (Hono + Supabase): does not exist — no live auth, CORS, cookies, CSRF, storage or realtime verified.
- Physical devices / Capacitor builds, Safari/Firefox (only Chromium used).
- Dark theme was not part of the responsive sweep.

## Known limitations (unchanged by design)
- Mock store keeps salted PBKDF2 verifiers in LocalStorage (Mock-only, documented).
- Mock repository module is bundled and evaluated in API mode (unused for data).
- No attachment upload, realtime, or CSRF token header in API mode.
- `../docs/BACKEND_API_CONTRACT.md` (repository root) Part B references AI/analytics modules that are not in this archive.

## Backend requirements (pending)
See `../docs/BACKEND_API_CONTRACT.md` (repository root) (Part A) and `FRONTEND_BACKEND_READINESS.md` (this folder): session-derived authorization on every route, HttpOnly/Secure/SameSite cookie, CSRF protection, credentialed CORS with an exact origin, rate limits, signed private storage URLs, admin account migration with the same id, realtime event contract.
