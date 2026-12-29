import type { ISODateString, UUID } from './common.types';

/** Educational core (Phase 4). All entities are school-scoped; access is enforced by the repository layer. */

export interface SchoolClass {
  id: UUID;
  schoolId: UUID;
  name: string;
  /** پایه تحصیلی، مثلا «هفتم» */
  gradeLevel: string;
  /** رشته/موضوع، مثلا «ریاضی» */
  field: string;
  description: string;
  /** Teachers allowed to manage this class (creator is always included). */
  teacherIds: UUID[];
  /** Enrolled students. */
  studentIds: UUID[];
  /** Dedicated class group conversation, created lazily via ensureClassConversation. */
  conversationId?: UUID;
  createdBy: UUID;
  createdAt: ISODateString;
}

export interface ClassAttachment {
  name: string;
  sizeBytes: number;
  mimeType?: string;
}

export interface Assignment {
  id: UUID;
  schoolId: UUID;
  classId: UUID;
  title: string;
  description: string;
  dueAt?: ISODateString;
  maxPoints: number;
  attachment?: ClassAttachment;
  status: 'open' | 'closed';
  createdBy: UUID;
  createdByName: string;
  createdAt: ISODateString;
}

export interface AssignmentSubmission {
  id: UUID;
  assignmentId: UUID;
  studentId: UUID;
  studentName: string;
  text: string;
  attachment?: ClassAttachment;
  submittedAt: ISODateString;
  grade?: number;
  feedback?: string;
  gradedBy?: UUID;
  gradedAt?: ISODateString;
}

export type ExamQuestionKind = 'mcq' | 'essay';

export interface ExamQuestion {
  id: UUID;
  kind: ExamQuestionKind;
  text: string;
  /** MCQ only: exactly 4 options (index 0..3). */
  options?: string[];
  /** MCQ only: index of the correct option. Never exposed to students before grading. */
  correctOptionIndex?: number;
  points: number;
}

export type ExamStatus = 'draft' | 'scheduled' | 'open' | 'closed';

export interface Exam {
  id: UUID;
  schoolId: UUID;
  classId: UUID;
  title: string;
  description: string;
  /** ISO datetime; when set the exam auto-opens/closes around it (mock keeps it informational). */
  scheduledAt?: ISODateString;
  durationMinutes: number;
  status: ExamStatus;
  questions: ExamQuestion[];
  createdBy: UUID;
  createdByName: string;
  createdAt: ISODateString;
}

/** Student-facing exam view: correct answers are stripped. */
export type StudentExam = Omit<Exam, 'questions'> & {
  questions: Omit<ExamQuestion, 'correctOptionIndex'>[];
};

export interface ExamAnswer {
  questionId: UUID;
  optionIndex?: number;
  text?: string;
}

export type ExamAttemptStatus = 'in_progress' | 'submitted' | 'graded';

export interface ExamAttempt {
  id: UUID;
  examId: UUID;
  studentId: UUID;
  studentName: string;
  answers: ExamAnswer[];
  startedAt: ISODateString;
  submittedAt?: ISODateString;
  /** Auto-graded MCQ score (null until submission). */
  mcqScore?: number;
  /** Teacher-graded essay score (null until graded). */
  essayScore?: number;
  totalScore?: number;
  maxScore: number;
  status: ExamAttemptStatus;
  gradedBy?: UUID;
  gradedAt?: ISODateString;
}

export type ResourceKind = 'pdf' | 'image' | 'file' | 'link';

export interface LearningResource {
  id: UUID;
  schoolId: UUID;
  /** Optional class scope; undefined = school-wide for the grade/subject. */
  classId?: UUID;
  title: string;
  description: string;
  kind: ResourceKind;
  /** 'link' resources only. */
  url?: string;
  /** Uploaded-file resources only (mock stores metadata; real upload arrives with the API adapter). */
  fileName?: string;
  sizeBytes?: number;
  mimeType?: string;
  gradeLevel?: string;
  subject?: string;
  createdBy: UUID;
  createdByName: string;
  createdAt: ISODateString;
}

/** Persian week: 0 = شنبه … 6 = جمعه */
export type WeekDay = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface ScheduleSlot {
  id: UUID;
  schoolId: UUID;
  classId: UUID;
  dayOfWeek: WeekDay;
  /** 'HH:MM' 24h */
  startTime: string;
  endTime: string;
  lessonName: string;
}

export interface GradeEntry {
  id: UUID;
  schoolId: UUID;
  classId: UUID;
  studentId: UUID;
  studentName: string;
  sourceType: 'assignment' | 'exam';
  sourceId: UUID;
  title: string;
  score: number;
  maxScore: number;
  gradedAt: ISODateString;
}
