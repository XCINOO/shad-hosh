import React, { useEffect, useState } from 'react';
import type { UserProfile } from '@/types/user.types';
import { accessibleClasses } from '@/services/analytics/schoolAnalytics';
import { collectClassAnalytics } from '@/services/analytics/classAnalytics';
import type { AnalyticsFilters, ClassAnalytics } from '@/services/analytics/types';
import type { SchoolClass } from '@/types/education.types';
import { formatDateFa, toPersianDigits } from '@/utils/format';

function faPct(v: number | null): string {
  return v === null ? '—' : `${toPersianDigits(Math.round(v))}٪`;
}

export const ClassAnalyticsPanel: React.FC<{ user: UserProfile; filters: AnalyticsFilters }> = ({ user, filters }) => {
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [selected, setSelected] = useState<string>('');
  const [data, setData] = useState<ClassAnalytics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let alive = true;
    accessibleClasses(user).then((c) => {
      if (!alive) return;
      setClasses(c);
      setSelected((prev) => prev || c[0]?.id || '');
    });
    return () => {
      alive = false;
    };
  }, [user]);

  useEffect(() => {
    if (!selected) {
      setData(null);
      return;
    }
    let alive = true;
    setLoading(true);
    setError(null);
    collectClassAnalytics(user, selected as SchoolClass['id'], filters)
      .then((d) => {
        if (alive) setData(d);
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : 'خطا');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [user, selected, filters]);

  if (classes.length === 0) {
    return <div className="edu-meta">کلاسی برای تحلیل در دسترس نیست.</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="sh-card">
        <label className="edu-label">
          انتخاب کلاس
          <select className="sh-input" value={selected} onChange={(e) => setSelected(e.target.value)} style={{ maxWidth: 320 }}>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name} — {c.gradeLevel} / {c.field}</option>
            ))}
          </select>
        </label>
      </div>

      {loading && <div className="edu-meta">در حال محاسبه...</div>}
      {error && <div className="edu-meta" style={{ color: 'var(--sh-danger, #dc2626)' }}>{error}</div>}
      {!loading && data === null && selected && <div className="edu-meta">دسترسی به این کلاس ندارید یا کلاسی انتخاب نشده است.</div>}

      {data && (
        <>
          {data.warnings.map((w) => (
            <div key={w} className="sh-card edu-meta">{w}</div>
          ))}

          <div className="edu-grid">
            <div className="sh-card">
              <div className="edu-label">میانگین عملکرد کلاس</div>
              <div style={{ fontSize: 'var(--sh-text-2xl, 24px)', fontWeight: 700 }}>{faPct(data.avgPercent)}</div>
              <div className="edu-meta">{toPersianDigits(data.gradedCount)} رکورد نمره • {toPersianDigits(data.studentCount)} دانش‌آموز</div>
            </div>
            <div className="sh-card">
              <div className="edu-label">توزیع نمرات</div>
              {data.distribution.map((d) => (
                <div key={d.label} className="edu-row" style={{ padding: '3px 0' }}>
                  <span className="edu-meta">{d.label}</span>
                  <span>{toPersianDigits(d.count)}</span>
                </div>
              ))}
            </div>
            <div className="sh-card">
              <div className="edu-label" style={{ marginBottom: 6 }}>روند زمانی</div>
              {data.trend.every((p) => p.avgPercent === null) ? (
                <p className="edu-meta">داده کافی نیست.</p>
              ) : (
                <div className="analytics-bars">
                  {data.trend.map((p, i) => (
                    <div key={i} className="analytics-bar" title={faPct(p.avgPercent)}>
                      <div className="analytics-bar__fill" style={{ height: `${Math.max(4, p.avgPercent ?? 0)}%` }} />
                      <span className="edu-meta">{toPersianDigits(i + 1)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="sh-card">
              <div className="edu-label" style={{ marginBottom: 6 }}>معلمان</div>
              {data.teacherNames.length ? data.teacherNames.join('، ') : <span className="edu-meta">ثبت نشده</span>}
            </div>
          </div>

          <div className="edu-grid">
            <div className="sh-card">
              <div className="edu-label" style={{ marginBottom: 8 }}>تکالیف</div>
              <div className="edu-table-wrap">
                <table className="edu-table">
                  <thead>
                    <tr><th>تکلیف</th><th>تحویل</th><th>تصحیح</th><th>میانگین</th><th>نرخ تحویل</th></tr>
                  </thead>
                  <tbody>
                    {data.assignments.map((a) => (
                      <tr key={a.id}>
                        <td>{a.title}<div className="edu-meta">{a.dueAt ? formatDateFa(a.dueAt) : ''}</div></td>
                        <td>{toPersianDigits(a.submitted)}</td>
                        <td>{toPersianDigits(a.graded)}</td>
                        <td>{faPct(a.avgScorePercent)}</td>
                        <td>{faPct(a.completionRate)}</td>
                      </tr>
                    ))}
                    {data.assignments.length === 0 && <tr><td colSpan={5} className="edu-meta">تکلیفی نیست.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="sh-card">
              <div className="edu-label" style={{ marginBottom: 8 }}>آزمون‌ها</div>
              <div className="edu-table-wrap">
                <table className="edu-table">
                  <thead>
                    <tr><th>آزمون</th><th>وضعیت</th><th>شرکت</th><th>انجام‌شده</th><th>میانگین</th></tr>
                  </thead>
                  <tbody>
                    {data.exams.map((e) => (
                      <tr key={e.id}>
                        <td>{e.title}{e.scheduledAt ? <div className="edu-meta">{formatDateFa(e.scheduledAt)}</div> : null}</td>
                        <td className="edu-meta">{e.status}</td>
                        <td>{toPersianDigits(e.attempts)}</td>
                        <td>{toPersianDigits(e.submitted)}</td>
                        <td>{faPct(e.avgPercent)}</td>
                      </tr>
                    ))}
                    {data.exams.length === 0 && <tr><td colSpan={5} className="edu-meta">آزمونی نیست.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="edu-grid">
            <div className="sh-card">
              <div className="edu-label" style={{ marginBottom: 8 }}>مباحث ضعیف مکرر</div>
              {data.commonWeakTopics.length === 0 ? (
                <p className="edu-meta">مبحث ضعیف مکرری شناسایی نشد.</p>
              ) : (
                data.commonWeakTopics.map((t) => (
                  <div key={t.topic} className="edu-row" style={{ padding: '5px 0', borderBottom: '1px solid var(--sh-border-subtle)' }}>
                    <span style={{ fontSize: 'var(--sh-text-sm)' }}>{t.topic}</span>
                    <span className="edu-meta">{toPersianDigits(t.occurrences)} بار • {faPct(t.avgPercent)}</span>
                  </div>
                ))
              )}
            </div>

            <div className="sh-card">
              <div className="edu-label" style={{ marginBottom: 8 }}>دانش‌آموزان نیازمند حمایت</div>
              {data.studentsNeedingSupport.length === 0 ? (
                <p className="edu-meta">دانش‌آموزی با میانگین زیر ۶۰٪ (با حداقل ۲ نمره) نیست.</p>
              ) : (
                data.studentsNeedingSupport.map((s) => (
                  <div key={s.studentId} className="edu-row" style={{ padding: '5px 0', borderBottom: '1px solid var(--sh-border-subtle)' }}>
                    <span style={{ fontSize: 'var(--sh-text-sm)' }}>{s.studentName}</span>
                    <span className="edu-meta">{faPct(s.avgPercent)} • {toPersianDigits(s.gradedCount)} نمره</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
