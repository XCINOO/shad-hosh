import React, { useEffect, useState } from 'react';
import { AlertTriangle, TrendingDown, TrendingUp } from 'lucide-react';
import type { UserProfile } from '@/types/user.types';
import { collectSchoolAnalytics } from '@/services/analytics/schoolAnalytics';
import type { AnalyticsFilters, SchoolAnalytics } from '@/services/analytics/types';
import { formatDateFa, toPersianDigits } from '@/utils/format';

function faPct(v: number | null): string {
  return v === null ? '—' : `${toPersianDigits(Math.round(v))}٪`;
}

function TrendArrow({ value }: { value: number }) {
  if (value > 1) return <TrendingUp size={14} color="var(--sh-success, #16a34a)" />;
  if (value < -1) return <TrendingDown size={14} color="var(--sh-danger, #dc2626)" />;
  return null;
}

export const SchoolOverviewPanel: React.FC<{ user: UserProfile; filters: AnalyticsFilters }> = ({ user, filters }) => {
  const [data, setData] = useState<SchoolAnalytics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    collectSchoolAnalytics(user, filters)
      .then((d) => {
        if (alive) setData(d);
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : 'خطا در بارگذاری تحلیل');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [user, filters]);

  if (loading) return <div className="edu-meta">در حال محاسبه‌ی آمار...</div>;
  if (error) return <div className="edu-meta" style={{ color: 'var(--sh-danger, #dc2626)' }}>{error}</div>;
  if (!data) return null;

  const t = data.totals;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {data.warnings.map((w) => (
        <div key={w} className="sh-card" style={{ display: 'flex', gap: 8, alignItems: 'flex-start', borderColor: 'var(--sh-warning, #d97706)' }}>
          <AlertTriangle size={16} color="var(--sh-warning, #d97706)" style={{ flexShrink: 0, marginTop: 2 }} />
          <span className="edu-meta">{w}</span>
        </div>
      ))}

      <div className="edu-grid">
        <div className="sh-card">
          <div className="edu-label">کلاس‌ها</div>
          <div style={{ fontSize: 'var(--sh-text-2xl, 24px)', fontWeight: 700 }}>{toPersianDigits(t.classCount)}</div>
          <div className="edu-meta">دانش‌آموزان: {toPersianDigits(t.studentCount)}</div>
        </div>
        <div className="sh-card">
          <div className="edu-label">میانگین عملکرد</div>
          <div style={{ fontSize: 'var(--sh-text-2xl, 24px)', fontWeight: 700 }}>{faPct(t.avgPercent)}</div>
          <div className="edu-meta">بر اساس {toPersianDigits(t.gradedCount)} رکورد نمره</div>
        </div>
        <div className="sh-card">
          <div className="edu-label">تکالیف و آزمون‌ها</div>
          <div style={{ fontSize: 'var(--sh-text-2xl, 24px)', fontWeight: 700 }}>
            {toPersianDigits(t.assignmentCount)} / {toPersianDigits(t.examCount)}
          </div>
          <div className="edu-meta">نرخ تحویل تکالیف: {faPct(t.submissionRate)}</div>
        </div>
        <div className="sh-card">
          <div className="edu-label">بازه‌ی تحلیل</div>
          <div className="edu-meta" style={{ marginTop: 8 }}>
            {data.filters.from || data.filters.to
              ? `${data.filters.from ?? '...'} تا ${data.filters.to ?? '...'}`
              : 'همه‌ی دوره‌ها'}
          </div>
          <div className="edu-meta">محاسبه‌شده در {formatDateFa(data.generatedAt)}</div>
        </div>
      </div>

      <div className="edu-grid">
        <div className="sh-card">
          <div className="edu-label" style={{ marginBottom: 8 }}>عملکرد به تفکیک درس</div>
          {data.bySubject.length === 0 ? (
            <p className="edu-meta">داده‌ای نیست.</p>
          ) : (
            data.bySubject.map((s) => (
              <div key={s.subject} className="edu-row" style={{ padding: '6px 0', borderBottom: '1px solid var(--sh-border-subtle)' }}>
                <span style={{ fontSize: 'var(--sh-text-sm)' }}>{s.subject}</span>
                <span className="edu-meta" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <TrendArrow value={s.trend} />
                  {faPct(s.avgPercent)} ({toPersianDigits(s.gradedCount)} نمره)
                </span>
              </div>
            ))
          )}
        </div>

        <div className="sh-card">
          <div className="edu-label" style={{ marginBottom: 8 }}>عملکرد به تفکیک پایه</div>
          {data.byGrade.length === 0 ? (
            <p className="edu-meta">داده‌ای نیست.</p>
          ) : (
            data.byGrade.map((g) => (
              <div key={g.gradeLevel} className="edu-row" style={{ padding: '6px 0', borderBottom: '1px solid var(--sh-border-subtle)' }}>
                <span style={{ fontSize: 'var(--sh-text-sm)' }}>{g.gradeLevel}</span>
                <span className="edu-meta">
                  {faPct(g.avgPercent)} • {toPersianDigits(g.classCount)} کلاس • {toPersianDigits(g.gradedCount)} نمره
                </span>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="sh-card">
        <div className="edu-label" style={{ marginBottom: 8 }}>روند کلی عملکرد (۴ بازه‌ی زمانی)</div>
        {data.trend.every((p) => p.avgPercent === null) ? (
          <p className="edu-meta">داده‌ی کافی برای رسم روند نیست.</p>
        ) : (
          <div className="analytics-bars">
            {data.trend.map((p, i) => {
              const v = p.avgPercent ?? 0;
              return (
                <div key={i} className="analytics-bar" title={`بازه ${i + 1}: ${faPct(p.avgPercent)} (${toPersianDigits(p.gradedCount)} نمره)`}>
                  <div className="analytics-bar__fill" style={{ height: `${Math.max(4, v)}%` }} />
                  <span className="edu-meta">{toPersianDigits(i + 1)}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="sh-card">
        <div className="edu-label" style={{ marginBottom: 8 }}>کلاس‌ها</div>
        <div className="edu-table-wrap">
          <table className="edu-table">
            <thead>
              <tr>
                <th>کلاس</th>
                <th>پایه / رشته</th>
                <th>دانش‌آموز</th>
                <th>میانگین</th>
                <th>تحویل تکالیف</th>
                <th>تکالیف / آزمون</th>
                <th>وضعیت داده</th>
              </tr>
            </thead>
            <tbody>
              {data.classes.map((c) => (
                <tr key={c.classId}>
                  <td>{c.name}</td>
                  <td className="edu-meta">{c.gradeLevel} — {c.field}</td>
                  <td>{toPersianDigits(c.studentCount)}</td>
                  <td>{faPct(c.avgPercent)}</td>
                  <td>{faPct(c.submissionRate)}</td>
                  <td className="edu-meta">{toPersianDigits(c.assignmentCount)} / {toPersianDigits(c.examCount)}</td>
                  <td>
                    {c.insufficientData ? (
                      <span className="sh-badge sh-badge--warning">داده ناکافی</span>
                    ) : (
                      <span className="sh-badge sh-badge--success">کافی</span>
                    )}
                  </td>
                </tr>
              ))}
              {data.classes.length === 0 && (
                <tr><td colSpan={7} className="edu-meta">کلاسی در این محدوده نیست.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
