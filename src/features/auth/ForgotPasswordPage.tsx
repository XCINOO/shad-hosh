import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, KeyRound, Mail } from 'lucide-react';
import { useToast } from '@/app/providers/ToastProvider';
import { MockNotice } from '@/components/common/MockNotice';
import { TextField } from '@/components/common/TextField';
import { APP_CONFIG, IS_MOCK_BACKEND, ROUTES } from '@/config/app.config';
import { repositories } from '@/data/repositories';
import { useCountdown } from '@/hooks/useCountdown';
import { toPersianDigits } from '@/utils/format';
import { isValidEmail, isValidOtpCode, isValidPassword, normalizeDigits } from '@/utils/validators';
import { AuthFrame } from './AuthFrame';

type Phase = 'email' | 'reset' | 'done';

export const ForgotPasswordPage: React.FC = () => {
  const { showToast } = useToast();
  const [phase, setPhase] = useState<Phase>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [demoCode, setDemoCode] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; code?: string; password?: string; confirm?: string }>({});
  const [busy, setBusy] = useState(false);
  const [cooldown, startCooldown] = useCountdown();

  const requestCode = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError('');
    if (!isValidEmail(email)) return setFieldErrors({ email: 'ایمیل معتبر وارد کنید.' });
    setFieldErrors({});
    setBusy(true);
    try {
      const res = await repositories.auth.requestPasswordRecovery(email);
      setMessage(res.messageFa);
      setDemoCode(res.demoCodeHint ?? '');
      startCooldown(APP_CONFIG.otpResendSeconds);
      setPhase('reset');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'درخواست ناموفق بود.');
    } finally {
      setBusy(false);
    }
  };

  const reset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const found: typeof fieldErrors = {};
    if (!isValidOtpCode(code)) found.code = 'کد تایید ۶ رقمی را وارد کنید.';
    if (!isValidPassword(password)) found.password = 'رمز عبور باید حداقل ۸ کاراکتر و شامل حرف و عدد باشد.';
    if (confirm !== password) found.confirm = 'تکرار رمز عبور با رمز عبور یکسان نیست.';
    setFieldErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      await repositories.auth.resetPassword(email, normalizeDigits(code), password);
      setPassword('');
      setConfirm('');
      setPhase('done');
      showToast('رمز عبور با موفقیت تغییر کرد.', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تغییر رمز ناموفق بود.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame>
      <div className="sh-card sh-card--padded">
        <h1 style={{ margin: '0 0 6px', fontSize: 'var(--sh-text-xl)' }}>بازیابی رمز عبور</h1>

        {phase === 'email' && (
          <form onSubmit={requestCode} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <p style={{ margin: 0, fontSize: 'var(--sh-text-sm)', color: 'var(--sh-text-muted)' }}>
              ایمیلی که با آن ثبت‌نام کرده‌اید را وارد کنید تا کد بازیابی ارسال شود.
            </p>
            <TextField
              label="ایمیل"
              type="email"
              value={email}
              onValueChange={setEmail}
              error={fieldErrors.email}
              icon={<Mail size={16} />}
              ltr
              autoComplete="email"
              autoFocus
              required
            />
            {error && <div role="alert" className="sh-field__error">{error}</div>}
            <button type="submit" className="sh-btn sh-btn--primary sh-btn--lg sh-btn--block" disabled={busy}>
              {busy ? 'در حال ارسال...' : 'ارسال کد بازیابی'}
            </button>
          </form>
        )}

        {phase === 'reset' && (
          <form onSubmit={reset} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <p role="status" style={{ margin: 0, fontSize: 'var(--sh-text-sm)', color: 'var(--sh-text-secondary)' }}>
              {message}
            </p>
            {IS_MOCK_BACKEND && (
              <MockNotice title="حالت آزمایشی: ایمیل واقعی ارسال نمی‌شود">
                کد این نشست: <strong className="ltr-inline" style={{ letterSpacing: 2 }}>{demoCode}</strong>
                <div>اگر ایمیل ثبت نشده باشد، این کد کار نمی‌کند (رفتار مشابه سرور واقعی).</div>
              </MockNotice>
            )}
            <TextField
              label="کد تایید"
              value={code}
              onValueChange={(v) => setCode(normalizeDigits(v).replace(/\D/g, ''))}
              error={fieldErrors.code}
              icon={<KeyRound size={16} />}
              ltr
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={APP_CONFIG.otpLength}
              required
            />
            <TextField
              label="رمز عبور جدید"
              type="password"
              value={password}
              onValueChange={setPassword}
              error={fieldErrors.password}
              hint="حداقل ۸ کاراکتر، شامل حرف و عدد"
              autoComplete="new-password"
              required
            />
            <TextField
              label="تکرار رمز عبور جدید"
              type="password"
              value={confirm}
              onValueChange={setConfirm}
              error={fieldErrors.confirm}
              autoComplete="new-password"
              required
            />
            {error && <div role="alert" className="sh-field__error">{error}</div>}
            <button type="submit" className="sh-btn sh-btn--primary sh-btn--lg sh-btn--block" disabled={busy}>
              {busy ? 'در حال ذخیره...' : 'تغییر رمز عبور'}
            </button>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="sh-btn sh-btn--secondary" onClick={() => { setPhase('email'); setCode(''); setError(''); }}>
                <ArrowRight size={16} />
                تغییر ایمیل
              </button>
              <button type="button" className="sh-btn sh-btn--ghost" onClick={() => void requestCode()} disabled={busy || cooldown > 0}>
                {cooldown > 0 ? `ارسال مجدد (${toPersianDigits(cooldown)})` : 'ارسال مجدد کد'}
              </button>
            </div>
          </form>
        )}

        {phase === 'done' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'center', textAlign: 'center' }}>
            <CheckCircle2 size={44} color="var(--sh-success-text)" aria-hidden="true" />
            <p role="status" style={{ margin: 0 }}>رمز عبور شما تغییر کرد. اکنون می‌توانید وارد شوید.</p>
            <Link to={ROUTES.LOGIN} className="sh-btn sh-btn--primary sh-btn--lg sh-btn--block">
              رفتن به صفحه ورود
            </Link>
          </div>
        )}

        {phase !== 'done' && (
          <p style={{ margin: '18px 0 0', textAlign: 'center', fontSize: 'var(--sh-text-sm)' }}>
            <Link to={ROUTES.LOGIN} style={{ color: 'var(--sh-text-brand)', fontWeight: 600 }}>بازگشت به ورود</Link>
          </p>
        )}
      </div>
    </AuthFrame>
  );
};
