// `import.meta.env` only exists under Vite; tests and other runtimes must not crash on it.
const viteEnv = (import.meta as ImportMeta & { env?: Partial<ImportMetaEnv> }).env;
const configuredBackendMode = viteEnv?.VITE_BACKEND_MODE;
const isProdBuild = viteEnv?.PROD === true;

/**
 * 'mock'  = every service runs in the browser against LocalStorage (no real email, SMS, push or server).
 * 'api'   = the Node.js / Hono / Supabase backend.
 *
 * Unknown values fall back to `mock` in development only. In a production
 * build an unset/invalid VITE_BACKEND_MODE is a hard startup error — mock
 * data must never silently ship to production.
 */
export function resolveBackendMode(value: unknown): 'mock' | 'api' {
  const normalized = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (normalized === 'api' || normalized === 'mock') return normalized;
  if (isProdBuild) {
    throw new Error(
      'VITE_BACKEND_MODE must be explicitly set to "api" or "mock" for production builds. ' +
        'Refusing to start with an ambiguous backend mode.',
    );
  }
  return 'mock';
}

export const APP_CONFIG = {
  appNameFa: 'شاد هوش',
  appNameEn: 'Shad Hosh',
  taglineFa: 'پلتفرم ارتباطی و آموزشی هوشمند مدارس',
  initialSchoolId: 'school-garous-01',
  initialSchoolName: 'مدرسه دانش‌افزای گروس',
  version: '1.0.0',
  defaultTheme: 'light' as const,
  paginationPageSize: 25,
  supportedLocales: ['fa', 'en'] as const,
  /**
   * 'mock'  = every service runs in the browser against LocalStorage (no real email, SMS, push or server).
   * 'api'   = reserved for the future Node.js / Hono / Supabase backend.
   */
  backendMode: resolveBackendMode(configuredBackendMode),
  otpLength: 6,
  otpTtlSeconds: 300,
  otpResendSeconds: 30,
} as const;

export const IS_MOCK_BACKEND = APP_CONFIG.backendMode === 'mock';

export const ROUTES = {
  AUTH: '/auth',
  LOGIN: '/auth/login',
  REGISTER: '/auth/register',
  FORGOT_PASSWORD: '/auth/forgot-password',
  COMPLETE_PROFILE: '/auth/complete-profile',
  APP: '/app',
  CHATS: '/app/chats',
  GROUPS: '/app/groups',
  CHANNELS: '/app/channels',
  CONTACTS: '/app/contacts',
  SEARCH: '/app/search',
  NOTIFICATIONS: '/app/notifications',
  PROFILE: '/app/profile',
  SETTINGS: '/app/settings',
  ADMIN: '/app/admin',
  EDUCATION: '/app/education',
  ANALYTICS: '/app/analytics',
  ABOUT: '/app/about',
} as const;
