import { apiClient } from '@/services/api/apiClient';
import { backendMode } from '@/data/repositories';
import { storageService } from '@/services/storage/storageService';
import type { UUID } from '@/types/common.types';
import type {
  Intervention,
  InterventionEffectiveness,
  InterventionEvent,
  InterventionFollowUp,
  InterventionStatus,
} from './types';

/**
 * Intervention store (Phase 7). Two backends behind one interface:
 *  - ApiInterventionBackend → /analytics/interventions on the Hono backend
 *    (real Postgres + server-side permission checks + audit events).
 *  - MockInterventionBackend → storageService (dev/mock mode only).
 * In API mode the server enforces who may see/edit each record; the client
 * never sends a user id.
 */

export interface InterventionInput {
  studentId?: UUID | null;
  studentName?: string | null;
  className?: string | null;
  title: string;
  description?: string;
  actions?: string[];
  assigneeId?: UUID | null;
  dueDate?: string | null;
  reviewDate?: string | null;
}

export interface IInterventionBackend {
  list(opts?: { studentId?: UUID; status?: InterventionStatus }): Promise<Intervention[]>;
  get(id: UUID): Promise<(Intervention & { events?: InterventionEvent[] }) | null>;
  create(input: InterventionInput): Promise<Intervention>;
  update(id: UUID, patch: Partial<InterventionInput & { effectiveness: InterventionEffectiveness }>): Promise<Intervention>;
  setStatus(id: UUID, status: InterventionStatus): Promise<Intervention>;
  addFollowUp(id: UUID, note: string): Promise<Intervention>;
  events(id: UUID): Promise<InterventionEvent[]>;
  exportCsv(): Promise<string>;
}

// ---------- Mock backend (dev only) ----------

const MOCK_KEY = 'analytics_interventions';
const MAX_MOCK = 500;

interface StoredIntervention extends Intervention {
  events: InterventionEvent[];
}

function loadMock(schoolId: UUID): StoredIntervention[] {
  const all = storageService.getItem<Record<UUID, StoredIntervention[]>>(MOCK_KEY, {});
  return all[schoolId] ?? [];
}

function saveMock(schoolId: UUID, items: StoredIntervention[]): void {
  const all = storageService.getItem<Record<UUID, StoredIntervention[]>>(MOCK_KEY, {});
  all[schoolId] = items.slice(-MAX_MOCK);
  storageService.setItem(MOCK_KEY, all);
}

function event(id: UUID, kind: string, actorId: UUID | null, detail?: unknown, at?: string): InterventionEvent {
  return { id: `${id}-ev-${Math.random().toString(36).slice(2, 10)}` as UUID, interventionId: id, actorId, event: kind, detail, createdAt: at ?? new Date().toISOString() };
}

class MockInterventionBackend implements IInterventionBackend {
  constructor(private readonly schoolId: UUID, private readonly actorId: UUID) {}

  private mutate(fn: (items: StoredIntervention[]) => StoredIntervention | null): StoredIntervention | null {
    const items = loadMock(this.schoolId);
    const res = fn(items);
    saveMock(this.schoolId, items);
    return res;
  }

  async list(opts?: { studentId?: UUID; status?: InterventionStatus }) {
    return loadMock(this.schoolId).filter(
      (i) => (!opts?.studentId || i.studentId === opts.studentId) && (!opts?.status || i.status === opts.status),
    );
  }

  async get(id: UUID) {
    return loadMock(this.schoolId).find((i) => i.id === id) ?? null;
  }

