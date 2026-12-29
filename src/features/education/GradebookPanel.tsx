import React, { useEffect, useMemo, useState } from 'react';
import { GraduationCap } from 'lucide-react';
import { useAuth } from '@/app/providers/AuthProvider';
import { useEducation } from '@/app/providers/EducationProvider';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadingState } from '@/components/common/LoadingState';
import { repositories } from '@/data/repositories';
import type { GradeEntry } from '@/types/education.types';
import { formatDateFa, toPersianDigits } from '@/utils/format';

function averageOf(rows: GradeEntry[]): number | null {
  const scored = rows.filter((g) => g.maxScore > 0);
  if (scored.length === 0) return null;
  return scored.reduce((sum, g) => sum + (g.score / g.maxScore) * 100, 0) / scored.length;
}

export const GradebookPanel: React.FC = () => {
  const { user } = useAuth();
  const edu = useEducation();

  const isStudent = user?.role === 'student';
  const [classId, setClassId] = useState('');
  const [rows, setRows] = useState<GradeEntry[]>([]);
  const [loading, setLoading] = useState(false);

  // Teachers default to their first managed class; oversight to the first class.
  useEffect(() => {
    if (!classId && edu.classes.length > 0) {
      const first = edu.classes.find((c) => edu.canManageClass(c)) ?? edu.classes[0];
      if (first) setClassId(first.id);
    }
  }, [edu.classes, classId, edu.canManageClass]);

  useEffect(() => {
    if (isStudent || !classId) {
      setRows([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    repositories.education
      .listGradebook(classId)
      .then((list) => !cancelled && setRows(list))
      .catch(() => !cancelled && setRows([]))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [classId, isStudent]);

  const myRows = useMemo(
    () => (isStudent ? edu.myGrades : rows),
    [isStudent, edu.myGrades, rows],
  );

  const grouped = useMemo(() => {
    const map = new Map<string, { name: string; rows: GradeEntry[] }>();
    for (const g of rows) {
      const entry = map.get(g.studentId) ?? { name: g.studentName, rows: [] };
      entry.rows.push(g);
      map.set(g.studentId, entry);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [rows]);

  const className = (id: string) => edu.classes.find((c) => c.id === id)?.name ?? '';

  if (isStudent) {
    const avg = averageOf(myRows);
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="edu-row">
          <p className="edu-meta" style={{ margin: 0 }}>{toPersianDigits(myRows.length)} نمره ثبت‌شده</p>
          {avg !== null && (
            <span className="sh-badge sh-badge--info">میانگین: {toPersianDigits(avg.toFixed(1))}٪</span>
          )}
        </div>
        {myRows.length === 0 ? (
          <EmptyState icon={GraduationCap} title="نمره‌ای ثبت نشده" description="پس از تصحیح تکالیف و آزمون‌ها، نمرات شما اینجا نمایش داده می‌شود." />
        ) : (
          <div className="sh-card sh-card--padded" style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--sh-text-sm)' }}>
              <thead>
                <tr style={{ textAlign: 'start', color: 'var(--sh-text-muted)' }}>
                  <th style={{ padding: '6px 8px' }}>عنوان</th>
                  <th style={{ padding: '6px 8px' }}>کلاس</th>
                  <th style={{ padding: '6px 8px' }}>نوع</th>
                  <th style={{ padding: '6px 8px' }}>نمره</th>
                  <th style={{ padding: '6px 8px' }}>تاریخ</th>
                </tr>
              </thead>
              <tbody>
                {myRows.map((g) => (
                  <tr key={g.id} style={{ borderTop: '1px solid var(--sh-border-subtle)' }}>
                    <td style={{ padding: '8px' }}>{g.title}</td>
                    <td style={{ padding: '8px' }}>{className(g.classId)}</td>
                    <td style={{ padding: '8px' }}>{g.sourceType === 'exam' ? 'آزمون' : 'تکلیف'}</td>
                    <td style={{ padding: '8px' }}>{toPersianDigits(g.score)} / {toPersianDigits(g.maxScore)}</td>
                    <td style={{ padding: '8px' }}>{formatDateFa(g.gradedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  const avgAll = averageOf(rows);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="edu-row">
        <select className="sh-select" style={{ maxWidth: 280 }} value={classId} onChange={(e) => setClassId(e.target.value)}>
          {edu.classes.length === 0 && <option value="">کلاسی موجود نیست</option>}
          {edu.classes.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        {avgAll !== null && <span className="sh-badge sh-badge--info">میانگین کلاس: {toPersianDigits(avgAll.toFixed(1))}٪</span>}
      </div>

      {!classId ? (
        <EmptyState icon={GraduationCap} title="کلاسی انتخاب کنید" description="برای مشاهده دفتر نمرات یک کلاس، آن را از فهرست بالا انتخاب کنید." />
      ) : loading ? (
        <LoadingState label="در حال بارگذاری دفتر نمرات..." />
      ) : grouped.length === 0 ? (
        <EmptyState icon={GraduationCap} title="نمره‌ای ثبت نشده" description="پس از تصحیح تکالیف و آزمون‌ها، نمرات دانش‌آموزان اینجا نمایش داده می‌شود." />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {grouped.map((student) => {
            const avg = averageOf(student.rows);
            return (
              <div key={student.name} className="sh-card sh-card--padded">
                <div className="edu-row" style={{ marginBottom: 8 }}>
                  <strong style={{ fontSize: 'var(--sh-text-sm)' }}>{student.name}</strong>
                  {avg !== null && <span className="sh-badge sh-badge--brand">میانگین: {toPersianDigits(avg.toFixed(1))}٪</span>}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {student.rows.map((g) => (
                    <div key={g.id} className="edu-row" style={{ fontSize: 'var(--sh-text-xs)' }}>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        {g.title} <span className="edu-meta">({g.sourceType === 'exam' ? 'آزمون' : 'تکلیف'})</span>
                      </span>
                      <span className="edu-meta">{toPersianDigits(g.score)} / {toPersianDigits(g.maxScore)}</span>
                      <span className="edu-meta">{formatDateFa(g.gradedAt)}</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
