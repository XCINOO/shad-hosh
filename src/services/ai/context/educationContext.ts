import { repositories } from '@/data/repositories';
import type { UserRole } from '@/types/user.types';
import type { AIContextBundle } from '../types';

const OVERSIGHT_ROLES: UserRole[] = ['principal', 'education_deputy', 'student_affairs_deputy'];

/**
 * EducationContextProvider — collects the educational slice through the
 * IEducationRepository, whose permission rules already scope every call
 * (students see only their own data; teachers only their own classes).
 */
export async function collectEducationContext(
  user: { role: UserRole },
): Promise<AIContextBundle['education']> {
  const edu = repositories.education;
  const now = Date.now();

  const classes = OVERSIGHT_ROLES.includes(user.role)
    ? await edu.listSchoolClasses()
    : await edu.listMyClasses();
  const className = (id: string) => classes.find((c) => c.id === id)?.name ?? '—';

  const assignments = await edu.listAssignments();
  const exams = await edu.listExams();

  const openAssignments = assignments
    .filter((a) => a.status === 'open')
    .map((a) => ({
      id: a.id,
      title: a.title,
      className: className(a.classId),
      dueAt: a.dueAt,
      maxPoints: a.maxPoints,
      status: a.dueAt && new Date(a.dueAt).getTime() < now ? 'سررسید گذشته' : 'open',
    }))
    .slice(0, 20);

  const upcomingExams = exams
    .filter((e) => e.status === 'scheduled' || e.status === 'open')
    .map((e) => ({
      id: e.id,
      title: e.title,
      className: className(e.classId),
      scheduledAt: e.scheduledAt,
      status: e.status,
      questionCount: e.questions.length,
    }))
    .slice(0, 20);

  let myGrades: AIContextBundle['education']['myGrades'] = [];
  let gradeAveragePercent: number | null = null;
  if (user.role === 'student') {
    const entries = await edu.getMyGrades();
    myGrades = entries.slice(0, 30).map((g) => ({
      title: g.title,
      score: g.score,
      maxScore: g.maxScore,
      sourceType: g.sourceType,
      gradedAt: g.gradedAt,
    }));
    const scored = entries.filter((g) => g.maxScore > 0);
    if (scored.length > 0) {
      gradeAveragePercent = Math.round(
        (scored.reduce((sum, g) => sum + (g.score / g.maxScore) * 100, 0) / scored.length) * 10,
      ) / 10;
    }
  }

  // Teacher-only aggregate: per-class submission stats for their own classes.
  // listSubmissions is already scoped by the repository — no other students'
  // private rows are reachable here beyond what the teacher may grade anyway.
  let classPerformance: AIContextBundle['education']['classPerformance'];
  if (user.role === 'teacher') {
    classPerformance = [];
    for (const cls of classes.slice(0, 10)) {
      const classAssignments = await edu.listAssignments(cls.id);
      let submissions = 0;
      let graded = 0;
      let scoreSum = 0;
      let scoreCount = 0;
      for (const a of classAssignments.slice(0, 15)) {
        const subs = await edu.listSubmissions(a.id);
        for (const s of subs) {
          submissions += 1;
          if (s.grade != null && a.maxPoints > 0) {
            graded += 1;
            scoreSum += (s.grade / a.maxPoints) * 100;
            scoreCount += 1;
          }
        }
      }
      classPerformance.push({
        className: cls.name,
        submissions,
        graded,
        averageScore: scoreCount > 0 ? Math.round((scoreSum / scoreCount) * 10) / 10 : null,
      });
    }
  }

  const resourcesCount = (await edu.listResources()).length;

  return {
    classes: classes.map((c) => ({
      id: c.id,
      name: c.name,
      gradeLevel: c.gradeLevel,
      field: c.field,
      studentCount: c.studentIds.length,
    })),
    openAssignments,
    upcomingExams,
    myGrades,
    gradeAveragePercent,
    resourcesCount,
    classPerformance,
  };
}
