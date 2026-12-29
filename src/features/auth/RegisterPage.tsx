import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, AtSign, CreditCard, KeyRound, Mail, Phone, School as SchoolIcon, User, UserPlus } from 'lucide-react';
import { useAuth } from '@/app/providers/AuthProvider';
import { useToast } from '@/app/providers/ToastProvider';
import { MockNotice } from '@/components/common/MockNotice';
import { TextField } from '@/components/common/TextField';
import { APP_CONFIG, IS_MOCK_BACKEND, ROUTES } from '@/config/app.config';
import { repositories } from '@/data/repositories';
import { useCountdown } from '@/hooks/useCountdown';
import type { School } from '@/types/school.types';
import type { UserRole } from '@/types/user.types';
import { toPersianDigits } from '@/utils/format';
import { ROLE_META_MAP } from '@/utils/roles';
import {
  isValidEmail,
  isValidIranianNationalId,
  isValidOtpCode,
  isValidPassword,
  isValidPhoneNumber,
  isValidUsername,
  normalizeDigits,
} from '@/utils/validators';
import { AuthFrame } from './AuthFrame';

const STEPS = ['مدرسه و نقش', 'اطلاعات حساب', 'تایید ایمیل'] as const;
const ROLE_ORDER: UserRole[] = ['student', 'teacher', 'student_affairs_deputy', 'education_deputy', 'principal'];

type FieldErrors = Partial<Record<'username' | 'nationalId' | 'email' | 'phone' | 'password' | 'confirm' | 'otp', string>>;

