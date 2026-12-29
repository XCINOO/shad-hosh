import type { UUID } from './common.types';

export interface School {
  id: UUID;
  name: string;
  city: string;
  province: string;
  educationLevel: 'elementary' | 'middle_high' | 'high_school' | 'complex';
  studentCount: number;
  teacherCount: number;
  isActive: boolean;
}
