import { useSwipeTabs } from '@/hooks/useSwipeTabs';
import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpenCheck,
  ClipboardList,
  FileDown,
  LifeBuoy,
  Users,
} from 'lucide-react';
import { useAuth } from '@/app/providers/AuthProvider';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadingState } from '@/components/common/LoadingState';
import { accessibleClasses, isAnalyticsStaff } from '@/services/analytics/schoolAnalytics';
import type { AnalyticsFilters } from '@/services/analytics/types';
import type { SchoolClass } from '@/types/education.types';
import { SchoolOverviewPanel } from './SchoolOverviewPanel';
import { ClassAnalyticsPanel } from './ClassAnalyticsPanel';
import { StudentSupportPanel } from './StudentSupportPanel';
import { TeacherInsightsPanel } from './TeacherInsightsPanel';
import { InterventionsPanel } from './InterventionsPanel';
import { ReportsPanel } from './ReportsPanel';
// Shared edu-* primitives (edu-grid, edu-label, edu-meta, edu-row) used throughout this page.
// Without this import the layout depends on the Education page having been opened first.
import '@/features/education/education.css';
import './analytics.css';

type AnalyticsTab = 'overview' | 'classes' | 'support' | 'teachers' | 'interventions' | 'reports';

const TABS: { id: AnalyticsTab; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
  { id: 'overview', label: 'نمای کلی', icon: BarChart3 },
  { id: 'classes', label: 'تحلیل کلاس', icon: BookOpenCheck },
  { id: 'support', label: 'پشتیبانی دانش‌آموز', icon: LifeBuoy },
  { id: 'teachers', label: 'تحلیل معلمان', icon: Users },
  { id: 'interventions', label: 'مداخله‌ها', icon: ClipboardList },
  { id: 'reports', label: 'گزارش‌ها', icon: FileDown },
];

export const AnalyticsPage: React.FC = () => {
  const { user } = useAuth();
  const [tab, setTab] = useState<AnalyticsTab>('overview');
  const [filters, setFilters] = useState<AnalyticsFilters>({});
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [loadingClasses, setLoadingClasses] = useState(true);

  const staff = isAnalyticsStaff(user);

  useEffect(() => {
    if (!user || !staff) {
      setLoadingClasses(false);
      return;
    }
    let alive = true;
    setLoadingClasses(true);
    accessibleClasses(user)
      .then((mine) => {
        if (alive) setClasses(mine);
      })
      .catch(() => {
        if (alive) setClasses([]);
      })
      .finally(() => {
        if (alive) setLoadingClasses(false);
      });
    return () => {
      alive = false;
    };
  }, [user, staff]);

  const gradeLevels = useMemo(() => [...new Set(classes.map((c) => c.gradeLevel))].sort((a, b) => a.localeCompare(b, 'fa')), [classes]);
  const swipe = useSwipeTabs(TABS.map((t) => t.id), tab, setTab);
  const subjects = useMemo(() => [...new Set(classes.map((c) => c.field).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fa')), [classes]);

  if (!user || !staff) {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <div className="sh-card" style={{ maxWidth: 480 }}>
          <EmptyState
            icon={BarChart3}
            title="دسترسی محدود"
            description="تحلیل‌های مدرسه برای کادر آموزشی (معلم، معاون و مدیر) در دسترس است."
          />
        </div>
      </div>
    );
  }

  const setFilter = (patch: Partial<AnalyticsFilters>) => setFilters((f) => ({ ...f, ...patch }));

  return (
    <div {...swipe} className="analytics-page">
      <header className="analytics-page__header">
        <div>
          <h1 className="analytics-page__title">
            <BarChart3 size={22} />
            هوش تحلیلی مدرسه
          </h1>
          <p className="edu-meta" style={{ margin: '4px 0 0' }}>
            همه‌ی آمار از داده‌های واقعی و مجاز شما محاسبه می‌شود؛ داده‌ی ناکافی به‌صورت صادقانه مشخص می‌گردد.
          </p>
        </div>
      </header>

      <div className="sci-tabs" role="tablist">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`sh-btn sh-btn--sm ${tab === t.id ? 'sh-btn--primary' : 'sh-btn--secondary'}`}
              onClick={() => setTab(t.id)}
            >
              <Icon size={14} />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Shared filters — applied to every analytics tab. */}
      <div className="sh-card analytics-filters">
        <div className="analytics-filters__grid">
          <label className="edu-label">
            پایه
            <select
              className="sh-input"
              value={filters.gradeLevel ?? ''}
              onChange={(e) => setFilter({ gradeLevel: e.target.value || undefined })}
            >
              <option value="">همه</option>
              {gradeLevels.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </label>
          <label className="edu-label">
            کلاس
            <select
              className="sh-input"
              value={filters.classId ?? ''}
              onChange={(e) => setFilter({ classId: (e.target.value || undefined) as AnalyticsFilters['classId'] })}
            >
              <option value="">همه</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
          <label className="edu-label">
            رشته
            <select
              className="sh-input"
              value={filters.subject ?? ''}
              onChange={(e) => setFilter({ subject: e.target.value || undefined })}
            >
              <option value="">همه</option>
              {subjects.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="edu-label">
            از تاریخ
            <input
              type="date"
              className="sh-input"
              value={filters.from ?? ''}
              onChange={(e) => setFilter({ from: e.target.value || undefined })}
            />
          </label>
          <label className="edu-label">
            تا تاریخ
            <input
              type="date"
              className="sh-input"
              value={filters.to ?? ''}
              onChange={(e) => setFilter({ to: e.target.value || undefined })}
            />
          </label>
          {(filters.gradeLevel || filters.classId || filters.subject || filters.from || filters.to) && (
            <button type="button" className="sh-btn sh-btn--secondary" onClick={() => setFilters({})}>
              حذف فیلترها
            </button>
          )}
        </div>
      </div>

      {loadingClasses ? (
        <LoadingState label="در حال بارگذاری کلاس‌ها..." />
      ) : (
        <>
          {tab === 'overview' && <SchoolOverviewPanel user={user} filters={filters} />}
          {tab === 'classes' && <ClassAnalyticsPanel user={user} filters={filters} />}
          {tab === 'support' && <StudentSupportPanel user={user} filters={filters} />}
          {tab === 'teachers' && <TeacherInsightsPanel user={user} filters={filters} />}
          {tab === 'interventions' && <InterventionsPanel user={user} />}
          {tab === 'reports' && <ReportsPanel user={user} filters={filters} />}
        </>
      )}
    </div>
  );
};
