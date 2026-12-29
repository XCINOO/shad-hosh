import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { repositories } from '@/data/repositories';
import { hasPermission } from '@/permissions/permissionChecker';
import { useAuth } from './AuthProvider';
import type {
  Assignment,
  Exam,
  GradeEntry,
  LearningResource,
  ScheduleSlot,
  SchoolClass,
} from '@/types/education.types';
import type { UUID } from '@/types/common.types';

interface EducationContextValue {
  classes: SchoolClass[];
  assignments: Assignment[];
  exams: Exam[];
  resources: LearningResource[];
  schedule: ScheduleSlot[];
  myGrades: GradeEntry[];
  isLoading: boolean;
  refresh: () => Promise<void>;
  /** True when the actor may manage (edit/members/content) the given class. */
  canManageClass: (cls: SchoolClass) => boolean;
  isClassStudent: (cls: SchoolClass) => boolean;
  isClassTeacher: (cls: SchoolClass) => boolean;
  /** Display name lookup for member/teacher ids (directory users only). */
  userName: (userId: UUID) => string;
}

const EducationContext = createContext<EducationContextValue | null>(null);

const EMPTY: Pick<
  EducationContextValue,
  'classes' | 'assignments' | 'exams' | 'resources' | 'schedule' | 'myGrades'
> = { classes: [], assignments: [], exams: [], resources: [], schedule: [], myGrades: [] };

export const EducationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [state, setState] = useState(EMPTY);
  const [isLoading, setIsLoading] = useState(false);
  const [names, setNames] = useState<Map<UUID, string>>(new Map());

  const refresh = useCallback(async () => {
    if (!user) {
      setState(EMPTY);
      return;
    }
    setIsLoading(true);
    try {
      const oversight =
        user.role === 'principal' || user.role === 'education_deputy' || user.role === 'student_affairs_deputy';
      const [myClasses, schoolClasses, assignments, exams, resources, schedule, myGrades, directory] =
        await Promise.all([
          repositories.education.listMyClasses(),
          oversight ? repositories.education.listSchoolClasses() : Promise.resolve([]),
          repositories.education.listAssignments(),
          repositories.education.listExams(),
          repositories.education.listResources(),
          repositories.education.listSchedule(),
          repositories.education.getMyGrades(),
          repositories.users.listSchoolDirectory(user.schoolId),
        ]);
      const classMap = new Map<string, SchoolClass>();
      for (const c of [...myClasses, ...schoolClasses]) classMap.set(c.id, c);
      setNames(new Map(directory.map((u) => [u.id, u.displayName])));
      setState({
        classes: [...classMap.values()],
        assignments,
        exams,
        resources,
        schedule,
        myGrades,
      });
    } finally {
      setIsLoading(false);
    }
  }, [user?.id, user?.role, user?.schoolId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo<EducationContextValue>(() => {
    const isClassTeacher = (cls: SchoolClass) => Boolean(user && cls.teacherIds.includes(user.id));
    const isClassStudent = (cls: SchoolClass) => Boolean(user && cls.studentIds.includes(user.id));
    const canManageClass = (cls: SchoolClass) =>
      Boolean(user && hasPermission(user, 'manage_class', { classId: cls.id, isClassTeacher: isClassTeacher(cls) }));
    return {
      ...state,
      isLoading,
      refresh,
      canManageClass,
      isClassStudent,
      isClassTeacher,
      userName: (id) => names.get(id) ?? 'کاربر',
    };
  }, [state, isLoading, refresh, names, user]);

  return <EducationContext.Provider value={value}>{children}</EducationContext.Provider>;
};

export function useEducation(): EducationContextValue {
  const ctx = useContext(EducationContext);
  if (!ctx) throw new Error('useEducation must be used inside EducationProvider');
  return ctx;
}
