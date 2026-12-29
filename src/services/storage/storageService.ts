/**
 * Platform-agnostic storage service ready to be backed by Capacitor Preferences on Android.
 * Security rule: Never persist sensitive data (national IDs, passwords, secret tokens).
 */
const FORBIDDEN_KEYS = ['nationalId', 'password', 'secret', 'token'];

export interface IStorageService {
  getItem<T>(key: string, fallback: T): T;
  setItem<T>(key: string, value: T): boolean;
  removeItem(key: string): void;
}

class WebStorageService implements IStorageService {
  private readonly prefix = 'shadhosh_v1_';

  private assertSafeKey(key: string): void {
    const lower = key.toLowerCase();
    for (const forbidden of FORBIDDEN_KEYS) {
      if (lower.includes(forbidden.toLowerCase())) {
        throw new Error(`Refusing to persist sensitive key "${key}" in client storage.`);
      }
    }
  }

  getItem<T>(key: string, fallback: T): T {
    this.assertSafeKey(key);
    try {
      const raw = window.localStorage.getItem(`${this.prefix}${key}`);
      if (!raw) return fallback;
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }

  setItem<T>(key: string, value: T): boolean {
    this.assertSafeKey(key);
    try {
      window.localStorage.setItem(`${this.prefix}${key}`, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }

  removeItem(key: string): void {
    try {
      window.localStorage.removeItem(`${this.prefix}${key}`);
    } catch {
      // Ignore storage errors
    }
  }
}

export const storageService: IStorageService = new WebStorageService();
