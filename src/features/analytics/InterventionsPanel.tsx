import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Download } from 'lucide-react';
import { ModalDialog } from '@/components/dialogs/ModalDialog';
import { EmptyState } from '@/components/common/EmptyState';
import { interventionBackend, downloadCsv } from '@/services/analytics/interventionStore';
import { accessibleClasses } from '@/services/analytics/schoolAnalytics';
import { repositories } from '@/data/repositories';
import type { Intervention, InterventionStatus } from '@/services/analytics/types';
import type { SchoolClass } from '@/types/education.types';
import type { UserProfile } from '@/types/user.types';
import { formatDateFa, toPersianDigits } from '@/utils/format';

const STATUS_FA: Record<InterventionStatus, string> = {
  open: 'باز',
  in_progress: 'در حال اجرا',
  completed: 'تکمیل‌شده',
  dismissed: 'ردشده',
};

const EFFECT_FA: Record<string, string> = {
  unknown: 'نامشخص',
  effective: 'مؤثر',
  partial: 'تا حدی مؤثر',
  ineffective: 'غیرمؤثر',
};

interface StudentOption {
  id: string;
  name: string;
  className: string;
}

export const InterventionsPanel: React.FC<{ user: UserProfile }> = ({ user }) => {
  const [items, setItems] = useState<Intervention[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [detail, setDetail] = useState<(Intervention & { events?: { event: string; createdAt: string; actorName?: string }[] }) | null>(null);
  const [followUpText, setFollowUpText] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | InterventionStatus>('');
  const [studentOptions, setStudentOptions] = useState<StudentOption[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);

  const backend = useMemo(() => interventionBackend(user.schoolId, user.id), [user.schoolId, user.id]);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await backend.list(statusFilter ? { status: statusFilter } : {}));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطا در بارگذاری مداخله‌ها');
    } finally {
      setLoading(false);
    }
  }, [backend, statusFilter]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    let alive = true;
    accessibleClasses(user)
      .then(async (cls) => {
        if (!alive) return;
        setClasses(cls);
        const directory = await repositories.users.listSchoolDirectory(user.schoolId).catch(() => [] as UserProfile[]);
        const nameOf = (id: string) => directory.find((u) => u.id === id)?.displayName ?? id;
        const opts: StudentOption[] = [];
        for (const c of cls) {
          for (const sid of c.studentIds) opts.push({ id: sid, name: nameOf(sid), className: c.name });
        }
        if (alive) setStudentOptions(opts);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [user]);

  const openDetail = async (id: string) => {
    if (expanded === id) {
      setExpanded(null);
      setDetail(null);
      return;
    }
    setExpanded(id);
    setDetail(null);
    setFollowUpText('');
    try {
      setDetail(await backend.get(id));
    } catch {
      setDetail(null);
    }
  };

  const handleCreate = async (input: {
    studentId?: string | null;
    studentName?: string | null;
    className?: string | null;
    title: string;
    description: string;
    actions: string[];
    dueDate?: string | null;
    reviewDate?: string | null;
  }) => {
    await backend.create({
      studentId: (input.studentId as Intervention['studentId']) ?? null,
      studentName: input.studentName ?? null,
      className: input.className ?? null,
      title: input.title,
      description: input.description,
      actions: input.actions,
      dueDate: input.dueDate ?? null,
      reviewDate: input.reviewDate ?? null,
    });
    setCreateOpen(false);
    await reload();
  };

  const handleStatus = async (id: string, status: InterventionStatus) => {
    await backend.setStatus(id, status);
    await reload();
    if (expanded === id) setDetail(await backend.get(id));
  };

  const handleFollowUp = async (id: string) => {
    const note = followUpText.trim();
    if (!note) return;
    await backend.addFollowUp(id, note);
    setFollowUpText('');
    setDetail(await backend.get(id));
    await reload();
  };

  const handleExport = async () => {
    const csv = await backend.exportCsv();
    downloadCsv(`interventions-${Date.now()}.csv`, csv);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="edu-row">
        <select className="sh-input" style={{ maxWidth: 180 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}>
          <option value="">همه‌ی وضعیت‌ها</option>
          <option value="open">باز</option>
          <option value="in_progress">در حال اجرا</option>
          <option value="completed">تکمیل‌شده</option>
          <option value="dismissed">ردشده</option>
        </select>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="sh-btn sh-btn--secondary" onClick={() => void handleExport()}>
            <Download size={15} /> خروجی CSV
          </button>
          <button type="button" className="sh-btn sh-btn--primary" onClick={() => setCreateOpen(true)}>
            <Plus size={15} /> مداخله‌ی جدید
          </button>
        </div>
      </div>

      {loading && <div className="edu-meta">در حال بارگذاری...</div>}
      {error && <div className="edu-meta" style={{ color: 'var(--sh-danger, #dc2626)' }}>{error}</div>}
      {!loading && items.length === 0 && (
        <div className="sh-card">
          <EmptyState
            icon={Plus}
            title="مداخله‌ای ثبت نشده"
            description="برای دانش‌آموز یا کلاس نیازمند حمایت، مداخله‌ی آموزشی جدید ثبت کنید."
          />
        </div>
      )}

      {items.map((iv) => {
        const isOpen = expanded === iv.id;
        const terminal = iv.status === 'completed' || iv.status === 'dismissed';
        return (
          <div key={iv.id} className="sh-card">
            <button type="button" className="edu-row" style={{ width: '100%', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'start', padding: 0 }} onClick={() => void openDetail(iv.id)}>
              <div>
                <div style={{ fontWeight: 600 }}>{iv.title}</div>
                <div className="edu-meta">
                  {iv.studentName ? `دانش‌آموز: ${iv.studentName}` : iv.className ? `کلاس: ${iv.className}` : 'سطح مدرسه'}
                  {iv.dueDate ? ` • مهلت: ${formatDateFa(iv.dueDate)}` : ''}
                  {` • پیگیری: ${toPersianDigits(iv.followUps.length)}`}
                </div>
              </div>
              <span className={`sh-badge ${iv.status === 'completed' ? 'sh-badge--success' : iv.status === 'dismissed' ? 'sh-badge--neutral' : iv.status === 'in_progress' ? 'sh-badge--info' : 'sh-badge--warning'}`}>
                {STATUS_FA[iv.status]}
              </span>
            </button>

            {isOpen && (
              <div style={{ marginTop: 12, borderTop: '1px solid var(--sh-border-subtle)', paddingTop: 10 }}>
                {iv.description && <p className="edu-meta" style={{ whiteSpace: 'pre-wrap' }}>{iv.description}</p>}
                {iv.actions.length > 0 && (
                  <div style={{ marginTop: 6 }}>
                    <div className="edu-label">اقدام‌های corrective</div>
                    <ul style={{ margin: '4px 0 0', paddingInlineStart: 18 }}>
                      {iv.actions.map((a, i) => <li key={i} className="edu-meta">{a}</li>)}
                    </ul>
                  </div>
                )}
                <div className="edu-meta" style={{ marginTop: 6 }}>
                  وضعیت: {STATUS_FA[iv.status]} • اثربخشی: {EFFECT_FA[iv.effectiveness]}
                  {iv.reviewDate ? ` • بازبینی: ${formatDateFa(iv.reviewDate)}` : ''}
                </div>

                {iv.followUps.length > 0 && (
                  <div style={{ marginTop: 8 }}>
                    <div className="edu-label">سوابق پیگیری</div>
                    {iv.followUps.map((f, i) => (
                      <div key={i} className="edu-meta" style={{ marginTop: 4 }}>
                        {formatDateFa(f.at)} — {f.note}
                      </div>
                    ))}
                  </div>
                )}

                {detail?.events && detail.events.length > 1 && (
                  <div style={{ marginTop: 8 }}>
                    <div className="edu-label">رویدادها</div>
                    {detail.events.slice(-5).map((e, i) => (
                      <div key={i} className="edu-meta">{formatDateFa(e.createdAt)} — {e.event}</div>
                    ))}
                  </div>
                )}

                {!terminal && (
                  <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {iv.status === 'open' && (
                      <button type="button" className="sh-btn sh-btn--secondary" onClick={() => void handleStatus(iv.id, 'in_progress')}>
                        شروع اجرا
                      </button>
                    )}
                    <button type="button" className="sh-btn sh-btn--primary" onClick={() => void handleStatus(iv.id, 'completed')}>
                      تکمیل
                    </button>
                    <button type="button" className="sh-btn sh-btn--secondary" onClick={() => void handleStatus(iv.id, 'dismissed')}>
                      رد
                    </button>
                  </div>
                )}

                {!terminal && (
                  <div className="edu-row" style={{ marginTop: 10 }}>
                    <input
                      className="sh-input"
                      placeholder="یادداشت پیگیری..."
                      value={expanded === iv.id ? followUpText : ''}
                      onChange={(e) => setFollowUpText(e.target.value)}
                      style={{ flex: 1, maxWidth: 360 }}
                    />
                    <button type="button" className="sh-btn sh-btn--secondary" onClick={() => void handleFollowUp(iv.id)} disabled={!followUpText.trim()}>
                      ثبت پیگیری
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}

      {createOpen && (
        <CreateInterventionModal
          studentOptions={studentOptions}
          classes={classes}
          onClose={() => setCreateOpen(false)}
          onSubmit={handleCreate}
        />
      )}
    </div>
  );
};

const CreateInterventionModal: React.FC<{
  studentOptions: StudentOption[];
  classes: SchoolClass[];
  onClose: () => void;
  onSubmit: (input: {
    studentId?: string | null;
    studentName?: string | null;
    className?: string | null;
    title: string;
    description: string;
    actions: string[];
    dueDate?: string | null;
    reviewDate?: string | null;
  }) => Promise<void>;
}> = ({ studentOptions, classes, onClose, onSubmit }) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [actionsText, setActionsText] = useState('');
  const [scope, setScope] = useState<'school' | 'class' | 'student'>('school');
  const [classId, setClassId] = useState('');
  const [studentId, setStudentId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [reviewDate, setReviewDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const studentsOfClass = studentOptions.filter((s) => !classId || s.className === classes.find((c) => c.id === classId)?.name);

  const submit = async () => {
    if (title.trim().length < 3) {
      setError('عنوان باید حداقل ۳ کاراکتر باشد.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const student = studentOptions.find((s) => s.id === studentId);
      const cls = classes.find((c) => c.id === classId);
      await onSubmit({
        title: title.trim(),
        description: description.trim(),
        actions: actionsText.split('\n').map((a) => a.trim()).filter(Boolean),
        studentId: scope === 'student' ? studentId || null : null,
        studentName: scope === 'student' ? student?.name ?? null : null,
        className: scope === 'class' ? cls?.name ?? null : scope === 'student' ? student?.className ?? null : null,
        dueDate: dueDate || null,
        reviewDate: reviewDate || null,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطا در ثبت مداخله');
      setSaving(false);
    }
  };

  return (
    <ModalDialog
      isOpen
      onClose={onClose}
      title="مداخله‌ی آموزشی جدید"
      footer={
        <>
          <button type="button" className="sh-btn sh-btn--secondary" onClick={onClose}>انصراف</button>
          <button type="button" className="sh-btn sh-btn--primary" onClick={() => void submit()} disabled={saving}>
            {saving ? 'در حال ثبت...' : 'ثبت مداخله'}
          </button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <label className="edu-label">
          سطح مداخله
          <select className="sh-input" value={scope} onChange={(e) => setScope(e.target.value as typeof scope)}>
            <option value="school">کل مدرسه</option>
            <option value="class">کلاس</option>
            <option value="student">دانش‌آموز</option>
          </select>
        </label>

        {scope !== 'school' && (
          <label className="edu-label">
            کلاس
            <select className="sh-input" value={classId} onChange={(e) => { setClassId(e.target.value); setStudentId(''); }}>
              <option value="">انتخاب کلاس</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}

        {scope === 'student' && (
          <label className="edu-label">
            دانش‌آموز
            <select className="sh-input" value={studentId} onChange={(e) => setStudentId(e.target.value)}>
              <option value="">انتخاب دانش‌آموز</option>
              {studentsOfClass.map((s) => <option key={s.id} value={s.id}>{s.name} — {s.className}</option>)}
            </select>
          </label>
        )}

        <label className="edu-label">
          عنوان
          <input className="sh-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثلاً: برنامه‌ی جبرانی ریاضی" />
        </label>
        <label className="edu-label">
          شرح مسئله
          <textarea className="sh-input" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <label className="edu-label">
          اقدام‌های corrective (هر خط یک اقدام)
          <textarea className="sh-input" rows={3} value={actionsText} onChange={(e) => setActionsText(e.target.value)} placeholder="تمرین هفتگی\nجلسه‌ی رفع اشکال" />
        </label>
        <div className="edu-row">
          <label className="edu-label" style={{ flex: 1 }}>
            مهلت اجرا
            <input type="date" className="sh-input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </label>
          <label className="edu-label" style={{ flex: 1 }}>
            تاریخ بازبینی
            <input type="date" className="sh-input" value={reviewDate} onChange={(e) => setReviewDate(e.target.value)} />
          </label>
        </div>
        {error && <p className="edu-meta" style={{ color: 'var(--sh-danger, #dc2626)' }}>{error}</p>}
      </div>
    </ModalDialog>
  );
};
