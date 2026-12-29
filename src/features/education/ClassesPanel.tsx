import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageCircle, Pencil, Plus, UserPlus, Users } from 'lucide-react';
import { useAuth } from '@/app/providers/AuthProvider';
import { useEducation } from '@/app/providers/EducationProvider';
import { useMessaging } from '@/app/providers/MessagingProvider';
import { useToast } from '@/app/providers/ToastProvider';
import { EmptyState } from '@/components/common/EmptyState';
import { ModalDialog } from '@/components/dialogs/ModalDialog';
import { repositories } from '@/data/repositories';
import { ROUTES } from '@/config/app.config';
import type { SchoolClass } from '@/types/education.types';
import type { UserProfile } from '@/types/user.types';
import { formatDateFa, toPersianDigits } from '@/utils/format';

const inputStyle: React.CSSProperties = { width: '100%' };

export const ClassesPanel: React.FC = () => {
  const { user } = useAuth();
  const edu = useEducation();
  const { schoolUsers } = useMessaging();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<SchoolClass | null>(null);
  const [membersFor, setMembersFor] = useState<SchoolClass | null>(null);
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState({ name: '', gradeLevel: '', field: '', description: '' });
  const [memberStudents, setMemberStudents] = useState<Set<string>>(new Set());
  const [memberTeachers, setMemberTeachers] = useState<Set<string>>(new Set());

  const students = useMemo(() => schoolUsers.filter((u) => u.role === 'student'), [schoolUsers]);
  const staff = useMemo(() => schoolUsers.filter((u) => u.role !== 'student'), [schoolUsers]);

  const canCreate = Boolean(
    user && (user.role === 'teacher' || user.role === 'principal' || user.role === 'education_deputy'),
  );

  const openCreate = () => {
    setForm({ name: '', gradeLevel: '', field: '', description: '' });
    setShowCreate(true);
  };

  const openEdit = (cls: SchoolClass) => {
    setEditing(cls);
    setForm({ name: cls.name, gradeLevel: cls.gradeLevel, field: cls.field, description: cls.description });
  };

  const openMembers = (cls: SchoolClass) => {
    setMembersFor(cls);
    setMemberStudents(new Set(cls.studentIds));
    setMemberTeachers(new Set(cls.teacherIds));
  };

  const run = async (fn: () => Promise<unknown>, okMsg: string) => {
    setBusy(true);
    try {
      await fn();
      await edu.refresh();
      showToast(okMsg, 'success');
      setShowCreate(false);
      setEditing(null);
      setMembersFor(null);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'عملیات ناموفق بود.', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const submitClass = () =>
    run(async () => {
      if (editing) {
        await repositories.education.updateClass(editing.id, {
          name: form.name,
          gradeLevel: form.gradeLevel,
          field: form.field,
          description: form.description,
        });
      } else {
        await repositories.education.createClass({
          name: form.name,
          gradeLevel: form.gradeLevel,
          field: form.field,
          description: form.description,
        });
      }
    }, editing ? 'کلاس به‌روزرسانی شد.' : 'کلاس ساخته شد.');

  const submitMembers = () =>
    membersFor &&
    run(async () => {
      await repositories.education.setClassMembers(membersFor.id, [...memberStudents], [...memberTeachers]);
    }, 'اعضای کلاس به‌روزرسانی شد.');

  const openChat = async (cls: SchoolClass) => {
    setBusy(true);
    try {
      const updated = cls.conversationId
        ? cls
        : await repositories.education.ensureClassConversation(cls.id);
      await edu.refresh();
      navigate(`${ROUTES.GROUPS}?id=${updated.conversationId ?? cls.conversationId}`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'ایجاد گفتگوی کلاس ناموفق بود.', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const classAssignments = (clsId: string) => edu.assignments.filter((a) => a.classId === clsId).length;
  const classExams = (clsId: string) => edu.exams.filter((e) => e.classId === clsId).length;

  const classForm = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <label className="edu-label">نام کلاس
        <input className="sh-input" style={inputStyle} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      </label>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <label className="edu-label">پایه تحصیلی
          <input className="sh-input" style={inputStyle} value={form.gradeLevel} onChange={(e) => setForm({ ...form, gradeLevel: e.target.value })} placeholder="مثلاً هفتم" />
        </label>
        <label className="edu-label">رشته / درس
          <input className="sh-input" style={inputStyle} value={form.field} onChange={(e) => setForm({ ...form, field: e.target.value })} placeholder="مثلاً ریاضی" />
        </label>
      </div>
      <label className="edu-label">توضیحات
        <textarea className="sh-input" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      </label>
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="edu-row">
        <p className="edu-meta" style={{ margin: 0 }}>
          {toPersianDigits(edu.classes.length)} کلاس — کلاس‌هایی که تدریس می‌کنید یا در آن‌ها هستید
        </p>
        {canCreate && (
          <button type="button" className="sh-btn sh-btn--primary sh-btn--sm" onClick={openCreate}>
            <Plus size={15} /> کلاس جدید
          </button>
        )}
      </div>

      {edu.classes.length === 0 ? (
        <EmptyState
          icon={Users}
          title="کلاسی یافت نشد"
          description={canCreate ? 'اولین کلاس خود را بسازید و دانش‌آموزان را عضو کنید.' : 'هنوز در کلاسی عضو نشده‌اید؛ از معلم یا مدیریت بخواهید شما را اضافه کنند.'}
        />
      ) : (
        <div className="edu-grid">
          {edu.classes.map((cls) => {
            const managed = edu.canManageClass(cls);
            const studying = edu.isClassStudent(cls);
            return (
              <div key={cls.id} className="sh-card sh-card--padded">
                <div className="edu-row" style={{ alignItems: 'flex-start' }}>
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ fontSize: 'var(--sh-text-sm)' }}>{cls.name}</strong>
                    <div className="edu-meta" style={{ marginTop: 4 }}>
                      پایه {cls.gradeLevel} — {cls.field}
                    </div>
                  </div>
                  <span className={`sh-badge ${managed ? 'sh-badge--info' : 'sh-badge--success'}`}>
                    {managed ? 'معلم' : studying ? 'دانش‌آموز' : 'ناظر'}
                  </span>
                </div>
                {cls.description && (
                  <p className="edu-meta" style={{ margin: '8px 0 0' }}>{cls.description}</p>
                )}
                <div className="edu-meta" style={{ marginTop: 8 }}>
                  {toPersianDigits(cls.studentIds.length)} دانش‌آموز · {toPersianDigits(cls.teacherIds.length)} معلم ·{' '}
                  {toPersianDigits(classAssignments(cls.id))} تکلیف · {toPersianDigits(classExams(cls.id))} آزمون
                </div>
                <div className="edu-row" style={{ marginTop: 12 }}>
                  <button
                    type="button"
                    className="sh-btn sh-btn--secondary sh-btn--sm"
                    onClick={() => void openChat(cls)}
                    disabled={busy}
                    title="گفتگوی اختصاصی کلاس"
                  >
                    <MessageCircle size={14} /> گفتگوی کلاس
                  </button>
                  {managed && (
                    <>
                      <button type="button" className="sh-btn sh-btn--ghost sh-btn--sm" onClick={() => openMembers(cls)}>
                        <UserPlus size={14} /> اعضا
                      </button>
                      <button type="button" className="sh-btn sh-btn--ghost sh-btn--sm" onClick={() => openEdit(cls)}>
                        <Pencil size={14} /> ویرایش
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ModalDialog
        isOpen={showCreate || Boolean(editing)}
        onClose={() => { setShowCreate(false); setEditing(null); }}
        title={editing ? 'ویرایش کلاس' : 'کلاس جدید'}
        footer={
          <>
            <button type="button" className="sh-btn sh-btn--ghost sh-btn--sm" onClick={() => { setShowCreate(false); setEditing(null); }}>انصراف</button>
            <button
              type="button"
              className="sh-btn sh-btn--primary sh-btn--sm"
              disabled={busy || !form.name.trim() || !form.gradeLevel.trim() || !form.field.trim()}
              onClick={() => void submitClass()}
            >
              {editing ? 'ذخیره' : 'ایجاد کلاس'}
            </button>
          </>
        }
      >
        {classForm}
      </ModalDialog>

      <ModalDialog
        isOpen={Boolean(membersFor)}
        onClose={() => setMembersFor(null)}
        title={membersFor ? `اعضای «${membersFor.name}»` : ''}
        wide
        footer={
          <>
            <button type="button" className="sh-btn sh-btn--ghost sh-btn--sm" onClick={() => setMembersFor(null)}>انصراف</button>
            <button type="button" className="sh-btn sh-btn--primary sh-btn--sm" disabled={busy} onClick={() => void submitMembers()}>
              ذخیره اعضا
            </button>
          </>
        }
      >
        {membersFor && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <p className="edu-meta" style={{ margin: 0 }}>
              {formatDateFa(membersFor.createdAt)} — ساخته‌شده
            </p>
            <div>
              <div className="edu-label" style={{ marginBottom: 6 }}>دانش‌آموزان ({toPersianDigits(memberStudents.size)})</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 220, overflowY: 'auto' }}>
                {students.length === 0 && <span className="edu-meta">دانش‌آموزی در مدرسه ثبت نشده است.</span>}
                {students.map((s: UserProfile) => (
                  <label key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--sh-text-sm)', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={memberStudents.has(s.id)}
                      onChange={(e) => {
                        const next = new Set(memberStudents);
                        if (e.target.checked) next.add(s.id); else next.delete(s.id);
                        setMemberStudents(next);
                      }}
                    />
                    {s.displayName} <span className="edu-meta">(@{s.username})</span>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <div className="edu-label" style={{ marginBottom: 6 }}>معلمان ({toPersianDigits(memberTeachers.size)})</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 160, overflowY: 'auto' }}>
                {staff.map((s: UserProfile) => (
                  <label key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--sh-text-sm)', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={memberTeachers.has(s.id)}
                      onChange={(e) => {
                        const next = new Set(memberTeachers);
                        if (e.target.checked) next.add(s.id); else next.delete(s.id);
                        setMemberTeachers(next);
                      }}
                    />
                    {s.displayName} <span className="edu-meta">({s.role})</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
};
