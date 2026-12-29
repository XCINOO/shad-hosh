import type { ISODateString, UUID } from '@/types/common.types';
import type { UserRole } from '@/types/user.types';

/**
 * Phase 4 — «معلم هوشمند» (Intelligent Teacher) contracts.
 * The AI engine is deliberately decoupled from the messaging backend: the UI
 * only talks to IAIService, and context arrives as a pre-authorized bundle.
 */

/** A message forwarded into the AI conversation, with its origin metadata. */
export interface AIForwardedMessage {
  messageId: UUID;
  conversationId: UUID;
  /** Title of the source conversation (empty when the reference is not shareable). */
  conversationTitle: string;
  senderName: string;
  senderRole?: UserRole;
  text: string;
  createdAt: ISODateString;
}

/** Structured, permission-scoped snapshot the orchestrator hands to the AI backend. */
export interface AIContextBundle {
  user: {
    id: UUID;
    displayName: string;
    role: UserRole;
    roleStatus: string;
    schoolName: string;
    gradeLevel?: string;
    className?: string;
    subject?: string;
  };
  education: {
    classes: { id: UUID; name: string; gradeLevel: string; field: string; studentCount: number }[];
    openAssignments: { id: UUID; title: string; className: string; dueAt?: string; maxPoints: number; status: string }[];
    upcomingExams: { id: UUID; title: string; className: string; scheduledAt?: string; status: string; questionCount: number }[];
    myGrades: { title: string; score: number; maxScore: number; sourceType: string; gradedAt: string }[];
    gradeAveragePercent: number | null;
    resourcesCount: number;
    /** Teacher-only: per-class submission stats (never other students' private rows). */
    classPerformance?: { className: string; submissions: number; graded: number; averageScore: number | null }[];
  };
  messaging: {
    /** Conversations the user is authorized to see (titles/types only — no message bodies). */
    conversations: { id: UUID; title: string; type: string }[];
    /** Recent messages of a conversation explicitly referenced by forwarded content. */
    focusConversation?: { id: UUID; title: string; recentMessages: { senderName: string; text: string; createdAt: string }[] };
  };
  /** Phase 6.1 — ranked long-term memories relevant to the current request. */
  memory?: {
    id: UUID;
    memoryType: string;
    category: string;
    content: string;
    source: string;
    importance: number;
  }[];
  /** Phase 6 — personalized learning slice (students only; teachers get class aggregates via education). */
  learning?: {
    strengths: string[];
    weaknesses: string[];
    insufficientData: string[];
    weakTopics: { subject: string; topic: string; avgPercent: number }[];
    goals: string[];
    overallPercent: number | null;
    explanationStyle: string;
    difficulty: number;
    dailyMinutes: number;
    nextTasks: { title: string; date: string; plannedMinutes: number; subject?: string }[];
  };
  /** Phase 7 — compact school-analytics slice for staff roles (never for students). */
  analytics?: {
    scope: 'school' | 'teacher';
    classCount: number;
    studentCount: number;
    gradedCount: number;
    avgPercent: number | null;
    assignmentCount: number;
    examCount: number;
    submissionRate: number | null;
    topSubjects: { subject: string; avgPercent: number | null; gradedCount: number }[];
    weakSubjects: { subject: string; avgPercent: number | null; gradedCount: number }[];
    riskCounts: { high: number; attention: number; insufficientData: number };
    openInterventions: number;
    period: string;
  };
  forwarded: AIForwardedMessage[];
}

export interface AIChatMessage {
  id: UUID;
  role: 'user' | 'assistant';
  text: string;
  createdAt: ISODateString;
  /** Present on user messages that carried forwarded messenger content. */
  forwarded?: AIForwardedMessage[];
  /** Set when the assistant reply failed — the UI offers a retry. */
  failed?: boolean;
}

export interface AIConversation {
  id: UUID;
  userId: UUID;
  messages: AIChatMessage[];
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export interface AIRequest {
  conversationId: UUID;
  userId: UUID;
  text: string;
  /** Recent history (bounded) so the model has conversational memory. */
  history: AIChatMessage[];
  context: AIContextBundle;
  /** Cancellation hook for the future streaming backend. */
  signal?: AbortSignal;
}

export interface AIResponse {
  text: string;
  /** Optional quick-reply chips the UI may render under the answer. */
  suggestions?: string[];
}

export interface IAIService {
  chat(request: AIRequest): Promise<AIResponse>;
}
