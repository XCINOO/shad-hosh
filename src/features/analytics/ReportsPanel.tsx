import React, { useEffect, useState } from 'react';
import { FileDown, Printer } from 'lucide-react';
import type { UserProfile } from '@/types/user.types';
import type { UUID } from '@/types/common.types';
import {
  exportClassReport,
  exportInterventionsReport,
  exportSchoolReport,
  exportStudentProgressReport,
  exportSubjectReport,
  exportTeacherInsightsReport,
} from '@/services/analytics/reports';
import { accessibleClasses } from '@/services/analytics/schoolAnalytics';
import type { AnalyticsFilters } from '@/services/analytics/types';
import type { SchoolClass } from '@/types/education.types';

/**
 * Reports — every export runs through the same permission-scoped analytics
 * services as the dashboard, so numbers always match. CSV is Excel-compatible;
 * «چاپ/PDF» uses the browser print dialog.
 */
export const ReportsPanel: React.FC<{ user: UserProfile; filters: AnalyticsFilters }> = ({ user, filters }) => {
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [classId, setClassId] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    accessibleClasses(user).then(setClasses).catch(() => setClasses([]));
  }, [user]);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطا در تولید گزارش');
    } finally {
      setBusy(null);
    }
  };

  const reports: { key: string; title: string; desc: string; action: () => Promise<void> }[] = [
    {
      key: 'school',
      title: 'گزارش عملکرد مدرسه',
      desc: 'خلاصه‌ی کلی: کلاس‌ها، میانگین درس‌ها و پایه‌ها، نرخ تحویل تکالیف و هشدارهای کیفیت داده.',
      action: () => exportSchoolReport(user, filters),
    },
    {
      key: 'subject',
      title: 'گزارش درس‌ها',
      desc: 'میانگین و روند عملکرد به تفکیک رشته/درس.',
      action: () => exportSubjectReport(user, filters),
    },
    {
      key: 'class',
      title: 'گزارش کلاس',
      desc: 'تحلیل تفصیلی یک کلاس: توزیع نمرات، تکالیف، آزمون‌ها، مباحث ضعیف و نیازمندان حمایت.',
      action: () => exportClassReport(user, classId as UUID, filters),
    },
    {
      key: 'students',
      title: 'گزارش پیشرفت دانش‌آموزان',
      desc: 'فهرست هشدارهای حمایت آموزشی با شواهد، اطمینان داده و اقدامات پیشنهادی.',
      action: () => exportStudentProgressReport(user, filters),
    },
    {
      key: 'teachers',
      title: 'گزارش تحلیل معلمان',
      desc: 'شاخص‌های آموزشی هر معلم با حجم داده و یادداشت‌های کیفی — بدون رتبه‌بندی ساده.',
      action: () => exportTeacherInsightsReport(user, filters),
    },
    {
      key: 'interventions',
      title: 'گزارش مداخله‌ها',
      desc: 'فهرست مداخله‌های ثبت‌شده با وضعیت، مهلت و سوابق پیگیری (خروجی سمت سرور در حالت API).',
      action: () => exportInterventionsReport(user),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="sh-card edu-meta">
        گزارش‌ها با همان داده‌ها و محدودیت‌های دسترسی داشبورد تولید می‌شوند. برای PDF از دکمه‌ی چاپ مرورگر استفاده کنید.
      </div>

      {error && <div className="edu-meta" style={{ color: 'var(--sh-danger, #dc2626)' }}>{error}</div>}

      {reports.map((r) => (
        <div key={r.key} className="sh-card">
          <div className="edu-row">
            <div>
              <div style={{ fontWeight: 600 }}>{r.title}</div>
              <div className="edu-meta">{r.desc}</div>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              {r.key === 'class' && (
                <select className="sh-input" style={{ maxWidth: 200 }} value={classId} onChange={(e) => setClassId(e.target.value)}>
                  <option value="">انتخاب کلاس</option>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              )}
              <button
                type="button"
                className="sh-btn sh-btn--secondary"
                disabled={busy !== null || (r.key === 'class' && !classId)}
                onClick={() => void run(r.key, r.action)}
              >
                <FileDown size={15} />
                {busy === r.key ? '...' : 'دانلود CSV'}
              </button>
            </div>
          </div>
        </div>
      ))}

      <div className="sh-card">
        <div style={{ fontWeight: 600, marginBottom: 6 }}>چاپ / PDF</div>
        <p className="edu-meta" style={{ marginBottom: 10 }}>
          برای دریافت PDF، ابتدا تب موردنظر را باز کنید و سپس از چاپ مرورگر (Ctrl+P) استفاده کنید.
        </p>
        <button type="button" className="sh-btn sh-btn--secondary" onClick={() => window.print()}>
          <Printer size={15} /> چاپ صفحه‌ی فعلی
        </button>
      </div>
    </div>
  );
};
