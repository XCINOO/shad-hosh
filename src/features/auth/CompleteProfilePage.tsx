import { schoolLabel } from '@/utils/schoolLabel';
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, LogOut } from 'lucide-react';
import { useAuth } from '@/app/providers/AuthProvider';
import { useToast } from '@/app/providers/ToastProvider';
import { Avatar } from '@/components/common/Avatar';
import { RoleBadge } from '@/components/common/RoleBadge';
import { TextField } from '@/components/common/TextField';
import { ROUTES } from '@/config/app.config';
import { GRADE_OPTIONS } from '@/config/school.config';
import { useMediaPicker } from '@/hooks/useMediaPicker';
import { isValidDisplayName } from '@/utils/validators';
import { AuthFrame } from './AuthFrame';

/** Initial profile step shown once after registration. */
export const CompleteProfilePage: React.FC = () => {
  const { user, updateProfile, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState(user && user.displayName !== user.username ? user.displayName : '');
  const [gradeLevel, setGradeLevel] = useState(user?.gradeLevel ?? '');
  const [className, setClassName] = useState(user?.className ?? '');
  const [subject, setSubject] = useState(user?.subject ?? '');
  const [bio, setBio] = useState(user?.bio ?? '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl);
  const [error, setError] = useState('');
  const [nameError, setNameError] = useState('');
  const [busy, setBusy] = useState(false);

  const picker = useMediaPicker({
    onSelect: (list) => setAvatarUrl(list[0]?.previewUrl),
    onError: (m) => showToast(m, 'danger'),
  });

  if (!user) return null;
  const isStudent = user.role === 'student';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!isValidDisplayName(displayName)) return setNameError('نام نمایشی باید بین ۲ تا ۴۰ کاراکتر باشد.');
    setNameError('');
    setBusy(true);
    try {
      await updateProfile({
        displayName: displayName.trim(),
        gradeLevel: isStudent ? gradeLevel || undefined : undefined,
        className: isStudent ? className.trim() || undefined : undefined,
        subject: !isStudent ? subject.trim() || undefined : undefined,
        bio: bio.trim(),
        avatarUrl,
        profileCompleted: true,
      });
      showToast('پروفایل شما تکمیل شد. خوش آمدید!', 'success');
      navigate(ROUTES.CHATS, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ذخیره پروفایل ناموفق بود.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame>
      <div className="sh-card sh-card--padded">
        <h1 style={{ margin: '0 0 6px', fontSize: 'var(--sh-text-xl)' }}>تکمیل پروفایل</h1>
        <p style={{ margin: '0 0 16px', fontSize: 'var(--sh-text-sm)', color: 'var(--sh-text-muted)' }}>
          چند اطلاعات ساده تا دیگران شما را بشناسند. بعداً می‌توانید از تنظیمات تغییر دهید.
        </p>

        <form onSubmit={submit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{ position: 'relative' }}>
              <Avatar name={displayName || user.username} color={user.avatarColor} imageUrl={avatarUrl} size={72} />
              <button
                type="button"
                className="sh-btn sh-btn--primary"
                onClick={picker.openImagePicker}
                aria-label="انتخاب تصویر پروفایل"
                style={{ position: 'absolute', bottom: -2, insetInlineEnd: -2, width: 28, height: 28, minHeight: 28, padding: 0, borderRadius: '50%' }}
              >
                <Camera size={13} />
              </button>
              <input ref={picker.imageInputRef} type="file" accept="image/*" hidden onChange={picker.onImageInputChange} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span className="ltr-inline" style={{ fontWeight: 600 }}>@{user.username}</span>
              <RoleBadge role={user.role} status={user.roleStatus} compact />
              <span style={{ fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-muted)' }}>{schoolLabel(user, user.schoolName)}</span>
            </div>
          </div>

          <TextField
            label="نام نمایشی"
            value={displayName}
            onValueChange={setDisplayName}
            error={nameError}
            hint="نامی که در گفتگوها و مخاطبین دیده می‌شود (مثلاً نام و نام خانوادگی)."
            maxLength={40}
            autoComplete="name"
            autoFocus
            required
          />

          {isStudent ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
              <div className="sh-field">
                <label className="sh-field__label" htmlFor="cp-grade">پایه تحصیلی</label>
                <select id="cp-grade" className="sh-select" value={gradeLevel} onChange={(e) => setGradeLevel(e.target.value)}>
                  <option value="">انتخاب کنید...</option>
                  {GRADE_OPTIONS.map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </div>
              <TextField label="کلاس" value={className} onValueChange={setClassName} maxLength={20} placeholder="مثلاً ۱۱ تجربی ۱" />
            </div>
          ) : (
            <TextField
              label="درس تدریس / حوزه مسئولیت"
              value={subject}
              onValueChange={setSubject}
              maxLength={60}
              placeholder="مثلاً ریاضی یا امور تربیتی"
            />
          )}

          <div className="sh-field">
            <label className="sh-field__label" htmlFor="cp-bio">درباره من (اختیاری)</label>
            <textarea id="cp-bio" className="sh-textarea" maxLength={300} value={bio} onChange={(e) => setBio(e.target.value)} />
          </div>

          {error && <div role="alert" className="sh-field__error">{error}</div>}
          <button type="submit" className="sh-btn sh-btn--primary sh-btn--lg sh-btn--block" disabled={busy}>
            {busy ? 'در حال ذخیره...' : 'ذخیره و ورود به برنامه'}
          </button>
          <button
            type="button"
            className="sh-btn sh-btn--ghost sh-btn--block"
            onClick={() => { logout(); navigate(ROUTES.LOGIN); }}
          >
            <LogOut size={15} />
            خروج از حساب
          </button>
        </form>
      </div>
    </AuthFrame>
  );
};
