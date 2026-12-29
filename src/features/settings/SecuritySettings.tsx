import React, { useEffect, useState } from 'react';
import { KeyRound, Mail, Phone, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/app/providers/AuthProvider';
import { useToast } from '@/app/providers/ToastProvider';
import { TextField } from '@/components/common/TextField';
import { repositories } from '@/data/repositories';
import type { AccountContactInfo } from '@/types/user.types';
import { isValidPassword } from '@/utils/validators';

export const SecuritySettings: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [contact, setContact] = useState<AccountContactInfo | null>(null);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ current?: string; next?: string; confirm?: string }>({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void repositories.auth.getMyContactInfo().then(setContact);
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const found: typeof errors = {};
    if (!current) found.current = 'رمز فعلی را وارد کنید.';
    if (!isValidPassword(next)) found.next = 'رمز جدید باید حداقل ۸ کاراکتر و شامل حرف و عدد باشد.';
    if (confirm !== next) found.confirm = 'تکرار رمز با رمز جدید یکسان نیست.';
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      await repositories.auth.changePassword(current, next);
      setCurrent('');
      setNext('');
      setConfirm('');
      showToast('رمز عبور تغییر کرد.', 'success');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'تغییر رمز ناموفق بود.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: 'clamp(16px, 3vw, 28px)' }}>
      <div style={{ maxWidth: 760, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <section className="sh-card sh-card--padded">
          <h2 style={{ margin: '0 0 12px', fontSize: 'var(--sh-text-md)', display: 'flex', gap: 8, alignItems: 'center' }}>
            <ShieldCheck size={18} color="var(--sh-brand-600)" />
            اطلاعات تماس حساب
          </h2>
          {contact ? (
            <dl style={{ margin: 0, display: 'grid', gap: 8, fontSize: 'var(--sh-text-sm)' }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <Mail size={15} aria-hidden="true" />
                <dt>ایمیل:</dt>
                <dd className="ltr-inline" style={{ margin: 0 }}>{contact.emailMasked}</dd>
                {contact.emailVerified && <span className="sh-badge sh-badge--success">تاییدشده</span>}
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <Phone size={15} aria-hidden="true" />
                <dt>موبایل:</dt>
                <dd className="ltr-inline" style={{ margin: 0 }}>{contact.phoneMasked}</dd>
                <span className="sh-badge sh-badge--neutral">بدون تایید پیامکی</span>
              </div>
            </dl>
          ) : (
            <p style={{ margin: 0, fontSize: 'var(--sh-text-sm)', color: 'var(--sh-text-muted)' }}>
              برای این حساب ایمیل یا موبایلی ثبت نشده است.
            </p>
          )}
        </section>

        <section className="sh-card sh-card--padded">
          <h2 style={{ margin: '0 0 12px', fontSize: 'var(--sh-text-md)', display: 'flex', gap: 8, alignItems: 'center' }}>
            <KeyRound size={18} color="var(--sh-brand-600)" />
            تغییر رمز عبور
          </h2>
          {user?.username === 'admin' ? (
            <p style={{ margin: 0, fontSize: 'var(--sh-text-sm)', color: 'var(--sh-text-secondary)' }}>
              رمز حساب مدیر سیستم از طریق اسکریپت <span className="ltr-inline">scripts/make-admin-verifier.mjs</span> مدیریت می‌شود و از این بخش قابل تغییر نیست.
            </p>
          ) : (
            <form onSubmit={submit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 420 }}>
              <TextField label="رمز فعلی" type="password" value={current} onValueChange={setCurrent} error={errors.current} autoComplete="current-password" required />
              <TextField label="رمز جدید" type="password" value={next} onValueChange={setNext} error={errors.next} hint="حداقل ۸ کاراکتر، شامل حرف و عدد" autoComplete="new-password" required />
              <TextField label="تکرار رمز جدید" type="password" value={confirm} onValueChange={setConfirm} error={errors.confirm} autoComplete="new-password" required />
              {formError && <div role="alert" className="sh-field__error">{formError}</div>}
              <div>
                <button type="submit" className="sh-btn sh-btn--primary" disabled={busy}>
                  {busy ? 'در حال ذخیره...' : 'تغییر رمز عبور'}
                </button>
              </div>
            </form>
          )}
        </section>
      </div>
    </div>
  );
};