export const RegisterPage: React.FC = () => {
  const { register } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [step, setStep] = useState(0);
  const [schools, setSchools] = useState<School[]>([]);
  const [schoolQuery, setSchoolQuery] = useState('');
  const [schoolId, setSchoolId] = useState('');
  const [role, setRole] = useState<UserRole | ''>('');
  const [username, setUsername] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [otp, setOtp] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [demoCode, setDemoCode] = useState('');
  const [cooldown, startCooldown] = useCountdown();

  useEffect(() => {
    void repositories.schools.listSchools().then((list) => {
      const active = list.filter((s) => s.isActive);
      setSchools(active);
      if (active.length === 1 && active[0]) setSchoolId(active[0].id);
    });
  }, []);

  const filteredSchools = schools.filter((s) => {
    const q = schoolQuery.trim();
    return !q || s.name.includes(q) || s.city.includes(q);
  });

  const goStep2 = () => {
    setFormError('');
    if (!schoolId) return setFormError('لطفاً مدرسه خود را انتخاب کنید.');
    if (!role) return setFormError('لطفاً نقش خود را انتخاب کنید.');
    setStep(1);
  };

  const validateAccount = (): FieldErrors => {
    const e: FieldErrors = {};
    if (!isValidUsername(username)) e.username = 'نام کاربری باید با حرف انگلیسی شروع شود و ۴ تا ۲۵ کاراکتر (حرف، عدد یا _) باشد.';
    if (!isValidIranianNationalId(nationalId)) e.nationalId = 'کد ملی ۱۰ رقمی معتبر وارد کنید.';
    if (!isValidEmail(email)) e.email = 'ایمیل معتبر وارد کنید.';
    if (!isValidPhoneNumber(phone)) e.phone = 'شماره موبایل معتبر (مانند ۰۹۱۲۳۴۵۶۷۸۹) وارد کنید.';
    if (!isValidPassword(password)) e.password = 'رمز عبور باید حداقل ۸ کاراکتر و شامل حرف و عدد باشد.';
    if (confirm !== password) e.confirm = 'تکرار رمز عبور با رمز عبور یکسان نیست.';
    return e;
  };

  const sendOtp = async () => {
    const result = await repositories.auth.sendEmailOtp(email, 'register');
    startCooldown(result.retryAfterSeconds);
    setDemoCode(result.demoCodeHint ?? '');
  };

  const goStep3 = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const found = validateAccount();
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      const taken = await repositories.auth.checkRegistrationAvailability({ username, email });
      if (taken.usernameTaken || taken.emailTaken) {
        setErrors({
          username: taken.usernameTaken ? 'این نام کاربری قبلاً انتخاب شده است.' : undefined,
          email: taken.emailTaken ? 'این ایمیل قبلاً ثبت شده است.' : undefined,
        });
        return;
      }
      await sendOtp();
      setStep(2);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'ارسال کد تایید ناموفق بود.');
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setFormError('');
    setBusy(true);
    try {
      await sendOtp();
      showToast('کد جدید ارسال شد.', 'info');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'ارسال مجدد ناموفق بود.');
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!isValidOtpCode(otp)) return setErrors({ otp: 'کد تایید ۶ رقمی را وارد کنید.' });
    setErrors({});
    if (!role) return;
    setBusy(true);
    try {
      const created = await register({
        role,
        schoolId,
        username: username.trim(),
        nationalId: normalizeDigits(nationalId),
        email: email.trim(),
        phoneNumber: phone,
        emailOtpCode: normalizeDigits(otp),
        password,
      });
      // Sensitive values never outlive the submit.
      setNationalId('');
      setPassword('');
      setConfirm('');
      showToast(`حساب ${created.username} ساخته شد.`, 'success');
      navigate(ROUTES.COMPLETE_PROFILE, { replace: true });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'ثبت‌نام ناموفق بود.');
    } finally {
      setBusy(false);
    }
  };

  const roleMeta = role ? ROLE_META_MAP[role] : null;

  return (
    <AuthFrame>
      <div className="sh-card sh-card--padded">
        <h1 style={{ margin: '0 0 6px', fontSize: 'var(--sh-text-xl)' }}>ثبت‌نام در شاد هوش</h1>
        <ol className="sh-step-bar" aria-label="مراحل ثبت‌نام" style={{ listStyle: 'none', padding: 0, margin: '10px 0 4px' }}>
          {STEPS.map((label, i) => (
            <li
              key={label}
              className={`sh-step-dot ${i === step ? 'sh-step-dot--active' : i < step ? 'sh-step-dot--done' : ''}`}
              aria-current={i === step ? 'step' : undefined}
              title={label}
            />
          ))}
        </ol>
        <p style={{ margin: '0 0 16px', fontSize: 'var(--sh-text-sm)', color: 'var(--sh-text-muted)' }}>
          مرحله {toPersianDigits(step + 1)} از {toPersianDigits(STEPS.length)}: {STEPS[step]}
        </p>

        {step === 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="sh-field">
              <label className="sh-field__label" htmlFor="reg-school">
                مدرسه
              </label>
              {schools.length > 6 && (
                <input
                  className="sh-input"
                  aria-label="جستجوی مدرسه"
                  placeholder="جستجوی نام مدرسه یا شهر..."
                  value={schoolQuery}
                  onChange={(e) => setSchoolQuery(e.target.value)}
                />
              )}
              <div className="sh-input-wrap">
                <span className="sh-input-icon"><SchoolIcon size={16} /></span>
                <select
                  id="reg-school"
                  className="sh-select sh-input--with-icon"
                  value={schoolId}
                  onChange={(e) => setSchoolId(e.target.value)}
                >
                  <option value="">انتخاب مدرسه...</option>
                  {filteredSchools.map((s) => (
                    <option key={s.id} value={s.id}>
                      مدرسهٔ من
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div role="radiogroup" aria-label="نقش شما" className="sh-role-grid">
              {ROLE_ORDER.map((r) => {
                const meta = ROLE_META_MAP[r];
                const selected = role === r;
                return (
                  <button
                    key={r}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={`sh-role-option ${selected ? 'sh-role-option--selected' : ''}`}
                    onClick={() => setRole(r)}
                  >
                    <strong style={{ fontSize: 'var(--sh-text-sm)' }}>{meta.labelFa}</strong>
                    <span style={{ fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-muted)' }}>
                      {meta.descriptionFa}
                    </span>
                    {meta.requiresApproval && (
                      <span className="sh-badge sh-badge--warning" style={{ alignSelf: 'flex-start' }}>
                        نیازمند تایید مدیریت
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {formError && <div role="alert" className="sh-field__error">{formError}</div>}
            <button type="button" className="sh-btn sh-btn--primary sh-btn--lg sh-btn--block" onClick={goStep2}>
              ادامه
            </button>
          </div>
        )}

        {step === 1 && (
          <form onSubmit={goStep3} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <TextField
              label="نام کاربری"
              value={username}
              onValueChange={setUsername}
              error={errors.username}
              hint="انگلیسی، بدون فاصله؛ مثال: ali_rezaei"
              icon={<AtSign size={16} />}
              ltr
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={25}
              required
            />
            <TextField
              label="کد ملی"
              value={nationalId}
              onValueChange={setNationalId}
              error={errors.nationalId}
              hint="فقط برای بررسی اعتبار کد استفاده می‌شود و در مرورگر ذخیره نمی‌شود."
              icon={<CreditCard size={16} />}
              ltr
              inputMode="numeric"
              autoComplete="off"
              maxLength={10}
              required
            />
            <TextField
              label="ایمیل"
              type="email"
              value={email}
              onValueChange={setEmail}
              error={errors.email}
              hint="کد تایید به این ایمیل ارسال می‌شود."
              icon={<Mail size={16} />}
              ltr
              autoComplete="email"
              required
            />
            <TextField
              label="شماره موبایل"
              type="tel"
              value={phone}
              onValueChange={setPhone}
              error={errors.phone}
              hint="تایید پیامکی انجام نمی‌شود."
              icon={<Phone size={16} />}
              ltr
              inputMode="tel"
              autoComplete="tel"
              required
            />
            <TextField
              label="رمز عبور"
              type="password"
              value={password}
              onValueChange={setPassword}
              error={errors.password}
              hint="حداقل ۸ کاراکتر، شامل حرف و عدد"
              icon={<KeyRound size={16} />}
              autoComplete="new-password"
              required
            />
            <TextField
              label="تکرار رمز عبور"
              type="password"
              value={confirm}
              onValueChange={setConfirm}
              error={errors.confirm}
              icon={<KeyRound size={16} />}
              autoComplete="new-password"
              required
            />
            {formError && <div role="alert" className="sh-field__error">{formError}</div>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="sh-btn sh-btn--secondary sh-btn--lg" onClick={() => setStep(0)} disabled={busy}>
                <ArrowRight size={16} />
                قبلی
              </button>
              <button type="submit" className="sh-btn sh-btn--primary sh-btn--lg" style={{ flex: 1 }} disabled={busy}>
                {busy ? 'در حال ارسال کد...' : 'ارسال کد تایید ایمیل'}
              </button>
            </div>
          </form>
        )}

        {step === 2 && (
          <form onSubmit={submit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <p style={{ margin: 0, fontSize: 'var(--sh-text-sm)', color: 'var(--sh-text-secondary)' }}>
              کد ۶ رقمی ارسال‌شده به <span className="ltr-inline">{email.trim()}</span> را وارد کنید.
              کد {toPersianDigits(Math.round(APP_CONFIG.otpTtlSeconds / 60))} دقیقه اعتبار دارد.
            </p>
            {IS_MOCK_BACKEND && (
              <MockNotice title="حالت آزمایشی: ایمیل واقعی ارسال نمی‌شود">
                {demoCode ? (
                  <>
                    کد این نشست: <strong className="ltr-inline" style={{ letterSpacing: 2 }}>{demoCode}</strong>
                  </>
                ) : (
                  'برای دریافت کد جدید دکمه ارسال مجدد را بزنید.'
                )}
              </MockNotice>
            )}
            <TextField
              label="کد تایید ایمیل"
              value={otp}
              onValueChange={(v) => setOtp(normalizeDigits(v).replace(/\D/g, ''))}
              error={errors.otp}
              icon={<KeyRound size={16} />}
              ltr
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={APP_CONFIG.otpLength}
              autoFocus
              required
            />
            {roleMeta?.requiresApproval && (
              <p style={{ margin: 0, fontSize: 'var(--sh-text-xs)', color: 'var(--sh-warning-text)' }}>
                نقش «{roleMeta.labelFa}» پس از تایید مدیر مدرسه فعال می‌شود؛ تا آن زمان با دسترسی دانش‌آموز کار می‌کنید.
              </p>
            )}
            {formError && <div role="alert" className="sh-field__error">{formError}</div>}
            <button type="submit" className="sh-btn sh-btn--primary sh-btn--lg sh-btn--block" disabled={busy}>
              <UserPlus size={18} />
              {busy ? 'در حال ساخت حساب...' : 'تایید و ساخت حساب'}
            </button>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="sh-btn sh-btn--secondary" onClick={() => { setStep(1); setOtp(''); setFormError(''); }} disabled={busy}>
                <ArrowRight size={16} />
                ویرایش اطلاعات
              </button>
              <button type="button" className="sh-btn sh-btn--ghost" onClick={resend} disabled={busy || cooldown > 0}>
                {cooldown > 0 ? `ارسال مجدد (${toPersianDigits(cooldown)})` : 'ارسال مجدد کد'}
              </button>
            </div>
          </form>
        )}

        <p style={{ margin: '18px 0 0', textAlign: 'center', fontSize: 'var(--sh-text-sm)' }}>
          <User size={14} style={{ display: 'inline', verticalAlign: '-2px', marginInlineEnd: 4 }} aria-hidden="true" />
          حساب دارید؟ <Link to={ROUTES.LOGIN} style={{ color: 'var(--sh-text-brand)', fontWeight: 600 }}>وارد شوید</Link>
        </p>
      </div>
    </AuthFrame>
  );
};
