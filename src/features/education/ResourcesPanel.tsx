import React, { useMemo, useState } from 'react';
import { ExternalLink, FileText, Library, Paperclip, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '@/app/providers/AuthProvider';
import { useEducation } from '@/app/providers/EducationProvider';
import { useToast } from '@/app/providers/ToastProvider';
import { EmptyState } from '@/components/common/EmptyState';
import { ModalDialog } from '@/components/dialogs/ModalDialog';
import { repositories } from '@/data/repositories';
import type { LearningResource, ResourceKind } from '@/types/education.types';
import { formatDateFa, formatFileSize} from '@/utils/format';

const inputStyle: React.CSSProperties = { width: '100%' };

const KIND_FA: Record<ResourceKind, string> = { pdf: 'PDF', image: 'تصویر', file: 'فایل', link: 'لینک' };

export const ResourcesPanel: React.FC = () => {
  const { user } = useAuth();
  const edu = useEducation();
  const { showToast } = useToast();

  const [query, setQuery] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    classId: '', title: '', description: '', kind: 'link' as ResourceKind,
    url: '', fileName: '', sizeBytes: 0, gradeLevel: '', subject: '',
  });

  const resources = useMemo(() => {
    // Client-side search over the already-scoped list (repository also filters server-side in API mode).
    const q = query.trim();
    const list = edu.resources.filter((r) => !classFilter || r.classId === classFilter || !r.classId);
    if (!q) return list;
    return list.filter((r) => r.title.includes(q) || r.description.includes(q) || (r.subject ?? '').includes(q));
  }, [edu.resources, query, classFilter]);

  const canPublish = Boolean(
    user && (user.role === 'teacher' || user.role === 'principal' || user.role === 'education_deputy'),
  );
  const managedClasses = edu.classes.filter((c) => edu.canManageClass(c));

  const run = async (fn: () => Promise<unknown>, okMsg: string) => {
    setBusy(true);
    try {
      await fn();
      await edu.refresh();
      showToast(okMsg, 'success');
      setShowCreate(false);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'عملیات ناموفق بود.', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const submit = () =>
    run(async () => {
      const file = (document.getElementById('edu-resource-file') as HTMLInputElement | null)?.files?.[0];
      await repositories.education.createResource({
        classId: form.classId || undefined,
        title: form.title,
        description: form.description,
        kind: form.kind,
        url: form.kind === 'link' ? form.url : undefined,
        fileName: form.kind === 'link' ? undefined : file?.name ?? form.fileName,
        sizeBytes: file?.size ?? (form.sizeBytes || undefined),
        mimeType: file?.type || undefined,
        gradeLevel: form.gradeLevel || undefined,
        subject: form.subject || undefined,
      });
    }, 'منبع آموزشی منتشر شد.');

  const canDelete = (r: LearningResource) =>
    r.createdBy === user?.id ||
    (r.classId ? (() => { const c = edu.classes.find((x) => x.id === r.classId); return c ? edu.canManageClass(c) : false; })() : user?.role === 'principal' || user?.role === 'education_deputy');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="edu-row">
        <input
          className="sh-input"
          style={{ maxWidth: 280 }}
          placeholder="جست‌وجو در منابع..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select className="sh-select" style={{ maxWidth: 220 }} value={classFilter} onChange={(e) => setClassFilter(e.target.value)}>
          <option value="">همه منابع</option>
          {edu.classes.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        {canPublish && (
          <button type="button" className="sh-btn sh-btn--primary sh-btn--sm" onClick={() => setShowCreate(true)}>
            <Plus size={15} /> منبع جدید
          </button>
        )}
      </div>

      {resources.length === 0 ? (
        <EmptyState icon={Library} title="منبعی یافت نشد" description="جزوه‌ها، فایل‌ها و لینک‌های آموزشی اینجا نمایش داده می‌شود." />
      ) : (
        <div className="edu-grid">
          {resources.map((r) => (
            <div key={r.id} className="sh-card sh-card--padded">
              <div className="edu-row" style={{ alignItems: 'flex-start' }}>
                <div style={{ minWidth: 0 }}>
                  <strong style={{ fontSize: 'var(--sh-text-sm)' }}>{r.title}</strong>
                  <div className="edu-meta" style={{ marginTop: 4 }}>
                    {KIND_FA[r.kind]} · {r.createdByName} · {formatDateFa(r.createdAt)}
                  </div>
                </div>
                <span className="sh-badge sh-badge--info">{KIND_FA[r.kind]}</span>
              </div>
              {r.description && <p className="edu-meta" style={{ margin: '8px 0 0' }}>{r.description}</p>}
              <div className="edu-meta" style={{ marginTop: 6 }}>
                {[r.gradeLevel, r.subject].filter(Boolean).join(' · ')}
                {r.classId ? ` · ${edu.classes.find((c) => c.id === r.classId)?.name ?? ''}` : ' · سراسری مدرسه'}
              </div>
              <div className="edu-row" style={{ marginTop: 10 }}>
                {r.kind === 'link' && r.url ? (
                  <a className="sh-btn sh-btn--secondary sh-btn--sm" href={r.url} target="_blank" rel="noreferrer">
                    <ExternalLink size={14} /> باز کردن لینک
                  </a>
                ) : (
                  <span className="edu-meta" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Paperclip size={13} /> {r.fileName}
                    {r.sizeBytes ? ` (${formatFileSize(r.sizeBytes)})` : ''}
                  </span>
                )}
                {canDelete(r) && (
                  <button
                    type="button"
                    className="sh-icon-btn"
                    aria-label="حذف منبع"
                    onClick={() => void run(() => repositories.education.deleteResource(r.id), 'منبع حذف شد.')}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <ModalDialog
        isOpen={showCreate}
        onClose={() => setShowCreate(false)}
        title="منبع آموزشی جدید"
        footer={
          <>
            <button type="button" className="sh-btn sh-btn--ghost sh-btn--sm" onClick={() => setShowCreate(false)}>انصراف</button>
            <button
              type="button"
              className="sh-btn sh-btn--primary sh-btn--sm"
              disabled={busy || !form.title.trim() || (form.kind === 'link' ? !/^https?:\/\//i.test(form.url) : !form.fileName && !(document.getElementById('edu-resource-file') as HTMLInputElement | null)?.files?.length)}
              onClick={() => void submit()}
            >
              انتشار
            </button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label className="edu-label">نوع منبع
              <select className="sh-select" style={inputStyle} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as ResourceKind })}>
                <option value="link">لینک</option>
                <option value="pdf">PDF</option>
                <option value="image">تصویر</option>
                <option value="file">فایل</option>
              </select>
            </label>
            <label className="edu-label">کلاس (اختیاری — بدون انتخاب = سراسری)
              <select className="sh-select" style={inputStyle} value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })}>
                <option value="">سراسری مدرسه</option>
                {managedClasses.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="edu-label">عنوان
            <input className="sh-input" style={inputStyle} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </label>
          <label className="edu-label">توضیحات
            <textarea className="sh-input" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </label>
          {form.kind === 'link' ? (
            <label className="edu-label">آدرس لینک
              <input className="sh-input" style={inputStyle} dir="ltr" placeholder="https://..." value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} />
            </label>
          ) : (
            <label className="edu-label">فایل پیوست
              <input id="edu-resource-file" className="sh-input" type="file" onChange={(e) => {
                const f = e.target.files?.[0];
                setForm({ ...form, fileName: f?.name ?? '', sizeBytes: f?.size ?? 0 });
              }} />
            </label>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label className="edu-label">پایه
              <input className="sh-input" style={inputStyle} value={form.gradeLevel} onChange={(e) => setForm({ ...form, gradeLevel: e.target.value })} placeholder="مثلاً هفتم" />
            </label>
            <label className="edu-label">درس / موضوع
              <input className="sh-input" style={inputStyle} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="مثلاً ریاضی" />
            </label>
          </div>
          <span className="edu-meta" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <FileText size={13} /> در حالت نمایشی (Mock) فقط اطلاعات فایل ذخیره می‌شود؛ آپلود واقعی با اتصال بک‌اند فعال می‌شود.
          </span>
        </div>
      </ModalDialog>
    </div>
  );
};