  async create(input: InterventionInput): Promise<Intervention> {
    const now = new Date().toISOString();
    return this.mutate((items) => {
      const id = `iv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` as UUID;
      const row: StoredIntervention = {
        id,
        schoolId: this.schoolId,
        studentId: input.studentId ?? null,
        studentName: input.studentName ?? null,
        className: input.className ?? null,
        title: input.title,
        description: input.description ?? '',
        actions: input.actions ?? [],
        assigneeId: input.assigneeId ?? null,
        status: 'open',
        dueDate: input.dueDate ?? null,
        reviewDate: input.reviewDate ?? null,
        followUps: [],
        effectiveness: 'unknown',
        createdBy: this.actorId,
        createdAt: now,
        updatedAt: now,
        events: [event(id, 'created', this.actorId)],
      };
      items.unshift(row);
      return row;
    }) as Intervention;
  }

  async update(id: UUID, patch: Partial<InterventionInput & { effectiveness: InterventionEffectiveness }>) {
    return this.mutate((items) => {
      const i = items.find((x) => x.id === id);
      if (!i) return null;
      Object.assign(i, {
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        ...(patch.actions !== undefined ? { actions: patch.actions } : {}),
        ...(patch.assigneeId !== undefined ? { assigneeId: patch.assigneeId } : {}),
        ...(patch.dueDate !== undefined ? { dueDate: patch.dueDate } : {}),
        ...(patch.reviewDate !== undefined ? { reviewDate: patch.reviewDate } : {}),
        ...(patch.studentId !== undefined ? { studentId: patch.studentId } : {}),
        ...(patch.studentName !== undefined ? { studentName: patch.studentName } : {}),
        ...(patch.className !== undefined ? { className: patch.className } : {}),
        ...(patch.effectiveness !== undefined ? { effectiveness: patch.effectiveness } : {}),
        updatedAt: new Date().toISOString(),
      });
      i.events.push(event(id, 'updated', this.actorId, { fields: Object.keys(patch) }));
      return i;
    }) as Intervention;
  }

  async setStatus(id: UUID, status: InterventionStatus) {
    return this.mutate((items) => {
      const i = items.find((x) => x.id === id);
      if (!i) return null;
      i.status = status;
      i.updatedAt = new Date().toISOString();
      i.events.push(event(id, `status:${status}` as InterventionEvent['event'], this.actorId));
      return i;
    }) as Intervention;
  }

  async addFollowUp(id: UUID, note: string) {
    return this.mutate((items) => {
      const i = items.find((x) => x.id === id);
      if (!i) return null;
      const fu: InterventionFollowUp = { at: new Date().toISOString(), note, actorId: this.actorId };
      i.followUps = [...i.followUps, fu];
      i.updatedAt = fu.at;
      i.events.push(event(id, 'follow_up', this.actorId, { note }));
      return i;
    }) as Intervention;
  }

  async events(id: UUID) {
    return loadMock(this.schoolId).find((i) => i.id === id)?.events ?? [];
  }

  async exportCsv() {
    const rows = await this.list();
    return toCsv([
      ['title', 'student', 'class', 'status', 'effectiveness', 'due_date', 'review_date', 'created_at', 'follow_ups'],
      ...rows.map((r) => [
        r.title, r.studentName ?? '', r.className ?? '', r.status, r.effectiveness,
        r.dueDate ?? '', r.reviewDate ?? '', r.createdAt, r.followUps.length,
      ]),
    ]);
  }
}

// ---------- API backend ----------

interface ApiInterventionRow {
  id: string;
  school_id: string;
  student_id: string | null;
  student_label: string | null;
  class_label: string | null;
  title: string;
  description: string;
  actions: string[];
  assignee_id: string | null;
  status: InterventionStatus;
  due_date: string | null;
  review_date: string | null;
  follow_ups: { at: string; note: string; actorId?: string | null }[];
  effectiveness: InterventionEffectiveness;
  created_by: string;
  created_at: string;
  updated_at: string;
}

