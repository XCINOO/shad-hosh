import React, { useMemo, useState } from 'react';
import { CalendarDays, Pencil, Plus, Trash2 } from 'lucide-react';
import { useEducation } from '@/app/providers/EducationProvider';
import { useToast } from '@/app/providers/ToastProvider';
import { EmptyState } from '@/components/common/EmptyState';
import { ModalDialog } from '@/components/dialogs/ModalDialog';
import { repositories } from '@/data/repositories';
import type { ScheduleSlot, WeekDay } from '@/types/education.types';

const DAYS: { day: WeekDay; label: string }[] = [
  { day: 0, label: 'شنبه' },
  { day: 1, label: 'یکشنبه' },
  { day: 2, label: 'دوشنبه' },
  { day: 3, label: 'سه‌شنبه' },
  { day: 4, label: 'چهارشنبه' },
  { day: 5, label: 'پنجشنبه' },
  { day: 6, label: 'جمعه' },
];

const inputStyle: React.CSSProperties = { width: '100%' };

interface SlotForm {
  id?: string;
  classId: string;
  dayOfWeek: WeekDay;
  startTime: string;
  endTime: string;
  lessonName: string;
}

export const SchedulePanel: React.FC = () => {
  const edu = useEducation();
  const { showToast } = useToast();

  const [classFilter, setClassFilter] = useState('');
  const [editing, setEditing] = useState<SlotForm | null>(null);
  const [busy, setBusy] = useState(false);

  const slots = useMemo(
    () => edu.schedule.filter((s) => !classFilter || s.classId === classFilter),
    [edu.schedule, classFilter],
  );
  const byDay = useMemo(() => {
    const map = new Map<WeekDay, ScheduleSlot[]>();
    for (const s of slots) {
      const list = map.get(s.dayOfWeek) ?? [];
      list.push(s);
      map.set(s.dayOfWeek, list);
    }
    for (const list of map.values()) list.sort((a, b) => a.startTime.localeCompare(b.startTime));
    return map;
  }, [slots]);

  const managedClasses = edu.classes.filter((c) => edu.canManageClass(c));

  const className = (id: string) => edu.classes.find((c) => c.id === id)?.name ?? '';

  const run = async (fn: () => Promise<unknown>, okMsg: string) => {
    setBusy(true);
    try {
      await fn();
      await edu.refresh();
      showToast(okMsg, 'success');
      setEditing(null);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'عملیات ناموفق بود.', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const openAdd = () =>
    setEditing({
      classId: managedClasses[0]?.id ?? '',
      dayOfWeek: 0,
      startTime: '08:00',
      endTime: '08:50',
      lessonName: '',
    });

  const openEdit = (s: ScheduleSlot) =>
    setEditing({ id: s.id, classId: s.classId, dayOfWeek: s.dayOfWeek, startTime: s.startTime, endTime: s.endTime, lessonName: s.lessonName });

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
          <button type="button" className="sh-btn sh-btn--primary sh-btn--sm" onClick={openAdd}>
            <Plus size={15} /> جلسه جدید
          </button>
        )}
      </div>

      {slots.length === 0 ? (
        <EmptyState icon={CalendarDays} title="برنامه‌ای یافت نشد" description="جلسات هفتگی کلاس‌ها اینجا به‌صورت تقویمی نمایش داده می‌شود." />
      ) : (
        <div className="edu-schedule">
          {DAYS.map(({ day, label }) => (
            <div key={day} className="edu-day">
              <strong style={{ fontSize: 'var(--sh-text-xs)', textAlign: 'center' }}>{label}</strong>
              {(byDay.get(day) ?? []).map((s) => {
                const cls = edu.classes.find((c) => c.id === s.classId);
                const managed = cls ? edu.canManageClass(cls) : false;
                return (
                  <div key={s.id} className="edu-slot">
                    <div style={{ fontWeight: 600 }}>{s.lessonName}</div>
                    <div className="edu-meta">
                      {s.startTime}–{s.endTime} · {className(s.classId)}
                    </div>
                    {managed && (
                      <div className="edu-row" style={{ marginTop: 4 }}>
                        <button type="button" className="sh-icon-btn" style={{ width: 24, height: 24 }} aria-label="ویرایش جلسه" onClick={() => openEdit(s)}>
                          <Pencil size={12} />
                        </button>
                        <button
                          type="button"
                          className="sh-icon-btn"
                          style={{ width: 24, height: 24 }}
                          aria-label="حذف جلسه"
                          onClick={() => void run(() => repositories.education.deleteScheduleSlot(s.id), 'جلسه حذف شد.')}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
              {(byDay.get(day) ?? []).length === 0 && <span className="edu-meta" style={{ textAlign: 'center' }}>—</span>}
            </div>
          ))}
        </div>
      )}

      <ModalDialog
        isOpen={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'ویرایش جلسه' : 'جلسه جدید'}
        footer={
          <>
            <button type="button" className="sh-btn sh-btn--ghost sh-btn--sm" onClick={() => setEditing(null)}>انصراف</button>
            <button
              type="button"
              className="sh-btn sh-btn--primary sh-btn--sm"
              disabled={busy || !editing?.classId || !editing.lessonName.trim()}
              onClick={() =>
                editing &&
                void run(() => repositories.education.upsertScheduleSlot(editing), editing.id ? 'جلسه به‌روزرسانی شد.' : 'جلسه اضافه شد.')
              }
            >
              ذخیره
            </button>
          </>
        }
      >
        {editing && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <label className="edu-label">کلاس
              <select className="sh-select" style={inputStyle} value={editing.classId} onChange={(e) => setEditing({ ...editing, classId: e.target.value })}>
                {managedClasses.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
            <label className="edu-label">نام درس / جلسه
              <input className="sh-input" style={inputStyle} value={editing.lessonName} onChange={(e) => setEditing({ ...editing, lessonName: e.target.value })} />
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
              <label className="edu-label">روز
                <select className="sh-select" style={inputStyle} value={editing.dayOfWeek} onChange={(e) => setEditing({ ...editing, dayOfWeek: Number(e.target.value) as WeekDay })}>
                  {DAYS.map((d) => (
                    <option key={d.day} value={d.day}>{d.label}</option>
                  ))}
                </select>
              </label>
              <label className="edu-label">از
                <input className="sh-input" style={inputStyle} type="time" value={editing.startTime} onChange={(e) => setEditing({ ...editing, startTime: e.target.value })} />
              </label>
              <label className="edu-label">تا
                <input className="sh-input" style={inputStyle} type="time" value={editing.endTime} onChange={(e) => setEditing({ ...editing, endTime: e.target.value })} />
              </label>
            </div>
            <span className="edu-meta">زمان‌ها به قالب ۲۴ ساعته ذخیره می‌شوند و در رابط به‌صورت خوانا نمایش داده می‌شوند.</span>
          </div>
        )}
      </ModalDialog>
    </div>
  );
};
