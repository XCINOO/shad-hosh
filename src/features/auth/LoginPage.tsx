import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lock, LogIn, ShieldAlert, User } from 'lucide-react';
import { useAuth } from '@/app/providers/AuthProvider';
import { useToast } from '@/app/providers/ToastProvider';
import { TextField } from '@/components/common/TextField';
import { ROUTES } from '@/config/app.config';
import { AuthFrame } from './AuthFrame';

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const loggedIn = await login(username, password);
      showToast(`خوش آمدید، ${loggedIn.displayName}`, 'success');
      navigate(ROUTES.CHATS);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ورود با خطا مواجه شد.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthFrame>
      <div className="sh-card sh-card--padded">
        <h1 style={{ margin: '0 0 6px', fontSize: 'var(--sh-text-xl)' }}>ورود به شاد هوش</h1>
        <p style={{ margin: '0 0 20px', fontSize: 'var(--sh-text-sm)', color: 'var(--sh-text-muted)' }}>
          نام کاربری و رمز عبور خود را وارد کنید
        </p>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <TextField
            label="نام کاربری"
            value={username}
            onValueChange={setUsername}
            icon={<User size={16} />}
            ltr
            placeholder="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
          />
          <TextField
            label="رمز عبور"
            type="password"
            value={password}
            onValueChange={setPassword}
            icon={<Lock size={16} />}
            placeholder="••••••••"
            autoComplete="current-password"
            required
          />

          {error && (
            <div
              role="alert"
              className="sh-badge sh-badge--danger"
              style={{ padding: '8px 12px', borderRadius: 'var(--sh-radius-sm)', whiteSpace: 'normal' }}
            >
              <ShieldAlert size={15} />
              {error}
            </div>
          )}

          <button type="submit" className="sh-btn sh-btn--primary sh-btn--lg sh-btn--block" disabled={submitting}>
            <LogIn size={18} />
            {submitting ? 'در حال ورود...' : 'ورود به حساب کاربری'}
          </button>
        </form>

        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginTop: 16, fontSize: 'var(--sh-text-sm)' }}>
          <Link to={ROUTES.FORGOT_PASSWORD} style={{ color: 'var(--sh-text-brand)', fontWeight: 600 }}>
            رمز عبور را فراموش کرده‌اید؟
          </Link>
          <Link to={ROUTES.REGISTER} style={{ color: 'var(--sh-text-brand)', fontWeight: 600 }}>
            ثبت‌نام
          </Link>
        </div>
      </div>
    </AuthFrame>
  );
};
