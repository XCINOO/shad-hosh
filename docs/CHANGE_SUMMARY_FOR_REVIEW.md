> Phase 0 note: paths below are from before the monorepo restructure. Frontend files now live under `frontend/`; `BACKEND_API_CONTRACT.md` lives in the root `docs/`.

# Shad Hosh v7 — Change summary for independent review

Baseline: the uploaded archive `shad-hosh-v7-backend-validated-review.zip` (folder `proj/`).
Result: 27 files changed (+1270 / −135), excluding build output and `*.tsbuildinfo`.
Scope rules followed: no rewrite, no feature/route removal, Mock/Demo/Dev tools kept, admin account untouched,
no backend implemented, no fake API success, no tests weakened, no secrets added.

## 1. How to verify (run from `proj/`)
```bash
npm ci                    # 80 packages, 0 vulnerabilities, lockfile unchanged
npm run typecheck         # tsc -b --noEmit           -> 0 errors (baseline: 3)
npm run typecheck:tests   # tsc -p tsconfig.test.json -> 0 errors (new script)
npm test                  # 3 scenario suites PASS + 34/34 node:test cases (baseline: crashed)
npm run build             # tsc -b && vite build      -> OK
VITE_BACKEND_MODE=api VITE_API_BASE_URL=https://api.example.test npx vite build   # API-mode bundle OK
```
Verified on Linux, Node v24.22.3, npm 10.8.3, also from a clean extraction of the delivered ZIP.

## 2. Files changed
| File | Type | Purpose |
|---|---|---|
| `src/config/app.config.ts` | modified | Defensive `import.meta.env` access; `resolveBackendMode()` (anything but `api` ⇒ `mock`) |
| `src/services/api/apiClient.ts` | rewritten | Typed fetch client: timeout, `ApiError.kind`, query encoding, GET-body guard, 204/non-JSON handling, relative base URL, 401 listener |
| `src/services/api/responseGuards.ts` | new | Minimal structural validation of API responses (`expectObject/Array/NullableObject/Paginated/AuthSession`) |
| `src/data/repositories/apiRepositories.ts` | rewritten | API adapters for all repository interfaces; GET query fix; 404⇒null; response guards; `setApiRepositoryClient()` for tests |
| `src/data/repositories/index.ts` | modified | `AppRepositories` type, `selectRepositories(mode)`, exports `storageWarning` (empty in API mode); Mock tool exports kept |
| `src/app/providers/AuthProvider.tsx` | modified | `status` incl. `unavailable`; `checkSession()`; `retrySessionCheck`; 401 listener; keep session on transient errors |
| `src/app/router/AppRouter.tsx` | modified | “سرور در دسترس نیست” + retry screen instead of redirecting to login on outages |
| `src/app/providers/MessagingProvider.tsx` | modified | Reject attachments in API mode; use server-returned message; toast on load failures |
| `src/services/storage/attachmentRepository.ts` | modified | Signed upload/download URL contract with field + https validation (not wired into UI) |
| `src/utils/safeUrl.ts` | new | `isSafeHttpUrl`, `safeImageSrc` |
| `src/features/chats/MessageBubble.tsx` | modified | Image previews go through `safeImageSrc` |
| `src/features/chats/MessengerWorkspace.tsx`, `Messenger.css` | modified | Composer textarea auto-grows (max 120 px, then scrolls) |
| `src/features/settings/MockToolsPanel.tsx` | modified | Null-narrowing for Mock stats (typecheck fix) |
| `package.json` | modified | `test` runs 5 new test files; new `typecheck:tests` script. No dependency changes |
| `tsconfig.test.json` | new | Typechecks `src` + `tests` |
| `tests/_fetchStub.ts` | new | Fetch stub/recorder (no network) |
| `tests/api-client.test.ts`, `repositories.test.ts`, `auth-session.test.ts`, `admin-roles.test.ts`, `attachments.test.ts` | new | 32 new test cases (34 total with existing `backend-readiness.test.ts`) |
| `tests/messenger.test.ts` | modified | Removed an unused type alias and an unused variable name only; no assertion changed |
| `docs/FRONTEND_VALIDATION_REPORT.md` | new | Full validation report |
| `docs/BACKEND_API_CONTRACT.md` | modified | Added Part A (core REST contract); old AI/analytics contract kept as Part B |
| `docs/FRONTEND_BACKEND_READINESS.md` | rewritten | Current architecture, auth states, security requirements |
| `docs/BACKEND_READINESS_VALIDATION.md` | modified | Marked superseded (kept for history) |

**Not modified (by requirement):** `src/data/mock/*` (incl. `users.mock.ts` admin), `src/data/repositories/mockRepositories.ts`, `src/permissions/*`, `package-lock.json`.

