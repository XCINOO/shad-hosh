import { schoolLabel } from '@/utils/schoolLabel';
import React, { useState } from 'react';
import { Camera, Check, Lock, School, UserCheck } from 'lucide-react';
import { useAuth } from '@/app/providers/AuthProvider';
import { useToast } from '@/app/providers/ToastProvider';
import { Avatar } from '@/components/common/Avatar';
import { RoleBadge } from '@/components/common/RoleBadge';
import { GRADE_OPTIONS } from '@/config/school.config';
import { useMediaPicker } from '@/hooks/useMediaPicker';
import { isValidDisplayName } from '@/utils/validators';
import { formatDateFa } from '@/utils/format';

export const ProfilePage: React.FC = () => {
  const { user, updateProfile } = useAuth();
  const { showToast } = useToast();

  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [bio, setBio] = useState(user?.bio ?? '');
  const [gradeLevel, setGradeLevel] = useState(user?.gradeLevel ?? '');
  const [className, setClassName] = useState(user?.className ?? '');
  const [subject, setSubject] = useState(user?.subject ?? '');
  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState('');

  const picker = useMediaPicker({
    onSelect: async (attachments) => {
      const first = attachments[0];
      if (first?.previewUrl) {
        try {
          await updateProfile({ avatarUrl: first.previewUrl });
          showToast('تصویر پروفایل به‌روزرسانی شد.', 'success');
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'ذخیره تصویر ناموفق بود.', 'danger');
        }
      }
    },
    onError: (msg) => showToast(msg, 'danger'),
  });

  if (!user) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidDisplayName(displayName)) {
      setNameError('نام نمایشی باید بین ۲ تا ۴۰ کاراکتر باشد.');
      return;
    }
    setNameError('');
    setSaving(true);
    try {
      await updateProfile({
        displayName: displayName.trim(),
        bio: bio.trim(),
        gradeLevel: user.role === 'student' ? gradeLevel : undefined,
        className: user.role === 'student' ? className : undefined,
        subject: user.role !== 'student' ? subject : undefined,
      });
      showToast('تغییرات پروفایل ذخیره شد.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'ذخیره تغییرات ناموفق بود.', 'danger');
    } finally {
      setSaving(false);
    }
  };

  const savePrivacy = async (privacy: typeof user.privacy, okMessage: string) => {
    try {
      await updateProfile({ privacy });
      showToast(okMessage, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'ذخیره تنظیمات ناموفق بود.', 'danger');
    }
  };

  const togglePrivacy = (key: 'showOnlineStatus' | 'showLastSeen' | 'showClassInfo') =>
    savePrivacy({ ...user.privacy, [key]: !user.privacy[key] }, 'تنظیمات حریم خصوصی به‌روزرسانی شد.');

  const changeDmPrivacy = (value: 'everyone_in_school' | 'contacts_and_staff' | 'staff_only') =>
    savePrivacy({ ...user.privacy, allowDirectMessagesFrom: value }, 'دسترسی پیام مستقیم به‌روزرسانی شد.');

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: 'clamp(16px, 3vw, 28px)' }}>
      <div style={{ maxWidth: 820, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
        {/* Header Card */}
        <section className="sh-card sh-card--padded" style={{ display: 'flex', flexWrap: 'wrap', gap: 18, alignItems: 'center' }}>
          <div style={{ position: 'relative' }}>
            <Avatar
              name={user.displayName}
              color={user.avatarColor}
              imageUrl={user.avatarUrl}
              size={84}
              isOnline={user.isOnline}
            />
            <button
              type="button"
              onClick={picker.openImagePicker}
              className="sh-btn sh-btn--primary"
              style={{
                position: 'absolute',
                bottom: -2,
                insetInlineEnd: -2,
                width: 30,
                height: 30,
                minHeight: 30,
                padding: 0,
                borderRadius: '50%',
              }}
              aria-label="تغییر تصویر پروفایل"
            >
              <Camera size={14} />
            </button>
            <input
              ref={picker.imageInputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={picker.onImageInputChange}
            />
          </div>

          <div style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <h1 style={{ margin: 0, fontSize: 'var(--sh-text-xl)' }}>{user.displayName}</h1>
              <RoleBadge role={user.role} status={user.roleStatus} />
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-muted)' }}>
              <span className="ltr-inline">@{user.username}</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <School size={13} />
                {schoolLabel(user, user.schoolName)}
              </span>
              <span>تاریخ عضویت: {formatDateFa(user.joinDate)}</span>
            </div>
            <div style={{ fontSize: '11px', color: 'var(--sh-text-muted)', fontFamily: 'var(--sh-font-mono)' }}>
              UUID: <span className="ltr-inline">{user.id}</span>
            </div>
          </div>
        </section>

        {/* Edit Profile */}
        <section className="sh-card sh-card--padded">
          <h2 style={{ margin: '0 0 14px', fontSize: 'var(--sh-text-md)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <UserCheck size={18} color="var(--sh-brand-600)" />
            اطلاعات فردی و آموزشی
          </h2>

          <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
              <div className="sh-field">
                <label className="sh-field__label" htmlFor="prof-display">
                  نام نمایشی
                </label>
                <input
                  id="prof-display"
                  className={`sh-input ${nameError ? 'sh-input--error' : ''}`}
                  value={displayName}
                  maxLength={40}
                  aria-invalid={nameError ? true : undefined}
                  aria-describedby={nameError ? 'prof-display-err' : undefined}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
                {nameError && (
                  <div id="prof-display-err" className="sh-field__error" role="alert">
                    {nameError}
                  </div>
                )}
              </div>

              <div className="sh-field">
                <label className="sh-field__label" htmlFor="prof-username">
                  نام کاربری (مجزا از نام نمایشی)
                </label>
                <input
                  id="prof-username"
                  className="sh-input"
                  style={{ direction: 'ltr', textAlign: 'left', opacity: 0.75 }}
                  value={`@${user.username}`}
                  readOnly
                />
              </div>
            </div>

            {user.role === 'student' ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                <div className="sh-field">
                  <label className="sh-field__label" htmlFor="prof-grade">
                    پایه تحصیلی
                  </label>
                  <input
                    id="prof-grade"
                    className="sh-input"
                    list="prof-grade-options"
                    value={gradeLevel}
                    maxLength={30}
                    onChange={(e) => setGradeLevel(e.target.value)}
                  />
                  <datalist id="prof-grade-options">
                    {GRADE_OPTIONS.map((g) => (
                      <option key={g} value={g} />
                    ))}
                  </datalist>
                </div>
                <div className="sh-field">
                  <label className="sh-field__label" htmlFor="prof-class">
                    کلاس
                  </label>
                  <input
                    id="prof-class"
                    className="sh-input"
                    value={className}
                    onChange={(e) => setClassName(e.target.value)}
                  />
                </div>
              </div>
            ) : (
              <div className="sh-field">
                <label className="sh-field__label" htmlFor="prof-subject">
                  درس تدریس / حوزه تخصصی
                </label>
                <input
                  id="prof-subject"
                  className="sh-input"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                />
              </div>
            )}

            <div className="sh-field">
              <label className="sh-field__label" htmlFor="prof-bio">
                درباره من (Bio)
              </label>
              <textarea
                id="prof-bio"
                className="sh-textarea"
                value={bio}
                maxLength={300}
                onChange={(e) => setBio(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="sh-btn sh-btn--primary" disabled={saving}>
                <Check size={16} />
                {saving ? 'در حال ذخیره...' : 'ذخیره تغییرات'}
              </button>
            </div>
          </form>
        </section>

        {/* Privacy Settings */}
        <section className="sh-card sh-card--padded">
          <h2 style={{ margin: '0 0 14px', fontSize: 'var(--sh-text-md)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Lock size={18} color="var(--sh-brand-600)" />
            تنظیمات حریم خصوصی
          </h2>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {(
              [
                ['showOnlineStatus', 'نمایش وضعیت آنلاین به اعضای مدرسه'],
                ['showLastSeen', 'نمایش زمان آخرین بازدید'],
                ['showClassInfo', 'نمایش پایه و کلاس / درس تخصصی در پروفایل'],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 12px',
                  borderRadius: 'var(--sh-radius-sm)',
                  backgroundColor: 'var(--sh-bg-subtle)',
                  cursor: 'pointer',
                  fontSize: 'var(--sh-text-sm)',
                }}
              >
                <span>{label}</span>
                <input
                  type="checkbox"
                  checked={user.privacy[key]}
                  onChange={() => togglePrivacy(key)}
                />
              </label>
            ))}

            <div className="sh-field" style={{ marginTop: 4 }}>
              <label className="sh-field__label" htmlFor="prof-dm-privacy">
                چه کسانی می‌توانند به شما پیام مستقیم ارسال کنند؟
              </label>
              <select
                id="prof-dm-privacy"
                className="sh-select"
                value={user.privacy.allowDirectMessagesFrom}
                onChange={(e) =>
                  changeDmPrivacy(
                    e.target.value as 'everyone_in_school' | 'contacts_and_staff' | 'staff_only',
                  )
                }
              >
                <option value="everyone_in_school">همه اعضای تاییدشده مدرسه</option>
                <option value="contacts_and_staff">مخاطبین و کادر آموزشی</option>
                <option value="staff_only">فقط دبیران و مدیریت مدرسه</option>
              </select>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
