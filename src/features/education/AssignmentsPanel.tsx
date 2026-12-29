import React, { useEffect, useMemo, useState } from 'react';
import { ClipboardList, Paperclip, Plus } from 'lucide-react';
import { useAuth } from '@/app/providers/AuthProvider';
import { useEducation } from '@/app/providers/EducationProvider';
import { useToast } from '@/app/providers/ToastProvider';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadingState } from '@/components/common/LoadingState';
import { ModalDialog } from '@/components/dialogs/ModalDialog';
import { repositories } from '@/data/repositories';
import type { AssignmentSubmission, SchoolClass } from '@/types/education.types';
import { formatDateFa, formatFileSize, toPersianDigits } from '@/utils/format';

const inputStyle: React.CSSProperties = { width: '100%' };

function classNameOf(classes: SchoolClass[], id: string): string {
  return classes.find((c) => c.id === id)?.name ?? 'کلاس حذف‌شده';
}

export const AssignmentsPanel: React.FC = () => {
  const { user } = useAuth();
  const edu = useEducation();
  const { showToast } = useToast();

  const [classFilter, setClassFilter] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [submissions, setSubmissions] = useState<AssignmentSubmission[]>([]);
  const [subsLoading, setSubsLoading] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState({ classId: '', title: '', description: '', dueAt: '', maxPoints: '20' });
  const [answerText, setAnswerText] = useState('');
  const [answerFile, setAnswerFile] = useState<File | null>(null);
  const [gradeDrafts, setGradeDrafts] = useState<Record<string, { score: string; feedback: string }>>({});

  const assignments = useMemo(
    () => edu.assignments.filter((a) => !classFilter || a.classId === classFilter),
    [edu.assignments, classFilter],
  );

  const openAssignment = assignments.find((a) => a.id === openId) ?? null;
  const openClass = openAssignment ? edu.classes.find((c) => c.id === openAssignment.classId) : undefined;
  const canManageOpen = openClass ? edu.canManageClass(openClass) : false;
  const isStudentOfOpen = openClass ? edu.isClassStudent(openClass) : false;

  const loadSubmissions = async (assignmentId: string) => {
    setSubsLoading(true);
    try {
      setSubmissions(await repositories.education.listSubmissions(assignmentId));
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'خطا در بارگذاری پاسخ‌ها.', 'danger');
      setSubmissions([]);
    } finally {
      setSubsLoading(false);
    }
  };

  useEffect(() => {
    if (openId && canManageOpen) void loadSubmissions(openId);
    else setSubmissions([]);
    setAnswerText('');
    setAnswerFile(null);
    setGradeDrafts({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId, canManageOpen]);

  const mySubmission = isStudentOfOpen && openAssignment
    ? submissions.find((s) => s.studentId === user?.id)
    : undefined;

  const run = async (fn: () => Promise<unknown>, okMsg: string, closeModal = false) => {
    setBusy(true);
    try {
      await fn();
      await edu.refresh();
      if (openId) await loadSubmissions(openId);
      showToast(okMsg, 'success');
      if (closeModal) setShowCreate(false);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'عملیات ناموفق بود.', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const managedClasses = edu.classes.filter((c) => edu.canManageClass(c));

  const submitAnswer = () =>
    openAssignment &&
    run(async () => {
      await repositories.education.submitAssignment(openAssignment.id, {
        text: answerText,
        attachment: answerFile ? { name: answerFile.name, sizeBytes: answerFile.size, mimeType: answerFile.type } : undefined,
      });
    }, 'پاسخ شما ثبت شد.');

  const saveGrade = (sub: AssignmentSubmission) => {
    const draft = gradeDrafts[sub.id];
    if (!draft) return;
    const score = Number(draft.score);
    return run(async () => {
      await repositories.education.gradeSubmission(sub.id, { score, feedback: draft.feedback || undefined });
    }, 'نمره ثبت شد.');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="edu-row">
        <select className="sh-select" style={{ maxWidth: 260 }} value={classFilter} onChange={(e) => setClassFilter(e.target.value)}>
          <option value="">همه کلاس‌ها</option>
          {edu.classes.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        {managedClasses.length > 0 && (
          <button
            type="button"
            className="sh-btn sh-btn--primary sh-btn--sm"
            onClick={() => {
              setForm({ classId: managedClasses[0]?.id ?? '', title: '', description: '', dueAt: '', maxPoints: '20' });
              setShowCreate(true);
            }}
          >
            <Plus size={15} /> تکلیف جدید
          </button>
        )}
      </div>

      {assignments.length === 0 ? (
        <EmptyState icon={ClipboardList} title="تکلیفی یافت نشد" description="تکالیف منتشرشده در کلاس‌های شما اینجا نمایش داده می‌شود." />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {assignments.map((a) => {
            const cls = edu.classes.find((c) => c.id === a.classId);
            const managed = cls ? edu.canManageClass(cls) : false;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => setOpenId(a.id === openId ? null : a.id)}
                className="sh-card sh-card--padded"
                style={{ textAlign: 'start', cursor: 'pointer', border: a.id === openId ? '1px solid var(--sh-brand-500, #6d28d9)' : undefined }}
              >
                <div className="edu-row">
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ fontSize: 'var(--sh-text-sm)' }}>{a.title}</strong>
                    <div className="edu-meta" style={{ marginTop: 4 }}>
                      {classNameOf(edu.classes, a.classId)} · {a.createdByName} · {formatDateFa(a.createdAt)}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span className={`sh-badge ${a.status === 'open' ? 'sh-badge--success' : 'sh-badge--neutral'}`}>
                      {a.status === 'open' ? 'باز' : 'بسته'}
                    </span>
                    <span className="sh-badge sh-badge--info">{toPersianDigits(a.maxPoints)} نمره</span>
                    {a.dueAt && <span className="sh-badge sh-badge--warning">تحویل: {formatDateFa(a.dueAt)}</span>}
                    {managed && <span className="edu-meta">مدیریت</span>}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Assignment detail */}
      {openAssignment && openClass && (
        <div className="sh-card sh-card--padded">
          <div className="edu-row" style={{ alignItems: 'flex-start' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 'var(--sh-text-md)' }}>{openAssignment.title}</h3>
              <div className="edu-meta" style={{ marginTop: 4 }}>
                {openClass.name} · حداکثر {toPersianDigits(openAssignment.maxPoints)} نمره
                {openAssignment.dueAt ? ` · مهلت: ${formatDateFa(openAssignment.dueAt)}` : ''}
              </div>
            </div>
            {canManageOpen && openAssignment.status === 'open' && (
              <button
                type="button"
                className="sh-btn sh-btn--ghost sh-btn--sm"
                disabled={busy}
                onClick={() => void run(() => repositories.education.closeAssignment(openAssignment.id), 'تکلیف بسته شد.')}
              >
                بستن تکلیف
              </button>
            )}
          </div>
          <p style={{ margin: '10px 0', fontSize: 'var(--sh-text-sm)', whiteSpace: 'pre-wrap' }}>{openAssignment.description}</p>
          {openAssignment.attachment && (
            <div className="edu-meta" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Paperclip size={13} /> {openAssignment.attachment.name} ({formatFileSize(openAssignment.attachment.sizeBytes)})
            </div>
          )}

          {/* Student: own submission */}
          {isStudentOfOpen && openAssignment.status === 'open' && (
            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {mySubmission?.grade !== undefined ? (
                <div className="sh-card" style={{ padding: 12, background: 'var(--sh-bg-subtle)' }}>
                  <div><strong>نمره:</strong> {toPersianDigits(mySubmission.grade)} از {toPersianDigits(openAssignment.maxPoints)}</div>
                  {mySubmission.feedback && <div className="edu-meta" style={{ marginTop: 4 }}>بازخورد: {mySubmission.feedback}</div>}
                </div>
              ) : (
                <>
                  <label className="edu-label">پاسخ شما
                    <textarea className="sh-input" rows={4} value={answerText} onChange={(e) => setAnswerText(e.target.value)} placeholder="پاسخ متنی..." />
                  </label>
                  <div className="edu-row">
                    <label className="edu-label" style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                      <Paperclip size={14} />
                      {answerFile ? answerFile.name : 'پیوست فایل (اختیاری)'}
                      <input type="file" hidden onChange={(e) => setAnswerFile(e.target.files?.[0] ?? null)} />
                    </label>
                    <button
                      type="button"
                      className="sh-btn sh-btn--primary sh-btn--sm"
                      disabled={busy || (!answerText.trim() && !answerFile)}
                      onClick={() => void submitAnswer()}
                    >
                      {mySubmission ? 'ویرایش پاسخ' : 'ارسال پاسخ'}
                    </button>
                  </div>
                  {mySubmission && <span className="edu-meta">پاسخ قبلی شما: {formatDateFa(mySubmission.submittedAt)}</span>}
                </>
              )}
            </div>
          )}

          {/* Teacher: submissions + grading */}
          {canManageOpen && (
            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="edu-label">پاسخ‌های دانش‌آموزان</div>
              {subsLoading ? (
                <LoadingState label="در حال بارگذاری پاسخ‌ها..." />
              ) : submissions.length === 0 ? (
                <span className="edu-meta">هنوز پاسخی ثبت نشده است.</span>
              ) : (
                submissions.map((sub) => {
                  const draft = gradeDrafts[sub.id] ?? { score: sub.grade !== undefined ? String(sub.grade) : '', feedback: sub.feedback ?? '' };
                  return (
                    <div key={sub.id} className="sh-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div className="edu-row">
                        <strong style={{ fontSize: 'var(--sh-text-sm)' }}>{sub.studentName}</strong>
                        <span className="edu-meta">{formatDateFa(sub.submittedAt)}</span>
                      </div>
                      {sub.text && <p style={{ margin: 0, fontSize: 'var(--sh-text-sm)', whiteSpace: 'pre-wrap' }}>{sub.text}</p>}
                      {sub.attachment && (
                        <span className="edu-meta"><Paperclip size={12} /> {sub.attachment.name} ({formatFileSize(sub.attachment.sizeBytes)})</span>
                      )}
                      {sub.grade !== undefined ? (
                        <div className="edu-meta">
                          نمره: {toPersianDigits(sub.grade)} از {toPersianDigits(openAssignment.maxPoints)}
                          {sub.feedback ? ` — بازخورد: ${sub.feedback}` : ''}
                        </div>
                      ) : (
                        <div className="edu-row">
                          <input
                            className="sh-input"
                            style={{ maxWidth: 110 }}
                            type="number"
                            min={0}
                            max={openAssignment.maxPoints}
                            placeholder="نمره"
                            value={draft.score}
                            onChange={(e) => setGradeDrafts({ ...gradeDrafts, [sub.id]: { ...draft, score: e.target.value } })}
                          />
                          <input
                            className="sh-input"
                            style={{ flex: 1, minWidth: 140 }}
                            placeholder="بازخورد (اختیاری)"
                            value={draft.feedback}
                            onChange={(e) => setGradeDrafts({ ...gradeDrafts, [sub.id]: { ...draft, feedback: e.target.value } })}
                          />
                          <button
                            type="button"
                            className="sh-btn sh-btn--primary sh-btn--sm"
                            disabled={busy || draft.score === ''}
                            onClick={() => void saveGrade(sub)}
                          >
                            ثبت نمره
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}

      {/* Create assignment modal */}
      <ModalDialog
        isOpen={showCreate}
        onClose={() => setShowCreate(false)}
        title="تکلیف جدید"
        footer={
          <>
            <button type="button" className="sh-btn sh-btn--ghost sh-btn--sm" onClick={() => setShowCreate(false)}>انصراف</button>
            <button
              type="button"
              className="sh-btn sh-btn--primary sh-btn--sm"
              disabled={busy || !form.classId || !form.title.trim() || !form.description.trim()}
              onClick={() =>
                void run(async () => {
                  await repositories.education.createAssignment({
                    classId: form.classId,
                    title: form.title,
                    description: form.description,
                    dueAt: form.dueAt ? new Date(form.dueAt).toISOString() : undefined,
                    maxPoints: Number(form.maxPoints) || 20,
                  });
                }, 'تکلیف منتشر شد و به دانش‌آموزان اطلاع‌رسانی شد.', true)
              }
            >
              انتشار تکلیف
            </button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label className="edu-label">کلاس
            <select className="sh-select" style={inputStyle} value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })}>
              {managedClasses.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
          <label className="edu-label">عنوان تکلیف
            <input className="sh-input" style={inputStyle} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </label>
          <label className="edu-label">توضیحات
            <textarea className="sh-input" rows={4} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label className="edu-label">مهلت تحویل
              <input className="sh-input" style={inputStyle} type="date" value={form.dueAt} onChange={(e) => setForm({ ...form, dueAt: e.target.value })} />
            </label>
            <label className="edu-label">حداکثر نمره
              <input className="sh-input" style={inputStyle} type="number" min={1} value={form.maxPoints} onChange={(e) => setForm({ ...form, maxPoints: e.target.value })} />
            </label>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
};