## 3. Bugs fixed (root cause → fix)
1. **Typecheck:** `storageWarning` imported by `ToastProvider` but not exported → exported from composition root.
2. **Typecheck:** `MockToolsPanel` used possibly-null stats → early return narrows type.
3. **Typecheck:** `demoCodeHint` missing on API recovery result type → adapter returns the interface type.
4. **Tests crashed:** `import.meta.env` undefined under tsx/Node → optional access.
5. **GET with body:** `listSchoolUsers` sent `{}` as a GET body (fetch throws) → `GET /users?schoolId=…`; client throws `ApiError(kind:'config')` for any GET body before sending.
6. **API client robustness:** no timeout; raw `TypeError` on network failure; JSON parse crash on 204/HTML errors; `new URL()` failed for relative base → fixed (default timeout 15 s).
7. **404 contract:** API find-one methods threw on 404 while interfaces return `null` → mapped to `null`.
8. **Unvalidated responses:** wrong shapes reached UI → guards raise `ApiError(kind:'parse')`.
9. **Outage = logout:** any session-check error became “logged out” → `unavailable` status + retry; `refreshSessionUser` keeps session on transient errors.
10. **Expired cookie undetected** → 401 on protected endpoints clears session; public auth endpoints (login, register, OTP, availability, recovery, reset, session check, logout) use `skipUnauthorizedHandler` so a wrong password is not “session expired”.
11. **Fake attachment send in API mode** → refused with Persian error; draft and attachments are kept.
12. **Server message ignored** → `sendMessage` uses `saveMessage()` return value (falls back to draft if `undefined`).
13. **Unhandled rejections on initial load** → caught + toast.
14. **Image `src` unrestricted** → raster `data:image/(png|jpeg|gif|webp|avif|bmp);base64`, `blob:`, `http(s):` only (SVG data URLs rejected).
15. **Signed URLs unvalidated** → required fields + `https:` only (`http:` only with explicit dev flag).
16. **Composer clipped long drafts** (seen at 360 px) → auto-grow.
17. **Tests not typechecked** → `tsconfig.test.json`.

## 4. Behaviour contracts to review
- **Error classification** (`apiClient.ts`): `isUnauthorizedError` = HTTP 401. `isTransientApiError` = `network`, `timeout`, 408, 429, ≥500.
- **Session check** (`AuthProvider.checkSession`): ok ⇒ session; `null`/401/204 ⇒ unauthenticated; transient ⇒ `unavailable`; parse/403/config/other ⇒ unauthenticated.
- **Mode selection:** `repositories` chosen once at startup; Mock and API sets share no objects; in API mode `getActiveSession()` returns `null` and nothing is persisted client-side.
- **Requests:** always `credentials: 'include'`; `Content-Type` only with a body; path ids `encodeURIComponent`-ed; `undefined`/`null` query values dropped.
- **Endpoint list:** see `docs/BACKEND_API_CONTRACT.md` Part A (auth, schools/users, conversations/messages, notifications, admin, attachments).

## 5. Administrator preservation
Unchanged: id `0f2a1001-7b4c-4c32-9a10-000000000001`, username `admin`, role `principal`, status `approved`, school `school-garous-01`, PBKDF2 verifier constant. `tests/admin-roles.test.ts` asserts these values, logs in as admin, and checks the persisted Mock store still contains the original verifier.

## 6. Test coverage added
| File | Cases | Covers |
|---|---|---|
| `api-client.test.ts` | 11 | URL/query encoding, relative base, unconfigured client, no GET body, credentials/headers, 204, error payload formats, non-JSON errors, parse error, network/timeout, 401 listener + opt-out, transient classification |
| `repositories.test.ts` | 9 | mode parsing, Mock/API separation, `listSchoolUsers` GET query, path encoding, 404⇒null, malformed responses, `hydrateSession` (401/204/valid/503), login 401 not treated as expiry |
| `auth-session.test.ts` | 4 | Mock restore/logout, API valid/expired, outage ⇒ unavailable, invalid ⇒ unauthenticated |
| `admin-roles.test.ts` | 4 | admin preservation, 5-role admin actions, scoped moderation, pending/rejected fallback |
| `attachments.test.ts` | 4 | unconfigured ⇒ explicit error, signed URL validation, unsafe schemes, image `src` filtering |

## 7. Manual / browser verification
- Playwright (Chromium, Mock mode, admin logged in) at 360, 375, 768, 1024, 1280, 1440 px over 14 screens (login, register, forgot password, chats, groups list, open group with 30 messages incl. a long unbroken URL, composer with long text, contacts, search, notifications, settings general/profile/Mock, admin). Result: no horizontal overflow, no console errors.
- API mode in browser: unreachable backend ⇒ unavailable screen with retry (user stays on route); stub backend returning 401 on `/auth/session` ⇒ redirect to login.

## 8. Not verified / limitations
- No real Hono/Supabase backend: live auth, cookies, CORS, CSRF, storage, realtime are **unverified**.
- Only Chromium; no physical devices/Capacitor build; dark theme not included in responsive sweep.
- Mock repository module is still bundled/evaluated in API mode (not used for data).
- Mock store keeps salted PBKDF2 verifiers in LocalStorage (Mock-only, pre-existing, documented).
- No attachment upload flow, realtime, or CSRF token header in API mode.
- `BACKEND_API_CONTRACT.md` Part B references `src/modules/ai-teacher`/`analytics` files that are not in the archive.

## 9. Suggested review checklist
- [ ] Re-run section 1 commands.
- [ ] Confirm `git diff`/file comparison shows no changes to `src/data/mock/*`, `mockRepositories.ts`, `src/permissions/*`.
- [ ] Review `apiClient.ts` error classification and the list of public endpoints using `skipUnauthorizedHandler`.
- [ ] Review `checkSession` mapping (is treating 403/parse as unauthenticated acceptable?).
- [ ] Check Part A endpoint paths/methods match the planned Hono routes.
- [ ] Confirm the API-mode attachment refusal is the desired interim behaviour.
