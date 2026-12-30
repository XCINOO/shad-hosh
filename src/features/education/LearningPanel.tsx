import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Brain, CalendarClock, CheckCircle2, Circle, Flame, Plus, RefreshCw, TrendingUp, Trash2 } from 'lucide-react';
import { useAuth } from '@/app/providers/AuthProvider';
import { useEducation } from '@/app/providers/EducationProvider';
import { repositories } from '@/data/repositories';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadingState } from '@/components/common/LoadingState';
import { syncLearnerState } from '@/services/learning/learningStore';
import { buildLearningProfile } from '@/services/learning/profile';
import { assessSubjects } from '@/services/learning/assessment';
import { getLearningPrefs, setExplanationStyle, updateLearningPrefs } from '@/services/learning/adaptive';
import {
  addManualTask,
  deleteStudyPlan,
  generateStudyPlan,
  getStudyPlan,
  regeneratePlan,
  removeTask,
  savePlan,
  setTaskStatus,
} from '@/services/learning/studyPlan';
import { buildLearningProgress } from '@/services/learning/progress';
import { buildClassInsights } from '@/services/learning/teacherInsights';
import { EXPLANATION_STYLES } from '@/services/learning/types';
import type { ClassInsight, ExplanationStyle, StudyPlan, StudyTask } from '@/services/learning/types';
import { formatDateFa, toPersianDigits } from '@/utils/format';
import './education.css';

type SubTab = 'dashboard' | 'plan' | 'insights';

const SUB_TABS: { id: SubTab; label: string }[] = [
  { id: 'dashboard', label: 'داشبورد پیشرفت' },
  { id: 'plan', label: 'برنامه‌ی مطالعه' },
  { id: 'insights', label: 'تحلیل کلاس' },
];

function percentBar(pct: number | null, color = 'var(--sh-brand-600)') {
  return (
    <div style={{ height: 8, borderRadius: 4, background: 'var(--sh-bg-subtle)', overflow: 'hidden' }}>
      <div style={{ width: `${Math.min(100, Math.max(0, pct ?? 0))}%`, height: '100%', background: color, borderRadius: 4 }} />
    </div>
  );
}

