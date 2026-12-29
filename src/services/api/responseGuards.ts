import { normalizeRole } from '@/utils/roles';
import { ApiError } from './apiClient';
import type { PaginatedResult } from '@/types/common.types';
import type { AuthSession } from '@/types/user.types';

/**
 * Minimal structural checks for API responses. They catch contract drift (wrong shape, HTML error pages
 * returned with 200, missing fields) early with a clear error instead of crashing deep inside the UI.
 */
function invalid(path: string, expected: string): never {
  throw new ApiError(`پاسخ سرور برای ${path} معتبر نیست (انتظار: ${expected}).`, 200, undefined, 'parse');
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function expectObject<T>(value: unknown, path: string, requiredKeys: string[] = []): T {
  if (!isObject(value)) return invalid(path, 'object');
  for (const key of requiredKeys) if (!(key in value)) return invalid(path, `field "${key}"`);
  return value as T;
}

export function expectArray<T>(value: unknown, path: string, requiredKeys: string[] = []): T[] {
  if (!Array.isArray(value)) return invalid(path, 'array');
  value.forEach((item, i) => expectObject(item, `${path}[${i}]`, requiredKeys));
  return value as T[];
}

export function expectNullableObject<T>(value: unknown, path: string, requiredKeys: string[] = []): T | null {
  return value === null || value === undefined || value === '' ? null : expectObject<T>(value, path, requiredKeys);
}

export function expectPaginated<T>(value: unknown, path: string, itemKeys: string[] = []): PaginatedResult<T> {
  const page = expectObject<PaginatedResult<T>>(value, path, ['items', 'hasMore']);
  expectArray(page.items, `${path}.items`, itemKeys);
  if (typeof page.hasMore !== 'boolean') return invalid(path, 'boolean "hasMore"');
  return page;
}

export function expectAuthSession(value: unknown, path: string): AuthSession {
  const session = expectObject<AuthSession>(value, path, ['user']);
  expectObject(session.user, `${path}.user`, ['id', 'username', 'role', 'roleStatus', 'schoolId']);
  session.user.role = normalizeRole(session.user.role) as typeof session.user.role;
  return session;
}
