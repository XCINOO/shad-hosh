import React, { useEffect, useMemo, useState } from 'react';
import { FileText, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '@/app/providers/AuthProvider';
import { useEducation } from '@/app/providers/EducationProvider';
import { useToast } from '@/app/providers/ToastProvider';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadingState } from '@/components/common/LoadingState';
import { ModalDialog } from '@/components/dialogs/ModalDialog';
import { repositories } from '@/data/repositories';
import type { Exam, ExamAttempt, ExamAnswer, ExamQuestion, SchoolClass, StudentExam } from '@/types/education.types';
import { formatDateFa, toPersianDigits } from '@/utils/format';

const inputStyle: React.CSSProperties = { width: '100%' };

interface DraftQuestion {
  key: string;
  kind: 'mcq' | 'essay';
  text: string;
  options: string[];
  correctOptionIndex: number;
  points: string;
}

const newDraftQuestion = (kind: 'mcq' | 'essay'): DraftQuestion => ({
  key: `q-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
  kind,
  text: '',
  options: kind === 'mcq' ? ['', '', '', ''] : [],
  correctOptionIndex: 0,
  points: '5',
});

function classNameOf(classes: SchoolClass[], id: string): string {
  return classes.find((c) => c.id === id)?.name ?? 'کلاس حذف‌شده';
}

const STATUS_FA: Record<Exam['status'], string> = {
  draft: 'پیش‌نویس',
  scheduled: 'زمان‌بندی‌شده',
  open: 'باز',
  closed: 'بسته',
};

export const ExamsPanel: React.FC = () => {
  const { user } = useAuth();
  const edu = useEducation();
  const { showToast } = useToast();

  const [classFilter, setClassFilter] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [attempts, setAttempts] = useState<ExamAttempt[]>([]);
  const [attemptsLoading, setAttemptsLoading] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [taking, setTaking] = useState<{ exam: StudentExam; attempt: ExamAttempt } | null>(null);
  const [answers, setAnswers] = useState<Record<string, ExamAnswer>>({});
  const [essayGrades, setEssayGrades] = useState<Record<string, Record<string, string>>>({});
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState({ classId: '', title: '', description: '', scheduledAt: '', durationMinutes: '60' });
  const [questions, setQuestions] = useState<DraftQuestion[]>([newDraftQuestion('mcq')]);

  const exams = useMemo(
    () => edu.exams.filter((e) => !classFilter || e.classId === classFilter),
    [edu.exams, classFilter],
  );
  const openExam = exams.find((e) => e.id === openId) ?? null;
  const openClass = openExam ? edu.classes.find((c) => c.id === openExam.classId) : undefined;
  const canManageOpen = openClass ? edu.canManageClass(openClass) : false;
  const isStudentOfOpen = openClass ? edu.isClassStudent(openClass) : false;

  const loadAttempts = async (examId: string) => {
    setAttemptsLoading(true);
    try {
      setAttempts(await repositories.education.listExamAttempts(examId));
    } catch {
      setAttempts([]);
    } finally {
      setAttemptsLoading(false);
    }
  };

  useEffect(() => {
    if (openId && canManageOpen) void loadAttempts(openId);
    else setAttempts([]);
    setEssayGrades({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId, canManageOpen]);

  const run = async (fn: () => Promise<unknown>, okMsg: string) => {
    setBusy(true);
    try {
      await fn();
      await edu.refresh();
      if (openId) await loadAttempts(openId);
      showToast(okMsg, 'success');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'عملیات ناموفق بود.', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const managedClasses = edu.classes.filter((c) => edu.canManageClass(c));

  const startExam = async (exam: Exam) => {
    setBusy(true);
    try {
      const [full, attempt] = await Promise.all([
        repositories.education.getExam(exam.id),
        repositories.education.startExamAttempt(exam.id),
      ]);
      if (!full || full.questions.length === 0) throw new Error('سؤالات آزمون در دسترس نیست.');
      setTaking({ exam: full as StudentExam, attempt });
      const initial: Record<string, ExamAnswer> = {};
      for (const q of full.questions) {
        const prev = attempt.answers.find((a) => a.questionId === q.id);
        if (prev) initial[q.id] = prev;
      }
      setAnswers(initial);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'شروع آزمون ناموفق بود.', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const submitExam = () =>
    taking &&
    run(async () => {
      const list = Object.values(answers).filter((a) => a.optionIndex !== undefined || (a.text ?? '').trim());
      await repositories.education.submitExamAttempt(taking.attempt.id, list);
      setTaking(null);
      setAnswers({});
    }, 'پاسخ‌های شما ثبت شد.');

  const gradeAttempt = (attempt: ExamAttempt) => {
    const exam = openExam;
    if (!exam) return;
    const scores = essayGrades[attempt.id] ?? {};
    const essayQuestions = exam.questions.filter((q) => q.kind === 'essay');
    const payload: Record<string, number> = {};
    for (const q of essayQuestions) {
      const raw = scores[q.id];
      payload[q.id] = raw === undefined || raw === '' ? 0 : Number(raw);
    }
    return run(async () => {
      await repositories.education.gradeExamAttempt(attempt.id, payload);
    }, 'نمره تشریحی ثبت شد.');
  };

  const createExam = () =>
    run(async () => {
      await repositories.education.createExam({
        classId: form.classId,
        title: form.title,
        description: form.description,
        scheduledAt: form.scheduledAt ? new Date(form.scheduledAt).toISOString() : undefined,
        durationMinutes: Number(form.durationMinutes) || 60,
        status: 'scheduled',
        questions: questions.map((q) => ({
          kind: q.kind,
          text: q.text,
          points: Number(q.points) || 1,
          ...(q.kind === 'mcq'
            ? { options: q.options, correctOptionIndex: q.correctOptionIndex }
            : {}),
        })),
      });
      setShowCreate(false);
    }, 'آزمون ساخته شد.');

  const myAttemptFor = () => attempts.find((a) => a.studentId === user?.id);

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
          <button
            type="button"
            className="sh-btn sh-btn--primary sh-btn--sm"
            onClick={() => {
              setForm({ classId: managedClasses[0]?.id ?? '', title: '', description: '', scheduledAt: '', durationMinutes: '60' });
              setQuestions([newDraftQuestion('mcq')]);
              setShowCreate(true);
            }}
          >
            <Plus size={15} /> آزمون جدید
          </button>
        )}
      </div>

      {exams.length === 0 ? (
        <EmptyState icon={FileText} title="آزمونی یافت نشد" description="آزمون‌های زمان‌بندی‌شده و برگزارشده اینجا نمایش داده می‌شود." />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {exams.map((exam) => {
            const cls = edu.classes.find((c) => c.id === exam.classId);
            const managed = cls ? edu.canManageClass(cls) : false;
            return (
              <button
                key={exam.id}
                type="button"
                onClick={() => setOpenId(exam.id === openId ? null : exam.id)}
                className="sh-card sh-card--padded"
                style={{ textAlign: 'start', cursor: 'pointer', border: exam.id === openId ? '1px solid var(--sh-brand-500, #6d28d9)' : undefined }}
              >
                <div className="edu-row">
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ fontSize: 'var(--sh-text-sm)' }}>{exam.title}</strong>
                    <div className="edu-meta" style={{ marginTop: 4 }}>
                      {classNameOf(edu.classes, exam.classId)} · {exam.createdByName} · {toPersianDigits(exam.questions.length)} سؤال · {toPersianDigits(exam.durationMinutes)} دقیقه
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span className={`sh-badge ${exam.status === 'open' ? 'sh-badge--success' : exam.status === 'closed' ? 'sh-badge--neutral' : 'sh-badge--info'}`}>
                      {STATUS_FA[exam.status]}
                    </span>
                    {exam.scheduledAt && <span className="edu-meta">{formatDateFa(exam.scheduledAt)}</span>}
                    {managed && <span className="edu-meta">مدیریت</span>}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Exam detail */}
      {openExam && openClass && (
        <div className="sh-card sh-card--padded">
          <div className="edu-row" style={{ alignItems: 'flex-start' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 'var(--sh-text-md)' }}>{openExam.title}</h3>
              <div className="edu-meta" style={{ marginTop: 4 }}>
                {openClass.name} · {STATUS_FA[openExam.status]}
                {openExam.scheduledAt ? ` · زمان: ${formatDateFa(openExam.scheduledAt)}` : ''} · {toPersianDigits(openExam.durationMinutes)} دقیقه
              </div>
            </div>
            {canManageOpen && (
              <div className="edu-row">
                {openExam.status !== 'open' && openExam.status !== 'closed' && (
                  <button type="button" className="sh-btn sh-btn--primary sh-btn--sm" disabled={busy}
                    onClick={() => void run(() => repositories.education.setExamStatus(openExam.id, 'open'), 'آزمون باز شد.')}>
                    باز کردن
                  </button>
                )}
                {openExam.status === 'open' && (
                  <button type="button" className="sh-btn sh-btn--secondary sh-btn--sm" disabled={busy}
                    onClick={() => void run(() => repositories.education.setExamStatus(openExam.id, 'closed'), 'آزمون بسته شد.')}>
                    بستن
                  </button>
                )}
              </div>
            )}
          </div>
          {openExam.description && <p style={{ margin: '10px 0 0', fontSize: 'var(--sh-text-sm)', whiteSpace: 'pre-wrap' }}>{openExam.description}</p>}

          {/* Teacher: question review + attempts */}
          {canManageOpen && (
            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <div className="edu-label" style={{ marginBottom: 6 }}>سؤالات ({toPersianDigits(openExam.questions.length)})</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {openExam.questions.map((q, i) => (
                    <div key={q.id} className="sh-card" style={{ padding: 10, fontSize: 'var(--sh-text-sm)' }}>
                      <div>
                        {toPersianDigits(i + 1)}. {q.text}{' '}
                        <span className="edu-meta">({q.kind === 'mcq' ? 'تستی' : 'تشریحی'} — {toPersianDigits(q.points)} نمره)</span>
                      </div>
                      {q.kind === 'mcq' && q.options && (
                        <div className="edu-meta" style={{ marginTop: 4 }}>
                          گزینه صحیح: {toPersianDigits((q.correctOptionIndex ?? 0) + 1)} — {q.options[q.correctOptionIndex ?? 0]}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <div className="edu-label" style={{ marginBottom: 6 }}>پاسخ‌های دانش‌آموزان</div>
                {attemptsLoading ? (
                  <LoadingState label="در حال بارگذاری..." />
                ) : attempts.length === 0 ? (
                  <span className="edu-meta">هنوز پاسخی ثبت نشده است.</span>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {attempts.map((att) => (
                      <div key={att.id} className="sh-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div className="edu-row">
                          <strong style={{ fontSize: 'var(--sh-text-sm)' }}>{att.studentName}</strong>
                          <span className={`sh-badge ${att.status === 'graded' ? 'sh-badge--success' : 'sh-badge--warning'}`}>
                            {att.status === 'graded' ? `نمره: ${toPersianDigits(att.totalScore ?? 0)}/${toPersianDigits(att.maxScore)}` : att.status === 'submitted' ? 'در انتظار تصحیح' : 'در حال پاسخ'}
                          </span>
                        </div>
                        {att.mcqScore !== undefined && <span className="edu-meta">نمره تستی خودکار: {toPersianDigits(att.mcqScore)}</span>}
                        {att.status === 'submitted' && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            {openExam.questions.filter((q) => q.kind === 'essay').map((q) => {
                              const ans = att.answers.find((a) => a.questionId === q.id);
                              const drafts = essayGrades[att.id] ?? {};
                              return (
                                <div key={q.id}>
                                  <div className="edu-meta" style={{ marginBottom: 4 }}>
                                    {q.text} <span>({toPersianDigits(q.points)} نمره)</span>
                                  </div>
                                  {ans?.text && <p style={{ margin: '0 0 6px', fontSize: 'var(--sh-text-sm)', whiteSpace: 'pre-wrap' }}>{ans.text}</p>}
                                  {!ans?.text && <span className="edu-meta" style={{ display: 'block', marginBottom: 6 }}>پاسخی ثبت نشده.</span>}
                                  <input
                                    className="sh-input"
                                    style={{ maxWidth: 120 }}
                                    type="number"
                                    min={0}
                                    max={q.points}
                                    placeholder={`نمره (۰ تا ${toPersianDigits(q.points)})`}
                                    value={drafts[q.id] ?? ''}
                                    onChange={(e) => setEssayGrades({ ...essayGrades, [att.id]: { ...drafts, [q.id]: e.target.value } })}
                                  />
                                </div>
                              );
                            })}
                            <div>
                              <button type="button" className="sh-btn sh-btn--primary sh-btn--sm" disabled={busy} onClick={() => void gradeAttempt(att)}>
                                ثبت نمره تشریحی
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Student: start exam + own result */}
          {isStudentOfOpen && !canManageOpen && (
            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {openExam.status === 'open' || openExam.status === 'scheduled' ? (
                <button type="button" className="sh-btn sh-btn--primary sh-btn--sm" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={() => void startExam(openExam)}>
                  {myAttemptFor()?.status === 'in_progress' ? 'ادامه آزمون' : 'شروع آزمون'}
                </button>
              ) : (
                <span className="edu-meta">این آزمون در حال حاضر در دسترس نیست.</span>
              )}
              {myAttemptFor() && myAttemptFor()!.status !== 'in_progress' && (
                <div className="sh-card" style={{ padding: 12, background: 'var(--sh-bg-subtle)' }}>
                  <strong>نتیجه شما:</strong>{' '}
                  {myAttemptFor()!.status === 'graded'
                    ? `${toPersianDigits(myAttemptFor()!.totalScore ?? 0)} از ${toPersianDigits(myAttemptFor()!.maxScore)}`
                    : 'در انتظار تصحیح تشریحی'}
                  {myAttemptFor()!.mcqScore !== undefined && (
                    <span className="edu-meta"> — بخش تستی: {toPersianDigits(myAttemptFor()!.mcqScore ?? 0)}</span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Exam runner modal */}
      <ModalDialog
        isOpen={Boolean(taking)}
        onClose={() => { /* keep answers safe: closing mid-exam keeps the in-progress attempt */ setTaking(null); }}
        title={taking ? `آزمون: ${taking.exam.title}` : ''}
        wide
        footer={
          <>
            <button type="button" className="sh-btn sh-btn--ghost sh-btn--sm" onClick={() => setTaking(null)}>بستن (پاسخ‌ها ذخیره می‌شود)</button>
            <button type="button" className="sh-btn sh-btn--primary sh-btn--sm" disabled={busy} onClick={() => void submitExam()}>
              ثبت نهایی پاسخ‌ها
            </button>
          </>
        }
      >
        {taking && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <p className="edu-meta" style={{ margin: 0 }}>
              {toPersianDigits(taking.exam.questions.length)} سؤال · حداکثر {toPersianDigits(taking.attempt.maxScore)} نمره
            </p>
            {taking.exam.questions.map((q: ExamQuestion | Omit<ExamQuestion, 'correctOptionIndex'>, i: number) => {
              const ans = answers[q.id];
              return (
                <div key={q.id} className="sh-card" style={{ padding: 12 }}>
                  <div style={{ fontSize: 'var(--sh-text-sm)', fontWeight: 600, marginBottom: 8 }}>
                    {toPersianDigits(i + 1)}. {q.text}{' '}
                    <span className="edu-meta">({q.kind === 'mcq' ? 'تستی' : 'تشریحی'} — {toPersianDigits(q.points)} نمره)</span>
                  </div>
                  {q.kind === 'mcq' && q.options ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {q.options.map((opt, oi) => (
                        <label key={oi} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--sh-text-sm)', cursor: 'pointer' }}>
                          <input
                            type="radio"
                            name={`q-${q.id}`}
                            checked={ans?.optionIndex === oi}
                            onChange={() => setAnswers({ ...answers, [q.id]: { questionId: q.id, optionIndex: oi } })}
                          />
                          {opt}
                        </label>
                      ))}
                    </div>
                  ) : (
                    <textarea
                      className="sh-input"
                      rows={4}
                      value={ans?.text ?? ''}
                      onChange={(e) => setAnswers({ ...answers, [q.id]: { questionId: q.id, text: e.target.value } })}
                      placeholder="پاسخ تشریحی..."
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </ModalDialog>

      {/* Create exam modal */}
      <ModalDialog
        isOpen={showCreate}
        onClose={() => setShowCreate(false)}
        title="آزمون جدید"
        wide
        footer={
          <>
            <button type="button" className="sh-btn sh-btn--ghost sh-btn--sm" onClick={() => setShowCreate(false)}>انصراف</button>
            <button
              type="button"
              className="sh-btn sh-btn--primary sh-btn--sm"
              disabled={busy || !form.classId || !form.title.trim() || questions.some((q) => !q.text.trim() || (q.kind === 'mcq' && q.options.some((o) => !o.trim())))}
              onClick={() => void createExam()}
            >
              ساخت آزمون
            </button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label className="edu-label">کلاس
              <select className="sh-select" style={inputStyle} value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })}>
                {managedClasses.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
            <label className="edu-label">مدت (دقیقه)
              <input className="sh-input" style={inputStyle} type="number" min={1} value={form.durationMinutes} onChange={(e) => setForm({ ...form, durationMinutes: e.target.value })} />
            </label>
          </div>
          <label className="edu-label">عنوان آزمون
            <input className="sh-input" style={inputStyle} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </label>
          <label className="edu-label">توضیحات
            <textarea className="sh-input" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </label>
          <label className="edu-label">زمان برگزاری (اختیاری)
            <input className="sh-input" style={inputStyle} type="datetime-local" value={form.scheduledAt} onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })} />
          </label>

          <div className="edu-label">سؤالات</div>
          {questions.map((q, qi) => (
            <div key={q.key} className="sh-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div className="edu-row">
                <span className="edu-label">سؤال {toPersianDigits(qi + 1)}</span>
                <div className="edu-row">
                  <select
                    className="sh-select"
                    style={{ width: 'auto' }}
                    value={q.kind}
                    onChange={(e) => {
                      const kind = e.target.value as 'mcq' | 'essay';
                      setQuestions(questions.map((x, i) => i === qi ? { ...x, kind, options: kind === 'mcq' ? (x.options.length === 4 ? x.options : ['', '', '', '']) : [] } : x));
                    }}
                  >
                    <option value="mcq">چهارگزینه‌ای</option>
                    <option value="essay">تشریحی</option>
                  </select>
                  <input
                    className="sh-input"
                    style={{ maxWidth: 90 }}
                    type="number"
                    min={1}
                    title="نمره"
                    value={q.points}
                    onChange={(e) => setQuestions(questions.map((x, i) => i === qi ? { ...x, points: e.target.value } : x))}
                  />
                  <button
                    type="button"
                    className="sh-icon-btn"
                    aria-label="حذف سؤال"
                    disabled={questions.length <= 1}
                    onClick={() => setQuestions(questions.filter((_, i) => i !== qi))}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
              <input
                className="sh-input"
                placeholder="متن سؤال"
                value={q.text}
                onChange={(e) => setQuestions(questions.map((x, i) => i === qi ? { ...x, text: e.target.value } : x))}
              />
              {q.kind === 'mcq' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {q.options.map((opt, oi) => (
                    <div key={oi} className="edu-row" style={{ gap: 8 }}>
                      <input
                        type="radio"
                        name={`correct-${q.key}`}
                        checked={q.correctOptionIndex === oi}
                        onChange={() => setQuestions(questions.map((x, i) => i === qi ? { ...x, correctOptionIndex: oi } : x))}
                        title="گزینه صحیح"
                      />
                      <input
                        className="sh-input"
                        placeholder={`گزینه ${toPersianDigits(oi + 1)}`}
                        value={opt}
                        onChange={(e) => setQuestions(questions.map((x, i) => i === qi ? { ...x, options: x.options.map((o, j) => (j === oi ? e.target.value : o)) } : x))}
                      />
                    </div>
                  ))}
                  <span className="edu-meta">روی دایره علامت بزنید تا گزینه صحیح مشخص شود.</span>
                </div>
              )}
            </div>
          ))}
          <div>
            <button type="button" className="sh-btn sh-btn--secondary sh-btn--sm" onClick={() => setQuestions([...questions, newDraftQuestion('mcq')])}>
              <Plus size={14} /> افزودن سؤال
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
};
