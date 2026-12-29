// Shared setup for the repository-level tests (no browser, no network).
import assert from 'node:assert/strict';

export const mem = new Map<string, string>();
Object.assign(globalThis, {
  window: {
    localStorage: {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    },
  },
});

/** Builds a checksum-valid Iranian national ID from a 9-digit prefix. */
export function nationalIdFrom(prefix9: string): string {
  let sum = 0;
  for (let i = 0; i < 9; i += 1) sum += Number(prefix9[i]) * (10 - i);
  const r = sum % 11;
  return prefix9 + String(r < 2 ? r : 11 - r);
}

export async function expectReject(promise: Promise<unknown>, pattern: RegExp, label: string): Promise<void> {
  try {
    await promise;
  } catch (e) {
    assert.match(e instanceof Error ? e.message : String(e), pattern, label);
    return;
  }
  assert.fail(`${label}: expected rejection`);
}

export function storageDump(): string {
  return Array.from(mem.entries()).map(([k, v]) => `${k}=${v}`).join('\n');
}

export async function loadRepos() {
  const { repositories } = await import('../src/data/repositories/mockRepositories');
  return repositories;
}

let counter = 0;
/** Registers an account through the real flow (OTP -> register). Leaves the new account logged in. */
export async function registerVia(
  r: Awaited<ReturnType<typeof loadRepos>>,
  role: 'student' | 'teacher' | 'principal' | 'student_affairs_deputy' | 'education_deputy',
  username: string,
  password = 'Passw0rd!x',
  schoolId = 'school-garous-01',
) {
  counter += 1;
  const email = `${username.toLowerCase()}@example.test`;
  const otp = await r.auth.sendEmailOtp(email, 'register');
  assert.ok(otp.demoCodeHint, 'mock mode must expose the demo code');
  return r.auth.registerAccount({
    role,
    schoolId,
    username,
    nationalId: nationalIdFrom(String(100000000 + counter * 7919).slice(0, 9)),
    email,
    phoneNumber: `0912${String(1000000 + counter).slice(0, 7)}`,
    emailOtpCode: otp.demoCodeHint!,
    password,
  });
}
