import type { UserProfile } from '@/types/user.types';
import type { AIContextBundle } from '../types';

/** UserContextProvider — profile/role slice of the AI context bundle. */
export function collectUserContext(user: UserProfile): AIContextBundle['user'] {
  return {
    id: user.id,
    displayName: user.displayName,
    role: user.role,
    roleStatus: user.roleStatus,
    schoolName: user.schoolName,
    gradeLevel: user.gradeLevel,
    className: user.className,
    subject: user.subject,
  };
}
