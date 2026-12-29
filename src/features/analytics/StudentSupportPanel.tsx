import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, HelpCircle } from 'lucide-react';
import type { UserProfile } from '@/types/user.types';
import { assessStudentRisks } from '@/services/analytics/studentRisk';
import type { AnalyticsFilters, RiskLevel, StudentRisk } from '@/services/analytics/types';
import { formatDateFa, toPersianDigits } from '@/utils/format';

const LEVEL_META: Record<RiskLevel, { label: string; badge: string; icon: React.ComponentType<{ size?: number }> }> = {
  high: { label: 'اولویت بالا', badge: 'sh-badge--danger', icon: AlertTriangle },
  attention: { label: 'نیازمند توجه', badge: 'sh-badge--warning', icon: AlertTriangle },
  normal: { label: 'عادی', badge: 'sh-badge--success', icon: CheckCircle2 },
};

const CONFIDENCE_FA: Record<string, string> = { high: 'بالا', medium: 'متوسط', low: 'کم' };

export const StudentSupportPanel: React.FC<{ user: UserProfile; filters: AnalyticsFilters }> = ({ user, filters }) => {
  const [risks, setRisks] = useState<StudentRisk[]>([]);
  const [levelFilter, setLevelFilter] = useState<'all' | RiskLevel | 'insufficient'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    assessStudentRisks(user, filters)
      .then((r) => {
        if (alive) setRisks(r);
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
  }, [user, filters]);

  const filtered = useMemo(
    () =>
      risks.filter((r) => {
        if (levelFilter === 'insufficient') return r.insufficientData;
        if (levelFilter === 'all') return true;
        return !r.insufficientData && r.level === levelFilter;
      }),
    [risks, levelFilter],
  );

  const counts = useMemo(() => {
    const c = { high: 0, attention: 0, insufficient: 0 };
    for (const r of risks) {
      if (r.insufficientData) c.insufficient += 1;
      else if (r.level === 'high') c.high += 1;
      else if (r.level === 'attention') c.attention += 1;
    }
    return c;
  }, [risks]);

  if (loading) return <div className="edu-meta">در حال ارزیابی شواهد...</div>;
  if (error) return <div className="edu-meta" style={{ color: 'var(--sh-danger, #dc2626)' }}>{error}</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="edu-grid">
        <div className="sh-card">
          <div className="edu-label">اولویت بالا</div>
          <div style={{ fontSize: 'var(--sh-text-2xl, 24px)', fontWeight: 700, color: 'var(--sh-danger, #dc2626)' }}>{toPersianDigits(counts.high)}</div>
        </div>
        <div className="sh-card">
          <div className="edu-label">نیازمند توجه</div>
          <div style={{ fontSize: 'var(--sh-text-2xl, 24px)', fontWeight: 700, color: 'var(--sh-warning, #d97706)' }}>{toPersianDigits(counts.attention)}</div>
        </div>
        <div className="sh-card">
          <div className="edu-label">داده ناکافی</div>
          <div style={{ fontSize: 'var(--sh-text-2xl, 24px)', fontWeight: 700 }}>{toPersianDigits(counts.insufficient)}</div>
          <div className="edu-meta">به‌عنوان ریسک تلقی نمی‌شوند</div>
        </div>
      </div>

      <div className="sh-card">
        <div className="edu-row" style={{ marginBottom: 10 }}>
          <div className="edu-label">فیلتر سطح</div>
          <select className="sh-input" style={{ maxWidth: 200 }} value={levelFilter} onChange={(e) => setLevelFilter(e.target.value as typeof levelFilter)}>
            <option value="all">همه</option>
            <option value="high">اولویت بالا</option>
            <option value="attention">نیازمند توجه</option>
            <option value="insufficient">داده ناکافی</option>
          </select>
        </div>
        <p className="edu-meta" style={{ marginBottom: 10 }}>
          هر هشدار فقط بر اساس شواهد واقعی (افت نمره، تکالیف تحویل‌نشده، آزمون ضعیف، مباحث ضعیف مکرر) صادر می‌شود؛
          اطمینان داده بر اساس حجم رکوردهاست. این فهرست برای حمایت آموزشی است، نه رتبه‌بندی.
        </p>

        {filtered.length === 0 ? (
          <p className="edu-meta">موردی مطابق فیلتر یافت نشد.</p>
        ) : (
          filtered.map((r) => {
            const meta = r.insufficientData ? null : LEVEL_META[r.level];
            const Icon = meta?.icon ?? HelpCircle;
            return (
              <div key={`${r.classId}-${r.studentId}`} className="sh-card" style={{ marginBottom: 10, background: 'var(--sh-bg-subtle)' }}>
                <div className="edu-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Icon size={18} color={r.level === 'high' ? 'var(--sh-danger, #dc2626)' : 'var(--sh-warning, #d97706)'} />
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 'var(--sh-text-sm)' }}>{r.studentName}</div>
                      <div className="edu-meta">{r.className}</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    {r.insufficientData ? (
                      <span className="sh-badge sh-badge--neutral">داده ناکافی</span>
                    ) : (
                      <span className={`sh-badge ${meta!.badge}`}>{meta!.label}</span>
                    )}
                    <span className="edu-meta">اطمینان: {CONFIDENCE_FA[r.confidence]}</span>
                  </div>
                </div>

                {!r.insufficientData && (
                  <>
                    <div className="edu-meta" style={{ marginTop: 8 }}>
                      میانگین: {r.avgPercent === null ? '—' : `${toPersianDigits(Math.round(r.avgPercent))}٪`} • {toPersianDigits(r.dataPoints)} رکورد داده
                    </div>
                    {r.evidence.length > 0 && (
                      <ul style={{ margin: '8px 0 0', paddingInlineStart: 18 }}>
                        {r.evidence.map((e, i) => (
                          <li key={i} className="edu-meta" style={{ marginBottom: 4 }}>
                            <strong>{e.label}:</strong> {e.detail}
                            {e.at ? ` (${formatDateFa(e.at)})` : ''}
                          </li>
                        ))}
                      </ul>
                    )}
                    {r.recommendedActions.length > 0 && (
                      <div style={{ marginTop: 8 }}>
                        <div className="edu-label">اقدام‌های پیشنهادی</div>
                        <ul style={{ margin: '4px 0 0', paddingInlineStart: 18 }}>
                          {r.recommendedActions.map((a, i) => (
                            <li key={i} className="edu-meta" style={{ marginBottom: 2 }}>{a}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                )}
                {r.insufficientData && (
                  <div className="edu-meta" style={{ marginTop: 6 }}>
                    فقط {toPersianDigits(r.dataPoints)} رکورد داده موجود است؛ برای ارزیابی ریسک، داده‌ی بیشتری لازم است.
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
