import { apiRepositories } from './apiRepositories';
import { APP_CONFIG } from '@/config/app.config';
import { repositories as mockRepositories, storageWarning as mockStorageWarning } from './mockRepositories';
import type { IAdminRepository, IAuthRepository, IEducationRepository, IMessagingRepository, ISchoolRepository, IUserRepository } from './interfaces';
import type { AuthSession } from '@/types/user.types';

export type BackendMode = 'mock' | 'api';

/** Contract every repository set (Mock or API) satisfies. Features depend on this, never on a concrete class. */
export interface AppRepositories {
  schools: ISchoolRepository;
  /** `hydrateSession` exists only in API mode (cookie session); Mock mode restores via `getActiveSession()`. */
  auth: IAuthRepository & { hydrateSession?: () => Promise<AuthSession | null> };
  users: IUserRepository;
  messaging: IMessagingRepository;
  admin: IAdminRepository;
  education: IEducationRepository;
}

export function selectRepositories(mode: BackendMode): AppRepositories {
  return mode === 'api' ? apiRepositories : mockRepositories;
}

export const backendMode: BackendMode = APP_CONFIG.backendMode;
export const isMockMode = backendMode === 'mock';
/** The sole composition root used by application features/providers. */
export const repositories: AppRepositories = selectRepositories(backendMode);
/** Mock-store recovery warning; never shown in API mode (Mock data is not used there). */
export const storageWarning = isMockMode ? mockStorageWarning : '';

// Kept for existing developer UI compatibility; callers must gate these in API mode.
export { getMockStoreStats, resetMockData } from './mockRepositories';