function fromRow(r: ApiInterventionRow): Intervention {
  return {
    id: r.id as UUID,
    schoolId: r.school_id as UUID,
    studentId: (r.student_id as UUID | null) ?? null,
    studentName: r.student_label,
    className: r.class_label,
    title: r.title,
    description: r.description,
    actions: r.actions ?? [],
    assigneeId: (r.assignee_id as UUID | null) ?? null,
    status: r.status,
    dueDate: r.due_date,
    reviewDate: r.review_date,
    followUps: (r.follow_ups ?? []).map((f) => ({ at: f.at, note: f.note, actorId: (f.actorId as UUID | null) ?? null })),
    effectiveness: r.effectiveness,
    createdBy: r.created_by as UUID,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

class ApiInterventionBackend implements IInterventionBackend {
  async list(opts?: { studentId?: UUID; status?: InterventionStatus }) {
    const rows = await apiClient.request<ApiInterventionRow[]>({
      method: 'GET',
      path: '/analytics/interventions',
      query: {
        ...(opts?.studentId ? { studentId: opts.studentId } : {}),
        ...(opts?.status ? { status: opts.status } : {}),
      },
    });
    return (rows ?? []).map(fromRow);
  }

  async get(id: UUID) {
    const r = await apiClient.request<ApiInterventionRow & { events?: InterventionEvent[] }>({
      method: 'GET',
      path: `/analytics/interventions/${id}`,
    });
    if (!r) return null;
    return { ...fromRow(r), events: r.events };
  }

  async create(input: InterventionInput) {
    const r = await apiClient.request<ApiInterventionRow>({
      method: 'POST',
      path: '/analytics/interventions',
      body: {
        studentId: input.studentId ?? null,
        studentLabel: input.studentName ?? null,
        classLabel: input.className ?? null,
        title: input.title,
        description: input.description ?? '',
        actions: input.actions ?? [],
        assigneeId: input.assigneeId ?? null,
        dueDate: input.dueDate ?? null,
        reviewDate: input.reviewDate ?? null,
      },
    });
    return fromRow(r);
  }

  async update(id: UUID, patch: Partial<InterventionInput & { effectiveness: InterventionEffectiveness }>) {
    const r = await apiClient.request<ApiInterventionRow>({
      method: 'PATCH',
      path: `/analytics/interventions/${id}`,
      body: {
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        ...(patch.actions !== undefined ? { actions: patch.actions } : {}),
        ...(patch.assigneeId !== undefined ? { assigneeId: patch.assigneeId } : {}),
        ...(patch.dueDate !== undefined ? { dueDate: patch.dueDate } : {}),
        ...(patch.reviewDate !== undefined ? { reviewDate: patch.reviewDate } : {}),
        ...(patch.effectiveness !== undefined ? { effectiveness: patch.effectiveness } : {}),
      },
    });
    return fromRow(r);
  }

  async setStatus(id: UUID, status: InterventionStatus) {
    const r = await apiClient.request<ApiInterventionRow>({
      method: 'POST',
      path: `/analytics/interventions/${id}/status`,
      body: { status },
    });
    return fromRow(r);
  }

  async addFollowUp(id: UUID, note: string) {
    const r = await apiClient.request<ApiInterventionRow>({
      method: 'POST',
      path: `/analytics/interventions/${id}/follow-ups`,
      body: { note },
    });
    return fromRow(r);
  }

  async events(id: UUID) {
    const rows = await apiClient.request<InterventionEvent[]>({
      method: 'GET',
      path: `/analytics/interventions/${id}/events`,
    });
    return rows ?? [];
  }

  async exportCsv() {
    // Server-side export keeps permission checks authoritative.
    return apiClient.request<string>({ method: 'GET', path: '/analytics/interventions/export.csv' });
  }
}

export function interventionBackend(schoolId: UUID, actorId: UUID): IInterventionBackend {
  return backendMode === 'api' ? new ApiInterventionBackend() : new MockInterventionBackend(schoolId, actorId);
}

// ---------- CSV helpers (shared by reports + intervention export) ----------

export function csvEscape(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return rows.map((r) => r.map(csvEscape).join(',')).join('\n');
}

export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
