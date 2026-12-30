import { schoolLabel } from '@/utils/schoolLabel';
import { useSwipeTabs } from '@/hooks/useSwipeTabs';
import React, { useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  Brain,
  CalendarDays,
  ClipboardList,
  FileText,
  GraduationCap,
  Library,
  Users,
} from 'lucide-react';
import { useAuth } from '@/app/providers/AuthProvider';
import { useEducation } from '@/app/providers/EducationProvider';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadingState } from '@/components/common/LoadingState';
import { hasPermission } from '@/permissions/permissionChecker';
import { toPersianDigits } from '@/utils/format';
import { AssignmentsPanel } from './AssignmentsPanel';
import { ClassesPanel } from './ClassesPanel';
import { ExamsPanel } from './ExamsPanel';
import { GradebookPanel } from './GradebookPanel';
import { LearningPanel } from './LearningPanel';
import { ResourcesPanel } from './ResourcesPanel';
import { SchedulePanel } from './SchedulePanel';
import './education.css';

type EduTab = 'classes' | 'assignments' | 'exams' | 'resources' | 'schedule' | 'grades' | 'learning';

const TABS: { id: EduTab; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
  { id: 'classes', label: 'کلاس‌ها', icon: Users },
  { id: 'assignments', label: 'تکالیف', icon: ClipboardList },
  { id: 'exams', label: 'آزمون‌ها', icon: FileText },
  { id: 'resources', label: 'منابع آموزشی', icon: Library },
  { id: 'schedule', label: 'برنامه درسی', icon: CalendarDays },
  { id: 'grades', label: 'نمرات', icon: GraduationCap },
  { id: 'learning', label: 'یادگیری', icon: Brain },
];

export const EducationPage: React.FC = () => {
  const { user } = useAuth();
  const edu = useEducation();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab') as EduTab | null;
  const activeTab: EduTab = TABS.some((t) => t.id === rawTab) ? (rawTab as EduTab) : 'classes';

  // Load education data only when an authorized user opens this route.
  useEffect(() => {
    if (user && hasPermission(user, 'access_education')) {
      void edu.refresh();
    }
  }, [user, edu.refresh]);

  const canSeeGrades = hasPermission(user, 'view_gradebook');
  const visibleTabs = useMemo(() => TABS.filter((t) => t.id !== 'grades' || canSeeGrades), [canSeeGrades]);

  const setTab = (tab: EduTab) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };

  const swipe = useSwipeTabs(visibleTabs.map((t) => t.id), activeTab, setTab);

  if (!user || !hasPermission(user, 'access_education')) {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <div className="sh-card" style={{ maxWidth: 460 }}>
          <EmptyState
            icon={BookOpen}
            title="دسترسی به آموزش محدود است"
            description="بخش آموزش برای اعضای تاییدشده مدرسه فعال است."
          />
        </div>
      </div>
    );
  }

  const openAssignments = edu.assignments.filter((a) => a.status === 'open').length;
  const openExams = edu.exams.filter((e) => e.status === 'open' || e.status === 'scheduled').length;

  return (
    <div {...swipe} style={{ flex: 1, overflowY: 'auto', padding: 'clamp(16px, 3vw, 28px)' }}>
      <div style={{ maxWidth: 1120, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 'var(--sh-text-xl)' }}>فضای آموزشی</h1>
          <p style={{ margin: '4px 0 0', fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-muted)' }}>
            {schoolLabel(user, user.schoolName) && `${user.schoolName} — `}کلاس‌ها، تکالیف، آزمون‌ها و منابع درسی
          </p>
        </div>

        <div className="sci-tabs" role="tablist">
          {visibleTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(tab.id)}
                className={`sh-btn sh-btn--sm ${active ? 'sh-btn--primary' : 'sh-btn--secondary'}`}
              >
                <Icon size={14} />
                {tab.label}
                {tab.id === 'assignments' && openAssignments > 0 && (
                  <span className="sh-badge sh-badge--warning">{toPersianDigits(openAssignments)}</span>
                )}
                {tab.id === 'exams' && openExams > 0 && (
                  <span className="sh-badge sh-badge--info">{toPersianDigits(openExams)}</span>
                )}
              </button>
            );
          })}
        </div>

        {edu.isLoading ? (
          <LoadingState label="در حال بارگذاری اطلاعات آموزشی..." />
        ) : (
          <>
            {activeTab === 'classes' && <ClassesPanel />}
            {activeTab === 'assignments' && <AssignmentsPanel />}
            {activeTab === 'exams' && <ExamsPanel />}
            {activeTab === 'resources' && <ResourcesPanel />}
            {activeTab === 'schedule' && <SchedulePanel />}
            {activeTab === 'grades' && <GradebookPanel />}
            {activeTab === 'learning' && <LearningPanel />}
          </>
        )}
      </div>
    </div>
  );
};
