> **Superseded** by `docs/FRONTEND_VALIDATION_REPORT.md` (dependencies installed and all checks executed). Kept for history.

# Shad Hosh v7 — Backend Readiness Validation

Date: 2026-12-13

## Scope

Inspected the backend-ready archive against the supplied original frontend archive. Only two verified defects in the recent backend-readiness changes were fixed:

1. `src/config/app.config.ts` contained literal `\\n` characters between the new environment variable declaration and `APP_CONFIG`, which caused TypeScript parse errors. Replaced those literal sequences with actual line breaks.
2. `ApiUserRepository.listSchoolUsers()` passed `{}` as a GET request body. GET requests cannot carry a body in Fetch, and the school ID was therefore not reliably encoded as query parameters. It now passes `undefined` as the body and `{ schoolId }` as the query.

## Commands and results

| Command | Result |
|---|---|
| `npm ci` | **Blocked**: npm registry DNS resolution failed with `EAI_AGAIN registry.npmjs.org`; installation did not complete. Retried with `--prefer-offline --no-audit --no-fund`, also timed out. |
| `npm run typecheck` | **Blocked**: dependencies/type packages are incomplete (`TS2688` for `node`, `react`, `react-dom`, and other types). |
| `npm test` | **Blocked**: `tsx: not found`; test runner dependency was unavailable. |
| `npm run build` | **Blocked**: TypeScript could not resolve the missing type packages, so the production build did not reach Vite. |

No test or build is reported as passing. Runtime checks could not be completed because dependencies were unavailable.

## Static checks

- `src/data/repositories/mockRepositories.ts`: byte-for-byte unchanged from the supplied original archive.
- `src/data/mock/users.mock.ts`: byte-for-byte unchanged from the supplied original archive, including the administrator ID and PBKDF2 verifier constant.
- `tests/backend-readiness.test.ts` currently checks the unconfigured API client and `ApiError` status/payload. It does **not** yet exercise repository selection or the Fetch client's credentials/error flow.
- API repository selection, AuthProvider hydration, administrator login/permissions, and Mock regression behavior were not runtime-verified.
- No real backend connectivity is claimed. API routes, cookie issuance/validation, authorization, attachment signing, and Realtime remain backend dependencies.

## Credential storage note

Static inspection found no new code that stores raw passwords or access tokens in LocalStorage. However, the pre-existing Mock database persistence serializes `memoryStore`, which includes salted PBKDF2 password-verifier hashes. This behavior was preserved to avoid changing Mock functionality. These are not raw passwords or access tokens, but they are credential-derived sensitive data; a strict policy prohibiting all credential-derived data in LocalStorage would require a separately approved Mock-storage change.

## Validation status

**Not release-validated.** Re-run `npm ci`, `npm run typecheck`, `npm test`, and `npm run build` in an environment with working npm registry access. Then add/execute runtime tests for `VITE_BACKEND_MODE=mock` and `api`, API request `credentials: include`, session hydration, administrator login, and Mock regression before enabling API mode.