export const LearningPanel: React.FC = () => {
  const { user } = useAuth();
  const edu = useEducation();
  const isStudent = user?.role === 'student';
  const isTeacher = user?.role === 'teacher';
  const [subTab, setSubTab] = useState<SubTab>('dashboard');
  const [plan, setPlan] = useState<StudyPlan | null>(null);
  const [prefs, setPrefs] = useState(() => (user ? getLearningPrefs(user.id) : null));
  const [insightClassId, setInsightClassId] = useState<string>('');
  const [insight, setInsight] = useState<ClassInsight | null>(null);
  const [insightLoading, setInsightLoading] = useState(false);
  const [newTask, setNewTask] = useState({ title: '', subject: '', minutes: '30', date: '' });

  const myClasses = useMemo(
    () => edu.classes.filter((c) => isStudent || edu.isClassTeacher(c) || edu.isClassStudent(c)),
    [edu.classes, edu.isClassTeacher, edu.isClassStudent, isStudent],
  );

  const profile = useMemo(() => {
    if (!user || !isStudent) return null;
    return buildLearningProfile({
      studentId: user.id,
      gradeLevel: user.gradeLevel,
      grades: edu.myGrades,
      classes: myClasses,
      schedule: edu.schedule,
    });
  }, [user, isStudent, edu.myGrades, myClasses, edu.schedule]);

  const progress = useMemo(
    () => (profile ? buildLearningProgress({ profile, plan }) : null),
    [profile, plan],
  );

  const levels = useMemo(() => (profile ? assessSubjects(profile.subjects) : []), [profile]);

  const reloadPlan = useCallback(() => {
    if (user) setPlan(getStudyPlan(user.id));
  }, [user]);

  // Editing waits for the server copy, so a fresh device cannot overwrite it.
  const [syncedFor, setSyncedFor] = useState('');
  const [syncFailed, setSyncFailed] = useState(false);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void syncLearnerState(user.id).then((ok) => {
      if (cancelled) return;
      reloadPlan();
      setPrefs(getLearningPrefs(user.id));
      setSyncFailed(!ok);
      setSyncedFor(user.id);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.id, reloadPlan]);

  // Teacher insights: load gradebook for the selected own class.
  useEffect(() => {
    if (!isTeacher || !insightClassId || !user) {
      setInsight(null);
      return;
    }
    let cancelled = false;
    setInsightLoading(true);
    repositories.education
      .listGradebook(insightClassId)
      .then((entries) => {
        if (cancelled) return;
        const cls = edu.classes.find((c) => c.id === insightClassId);
        setInsight(
          buildClassInsights({
            classId: insightClassId,
            className: cls?.name ?? 'کلاس',
            gradeEntries: entries,
            subjectFor: (classId) => edu.classes.find((c) => c.id === classId)?.field,
          }),
        );
      })
      .catch(() => !cancelled && setInsight(null))
      .finally(() => !cancelled && setInsightLoading(false));
    return () => {
      cancelled = true;
    };
  }, [isTeacher, insightClassId, user, edu.classes]);

  const teacherClasses = useMemo(() => edu.classes.filter((c) => edu.isClassTeacher(c)), [edu.classes, edu.isClassTeacher]);

  const seed = useMemo(
    () => ({
      assignments: edu.assignments
        .filter((a) => a.status === 'open' && myClasses.some((c) => c.id === a.classId))
        .map((a) => ({
          id: a.id,
          title: a.title,
          className: myClasses.find((c) => c.id === a.classId)?.name,
          dueAt: a.dueAt,
          maxPoints: a.maxPoints,
        })),
      exams: edu.exams
        .filter((e) => (e.status === 'scheduled' || e.status === 'open') && myClasses.some((c) => c.id === e.classId))
        .map((e) => ({
          id: e.id,
          title: e.title,
          className: myClasses.find((c) => c.id === e.classId)?.name,
          scheduledAt: e.scheduledAt,
        })),
      resources: edu.resources.slice(0, 10).map((r) => ({ id: r.id, title: r.title, subject: r.subject })),
    }),
    [edu.assignments, edu.exams, edu.resources, myClasses],
  );

  const handleGenerate = () => {
    if (!user || !profile || !prefs) return;
    const p = savePlan(
      generateStudyPlan({
        studentId: user.id,
        profile,
        prefsDailyMinutes: prefs.dailyMinutes,
        seed,
      }),
    );
    setPlan(p);
  };

  const handleRegenerate = () => {
    if (!user || !profile || !prefs) return;
    setPlan(regeneratePlan(user.id, profile, prefs.dailyMinutes, seed));
  };

  const handleToggleTask = (task: StudyTask) => {
    if (!plan || !user) return;
    setPlan(setTaskStatus(plan, task.id, task.status === 'done' ? 'pending' : 'done'));
  };

  const handleAddTask = () => {
    if (!plan || !newTask.title.trim()) return;
    const date = newTask.date || new Date().toISOString().slice(0, 10);
    setPlan(
      addManualTask(plan, {
        title: newTask.title.trim(),
        subject: newTask.subject.trim() || undefined,
        date,
        plannedMinutes: Number(newTask.minutes) || 30,
      }),
    );
    setNewTask({ title: '', subject: '', minutes: '30', date: '' });
  };

  const tasksByDate = useMemo(() => {
    const map = new Map<string, StudyTask[]>();
    for (const t of plan?.tasks ?? []) {
      const list = map.get(t.date) ?? [];
      list.push(t);
      map.set(t.date, list);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [plan]);

  const visibleSubTabs = SUB_TABS.filter((t) =>
    isStudent ? t.id !== 'insights' : t.id === 'insights',
  );

  if (!user) return null;
  if (!isStudent && !isTeacher) {
    return (
      <EmptyState
        icon={Brain}
        title="بخش یادگیری شخصی برای نقش شما فعال نیست"
        description="دانش‌آموزان پروفایل و برنامه‌ی شخصی دارند و معلمان تحلیل کلاس خود را می‌بینند."
      />
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {visibleSubTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`sh-btn sh-btn--sm ${subTab === t.id ? 'sh-btn--primary' : 'sh-btn--secondary'}`}
            onClick={() => setSubTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {syncFailed && (
        <p role="status">همگام‌سازی با سرور انجام نشد؛ تغییرات فعلاً روی همین دستگاه می‌ماند.</p>
      )}

      {edu.isLoading || syncedFor !== user.id ? (
        <LoadingState label="در حال تحلیل داده‌های یادگیری..." />
      ) : isStudent ? (
        <>
          {subTab === 'dashboard' && progress && profile && (
            <div className="edu-grid">
              <div className="sh-card sh-card--padded">
                <div className="edu-label">پیشرفت کلی</div>
                <div style={{ fontSize: 'var(--sh-text-2xl, 28px)', fontWeight: 700 }}>
                  {progress.overallPercent != null ? `${toPersianDigits(progress.overallPercent)}٪` : '—'}
                </div>
                <div style={{ marginTop: 8 }}>{percentBar(progress.overallPercent)}</div>
                <div className="edu-meta" style={{ marginTop: 8 }}>
                  {toPersianDigits(progress.gradedCount)} نمره مبنای تحلیل
                </div>
              </div>
              <div className="sh-card sh-card--padded">
                <div className="edu-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Flame size={14} /> تداوم یادگیری
                </div>
                <div style={{ fontSize: 'var(--sh-text-2xl, 28px)', fontWeight: 700 }}>
                  {toPersianDigits(progress.streakDays)} روز
                </div>
                <div className="edu-meta" style={{ marginTop: 8 }}>
                  {toPersianDigits(progress.completedTasks)} از {toPersianDigits(progress.totalTasks)} تکلیف برنامه انجام شد
                </div>
              </div>
              <div className="sh-card sh-card--padded" style={{ gridColumn: '1 / -1' }}>
                <div className="edu-label">عملکرد به تفکیک درس</div>
                {progress.subjects.length === 0 ? (
                  <p className="edu-meta">هنوز داده‌ای نیست — پس از ثبت نمرات اینجا نمایش داده می‌شود.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 8 }}>
                    {progress.subjects.map((s) => {
                      const lvl = levels.find((l) => l.subject === s.subject);
                      return (
                        <div key={s.subject}>
                          <div className="edu-row" style={{ marginBottom: 4 }}>
                            <span style={{ fontSize: 'var(--sh-text-sm)', fontWeight: 600 }}>{s.subject}</span>
                            <span className="edu-meta">
                              {toPersianDigits(s.avgPercent)}٪ • {toPersianDigits(s.gradedCount)} نمره
                              {lvl?.level ? ` • سطح ${toPersianDigits(lvl.level)}/۵` : ' • داده کم'}
                              {s.trend > 0 ? ' ↑' : s.trend < 0 ? ' ↓' : ''}
                            </span>
                          </div>
                          {percentBar(s.avgPercent, s.avgPercent >= 60 ? 'var(--sh-brand-600)' : 'var(--sh-warning-text, #b45309)')}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              {(profile.weakTopics.length > 0 || profile.goals.length > 0) && (
                <div className="sh-card sh-card--padded">
                  <div className="edu-label">نیازمند توجه</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                    {profile.weakTopics.map((t) => (
                      <span key={`${t.subject}-${t.topic}`} className="sh-badge sh-badge--warning">
                        {t.topic} ({toPersianDigits(Math.round(t.avgPercent))}٪)
                      </span>
                    ))}
                    {profile.goals.map((g) => (
                      <span key={g} className="sh-badge sh-badge--info">{g}</span>
                    ))}
                  </div>
                </div>
              )}
              {progress.nextActions.length > 0 && (
                <div className="sh-card sh-card--padded">
                  <div className="edu-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <TrendingUp size={14} /> قدم‌های بعدی
                  </div>
                  <ul style={{ margin: '8px 0 0', paddingInlineStart: 18, fontSize: 'var(--sh-text-sm)', lineHeight: 2 }}>
                    {progress.nextActions.map((a) => <li key={a}>{a}</li>)}
                  </ul>
                </div>
              )}
            </div>
          )}

          {subTab === 'plan' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="sh-card sh-card--padded">
                <div className="edu-row">
                  <div>
                    <div className="edu-label">تنظیمات برنامه</div>
                    <p className="edu-meta" style={{ margin: '4px 0 0' }}>
                      سبک آموزش: {EXPLANATION_STYLES.find((s) => s.id === prefs?.style)?.label} —{' '}
                      {prefs ? toPersianDigits(prefs.dailyMinutes) : '—'} دقیقه در روز
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <select
                      className="sh-input"
                      style={{ minHeight: 36, width: 'auto' }}
                      value={prefs?.style ?? 'simple'}
                      onChange={(e) => user && setPrefs(setExplanationStyle(user.id, e.target.value as ExplanationStyle))}
                      aria-label="سبک توضیح معلم هوشمند"
                    >
                      {EXPLANATION_STYLES.map((s) => (
                        <option key={s.id} value={s.id}>{s.label}</option>
                      ))}
                    </select>
                    <input
                      className="sh-input"
                      style={{ minHeight: 36, width: 110 }}
                      type="number"
                      min={15}
                      max={240}
                      step={15}
                      value={prefs?.dailyMinutes ?? 45}
                      onChange={(e) =>
                        user && setPrefs(updateLearningPrefs(user.id, { dailyMinutes: Number(e.target.value) }))
                      }
                      aria-label="دقایق مطالعه در روز"
                    />
                  </div>
                </div>
              </div>

              <div className="sh-card sh-card--padded">
                <div className="edu-row" style={{ marginBottom: 10 }}>
                  <div className="edu-label">برنامه‌ی مطالعه</div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {!plan ? (
                      <button type="button" className="sh-btn sh-btn--primary sh-btn--sm" onClick={handleGenerate} disabled={!profile}>
                        <CalendarClock size={15} /> ساخت برنامه
                      </button>
                    ) : (
                      <>
                        <button type="button" className="sh-btn sh-btn--secondary sh-btn--sm" onClick={handleRegenerate}>
                          <RefreshCw size={14} /> بازتولید
                        </button>
                        <button
                          type="button"
                          className="sh-btn sh-btn--ghost sh-btn--sm"
                          onClick={() => {
                            if (user) {
                              deleteStudyPlan(user.id);
                              setPlan(null);
                            }
                          }}
                        >
                          <Trash2 size={14} /> حذف
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {!plan ? (
                  <p className="edu-meta">
                    برنامه‌ای ساخته نشده. با «ساخت برنامه» بر اساس نقاط ضعف، مهلت تکالیف و آزمون‌ها و زمان مطالعه‌ی روزانه‌ات برنامه می‌سازی.
                  </p>
                ) : tasksByDate.length === 0 ? (
                  <p className="edu-meta">برنامه خالی است — تکلیف دستی اضافه کن یا بازتولید کن.</p>
                ) : (
                  tasksByDate.map(([date, tasks]) => (
                    <div key={date} style={{ marginBottom: 14 }}>
                      <div className="edu-label" style={{ marginBottom: 6 }}>{formatDateFa(date)}</div>
                      {tasks.map((t) => (
                        <div key={t.id} className="edu-row" style={{ padding: '6px 0', borderBottom: '1px solid var(--sh-border-subtle)' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                            <button
                              type="button"
                              className="sh-icon-btn"
                              onClick={() => handleToggleTask(t)}
                              aria-label={t.status === 'done' ? 'بازگشت به انجام‌نشده' : 'علامت انجام‌شده'}
                            >
                              {t.status === 'done' ? <CheckCircle2 size={18} color="var(--sh-brand-600)" /> : <Circle size={18} />}
                            </button>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: 'var(--sh-text-sm)', textDecoration: t.status === 'done' ? 'line-through' : 'none', opacity: t.status === 'done' ? 0.7 : 1 }}>
                                {t.title}
                              </div>
                              <div className="edu-meta">
                                {t.subject ? `${t.subject} • ` : ''}{toPersianDigits(t.plannedMinutes)} دقیقه
                                {t.source === 'manual' ? ' • دستی' : ''}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            className="sh-icon-btn"
                            onClick={() => plan && setPlan(removeTask(plan, t.id))}
                            aria-label="حذف تکلیف"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      ))}
                    </div>
                  ))
                )}
              </div>

              {plan && (
                <div className="sh-card sh-card--padded">
                  <div className="edu-label" style={{ marginBottom: 8 }}>افزودن تکلیف دستی</div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <input
                      className="sh-input"
                      style={{ flex: '2 1 200px' }}
                      placeholder="عنوان تکلیف"
                      value={newTask.title}
                      onChange={(e) => setNewTask((s) => ({ ...s, title: e.target.value }))}
                      maxLength={200}
                    />
                    <input
                      className="sh-input"
                      style={{ flex: '1 1 120px' }}
                      placeholder="درس (اختیاری)"
                      value={newTask.subject}
                      onChange={(e) => setNewTask((s) => ({ ...s, subject: e.target.value }))}
                      maxLength={60}
                    />
                    <input
                      className="sh-input"
                      style={{ width: 90 }}
                      type="number"
                      min={5}
                      max={180}
                      value={newTask.minutes}
                      onChange={(e) => setNewTask((s) => ({ ...s, minutes: e.target.value }))}
                      aria-label="دقایق"
                    />
                    <input
                      className="sh-input"
                      style={{ width: 150 }}
                      type="date"
                      value={newTask.date}
                      onChange={(e) => setNewTask((s) => ({ ...s, date: e.target.value }))}
                      aria-label="تاریخ"
                    />
                    <button type="button" className="sh-btn sh-btn--primary sh-btn--sm" onClick={handleAddTask} disabled={!newTask.title.trim()}>
                      <Plus size={15} /> افزودن
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        /* Teacher view */
        <>
          {subTab === 'insights' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="sh-card sh-card--padded">
                <div className="edu-label" style={{ marginBottom: 8 }}>کلاس خود را انتخاب کن</div>
                {teacherClasses.length === 0 ? (
                  <p className="edu-meta">هنوز کلاسی به تو اختصاص نیافته است.</p>
                ) : (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {teacherClasses.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className={`sh-btn sh-btn--sm ${insightClassId === c.id ? 'sh-btn--primary' : 'sh-btn--secondary'}`}
                        onClick={() => setInsightClassId(c.id)}
                      >
                        {c.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {insightLoading ? (
                <LoadingState label="در حال تحلیل عملکرد کلاس..." />
              ) : insight ? (
                <>
                  <div className="sh-card sh-card--padded">
                    <div className="edu-label">{insight.className}</div>
                    <p className="edu-meta" style={{ margin: '6px 0 0' }}>{insight.summary}</p>
                  </div>
                  <div className="edu-grid">
                    <div className="sh-card sh-card--padded" style={{ gridColumn: '1 / -1' }}>
                      <div className="edu-label">دانش‌آموزان نیازمند حمایت</div>
                      {insight.students.filter((s) => s.needsSupport).length === 0 ? (
                        <p className="edu-meta" style={{ marginTop: 6 }}>
                          {insight.students.length ? 'همه‌ی دانش‌آموزان با حداقل ۲ نمره بالای آستانه هستند.' : 'نمره‌ای ثبت نشده است.'}
                        </p>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                          {insight.students.filter((s) => s.needsSupport).map((s) => (
                            <div key={s.studentId} className="edu-row">
                              <span style={{ fontSize: 'var(--sh-text-sm)' }}>{s.studentName}</span>
                              <span className="edu-meta">
                                میانگین {toPersianDigits(s.avgPercent ?? 0)}٪ • {toPersianDigits(s.gradedCount)} نمره
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="sh-card sh-card--padded">
                      <div className="edu-label">ضعف‌های پرتکرار کلاس</div>
                      {insight.commonWeakTopics.length === 0 ? (
                        <p className="edu-meta" style={{ marginTop: 6 }}>موضوع ضعیف پرتکراری شناسایی نشد.</p>
                      ) : (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                          {insight.commonWeakTopics.map((t) => (
                            <span key={`${t.subject}-${t.topic}`} className="sh-badge sh-badge--warning">
                              {t.topic} ({toPersianDigits(Math.round(t.avgPercent))}٪)
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="sh-card sh-card--padded">
                      <div className="edu-label">میانگین درس‌ها</div>
                      {insight.subjects.length === 0 ? (
                        <p className="edu-meta" style={{ marginTop: 6 }}>داده‌ای نیست.</p>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
                          {insight.subjects.map((s) => (
                            <div key={s.subject}>
                              <div className="edu-row" style={{ marginBottom: 4 }}>
                                <span style={{ fontSize: 'var(--sh-text-sm)' }}>{s.subject}</span>
                                <span className="edu-meta">{toPersianDigits(s.avgPercent)}٪</span>
                              </div>
                              {percentBar(s.avgPercent)}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                  <p className="edu-meta">
                    نکته: تحلیل‌ها فقط از دفتر نمرات کلاس خودت ساخته می‌شوند و به گفت‌وگوهای خصوصی دانش‌آموزان دسترسی ندارند.
                  </p>
                </>
              ) : (
                <EmptyState icon={Brain} title="کلاسی انتخاب نشده" description="برای مشاهده‌ی تحلیل، یکی از کلاس‌هایت را انتخاب کن." />
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
