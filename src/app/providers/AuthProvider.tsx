import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { backendMode, repositories } from '@/data/repositories';
import { apiClient, isTransientApiError } from '@/services/api/apiClient';
import type { AuthSession, RegistrationPayload, UserProfile } from '@/types/user.types';

/**
 * - `loading`: initial session check in progress.
 * - `authenticated` / `unauthenticated`: confirmed by the active repository.
 * - `unavailable`: the server could not be reached (network/timeout/5xx). The user is NOT treated as logged out.
 */
export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated' | 'unavailable';

interface AuthContextValue {
  session: AuthSession | null;
  user: UserProfile | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  status: AuthStatus;
  /** Persian message for the last temporary session-check failure ('' when none). */
  sessionError: string;
  login: (username: string, password: string) => Promise<UserProfile>;
  register: (payload: RegistrationPayload) => Promise<UserProfile>;
  logout: () => void;
  updateProfile: (patch: Partial<UserProfile>) => Promise<UserProfile>;
  refreshSessionUser: () => void;
  /** Re-runs the session check after a temporary failure. */
  retrySessionCheck: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export type SessionCheckResult =
  | { kind: 'session'; session: AuthSession | null }
  | { kind: 'unavailable'; message: string };

/** Reads the current session from the active repository and classifies failures (pure; unit-tested). */
export async function checkSession(auth: typeof repositories.auth, mode: typeof backendMode): Promise<SessionCheckResult> {
  try {
    const session = mode === 'api' && auth.hydrateSession ? await auth.hydrateSession() : auth.getActiveSession();
    return { kind: 'session', session };
  } catch (error) {
    if (isTransientApiError(error)) {
      return { kind: 'unavailable', message: error instanceof Error ? error.message : 'سرور در دسترس نیست.' };
    }
    // Anything else (malformed response, unexpected 4xx, misconfiguration) cannot prove a valid session.
    return { kind: 'session', session: null };
  }
}

const SERVER_UNAVAILABLE = 'ارتباط با سرور برقرار نشد. دوباره تلاش کنید.';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [sessionError, setSessionError] = useState('');
  const checkIdRef = useRef(0);

  const applySession = useCallback((next: AuthSession | null) => {
    setSession(next);
    setStatus(next ? 'authenticated' : 'unauthenticated');
    setSessionError('');
  }, []);

  /** keepOnFailure: on a temporary failure keep the current session (refresh) instead of showing the outage state. */
  const runSessionCheck = useCallback(
    async (keepOnFailure: boolean) => {
      const checkId = ++checkIdRef.current;
      const result = await checkSession(repositories.auth, backendMode);
      if (checkId !== checkIdRef.current) return; // a newer check/login/logout superseded this one
      if (result.kind === 'session') {
        applySession(result.session);
        return;
      }
      setSessionError(result.message || SERVER_UNAVAILABLE);
      if (!keepOnFailure) setStatus('unavailable');
    },
    [applySession],
  );

  useEffect(() => {
    void runSessionCheck(false);
    return () => {
      checkIdRef.current += 1;
    };
  }, [runSessionCheck]);

  // API mode: any 401 from a protected endpoint means the cookie session expired or was revoked.
  useEffect(() => {
    if (backendMode !== 'api') return undefined;
    return apiClient.onUnauthorized(() => {
      checkIdRef.current += 1;
      applySession(null);
    });
  }, [applySession]);

  const login = useCallback(async (username: string, password: string) => {
    const nextSession = await repositories.auth.loginWithCredentials(username, password);
    checkIdRef.current += 1;
    applySession(nextSession);
    return nextSession.user;
  }, [applySession]);

  const register = useCallback(async (payload: RegistrationPayload) => {
    const nextSession = await repositories.auth.registerAccount(payload);
    checkIdRef.current += 1;
    applySession(nextSession);
    return nextSession.user;
  }, [applySession]);

  const logout = useCallback(() => {
    checkIdRef.current += 1;
    repositories.auth.logout();
    applySession(null);
  }, [applySession]);

  const updateProfile = useCallback(
    async (patch: Partial<UserProfile>) => {
      if (!session) throw new Error('نشست فعالی وجود ندارد.');
      const updated = await repositories.users.updateProfile(session.user.id, patch);
      setSession((prev) => (prev ? { ...prev, user: updated } : null));
      return updated;
    },
    [session],
  );

  const refreshSessionUser = useCallback(() => {
    void runSessionCheck(true);
  }, [runSessionCheck]);

  const retrySessionCheck = useCallback(() => {
    setStatus('loading');
    setSessionError('');
    void runSessionCheck(false);
  }, [runSessionCheck]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      isAuthenticated: Boolean(session),
      isInitializing: status === 'loading',
      status,
      sessionError,
      login,
      register,
      logout,
      updateProfile,
      refreshSessionUser,
      retrySessionCheck,
    }),
    [session, status, sessionError, login, register, logout, updateProfile, refreshSessionUser, retrySessionCheck],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
