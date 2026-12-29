import React, { useEffect, useState } from 'react';
import type { UserProfile } from '@/types/user.types';
import { collectTeacherInsights } from '@/services/analytics/teacherInsights';
import { isOversightRole } from '@/services/analytics/schoolAnalytics';
import type { AnalyticsFilters, TeacherInsight } from '@/services/analytics/types';
import { toPersianDigits } from '@/utils/format';

function faPct(v: number | null): string {
  return v === null ? '—' : `${toPersianDigits(Math.round(v))}٪`;
}

export const TeacherInsightsPanel: React.FC<{ user: UserProfile; filters: AnalyticsFilters }> = ({ user, filters }) => {
  const [insights, setInsights] = useState<TeacherInsight[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    collectTeacherInsights(user, filters)
      .then((d) => {
        if (alive) setInsights(d);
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

  if (loading) return <div className="edu-meta">در حال محاسبه‌ی تحلیل معلمان...</div>;
  if (error) return <div className="edu-meta" style={{ color: 'var(--sh-danger, #dc2626)' }}>{error}</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="sh-card edu-meta">
        {isOversightRole(user.role)
          ? 'دید کلی مدرسه: تحلیل هر معلم بر اساس کلاس‌های خودش محاسبه می‌شود و رتبه‌بندی ساده انجام نمی‌گردد — حجم داده و شرایط هر کلاس لحاظ شده است.'
          : 'تحلیل عملکرد آموزشی شما بر اساس کلاس‌هایی که مدیریت می‌کنید. این آمار برای حمایت از بهبود تدریس است، نه رتبه‌بندی.'}
      </div>

      {insights.length === 0 ? (
        <div className="sh-card"><p className="edu-meta">داده‌ای برای تحلیل معلمان در این محدوده نیست.</p></div>
      ) : (
        insights.map((t) => (
          <div key={t.teacherId} className="sh-card">
            <div className="edu-row">
              <div>
                <div style={{ fontWeight: 600 }}>{t.teacherName}</div>
                <div className="edu-meta">
                  {toPersianDigits(t.classCount)} کلاس: {t.classNames.join('، ')}
                </div>
              </div>
              <div className="edu-meta">
                {toPersianDigits(t.studentCount)} دانش‌آموز • {toPersianDigits(t.gradedCount)} نمره
              </div>
            </div>
            <div className="edu-grid" style={{ marginTop: 10 }}>
              <div>
                <div className="edu-label">میانگین عملکرد دانش‌آموزان</div>
                <div style={{ fontSize: 'var(--sh-text-xl, 20px)', fontWeight: 700 }}>{faPct(t.avgPercent)}</div>
              </div>
              <div>
                <div className="edu-label">نیازمند حمایت</div>
                <div style={{ fontSize: 'var(--sh-text-xl, 20px)', fontWeight: 700 }}>{faPct(t.supportRatio)}</div>
              </div>
              <div>
                <div className="edu-label">تکالیف تصحیح‌نشده</div>
                <div style={{ fontSize: 'var(--sh-text-xl, 20px)', fontWeight: 700 }}>{toPersianDigits(t.ungradedBacklog)}</div>
              </div>
            </div>
            <p className="edu-meta" style={{ marginTop: 8 }}>{t.note}</p>
          </div>
        ))
      )}
    </div>
  );
};
