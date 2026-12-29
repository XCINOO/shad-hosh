import { DisplayOptions } from './DisplayOptions';
import { useSwipeTabs } from '@/hooks/useSwipeTabs';
import { PalettePicker } from '@/components/common/PalettePicker';
import React from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Bell, Info, LogOut, Moon, Palette, ShieldCheck, Sun, User } from 'lucide-react';
import { useAuth } from '@/app/providers/AuthProvider';
import { useTheme } from '@/app/providers/ThemeProvider';
import { useToast } from '@/app/providers/ToastProvider';
import { ROUTES } from '@/config/app.config';
import { AboutPage } from '@/features/about/AboutPage';
import { ProfilePage } from '@/features/profile/ProfilePage';
import { NotificationSettings } from './NotificationSettings';
import { SecuritySettings } from './SecuritySettings';

type SettingsTab = 'appearance' | 'profile' | 'notifications' | 'security' | 'about';

const TABS: { id: SettingsTab; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
  { id: 'appearance', label: 'ظاهر و تم', icon: Palette },
  { id: 'profile', label: 'پروفایل', icon: User },
  { id: 'notifications', label: 'اعلان‌ها', icon: Bell },
  { id: 'security', label: 'امنیت', icon: ShieldCheck },
  { id: 'about', label: 'درباره ما', icon: Info },
];

const TAB_IDS = TABS.map((t) => t.id);

function parseTab(value: string | null): SettingsTab {
  const found = TAB_IDS.find((id) => id === value);
  return found ?? 'appearance';
}

export const SettingsPage: React.FC = () => {
  const { theme, setTheme } = useTheme();
  const { logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = parseTab(searchParams.get('tab'));

  const handleLogout = () => {
    logout();
    showToast('از حساب کاربری خارج شدید.', 'info');
    navigate(ROUTES.LOGIN);
  };

  const swipe = useSwipeTabs(TAB_IDS, tab, (id) => setSearchParams(id === 'appearance' ? {} : { tab: id }, { replace: true }));

  return (
    <div {...swipe} style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div
        style={{
          padding: 'clamp(12px, 2.5vw, 20px) clamp(16px, 3vw, 28px) 0',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <h1 style={{ margin: 0, fontSize: 'var(--sh-text-xl)' }}>تنظیمات</h1>
          <button type="button" className="sh-btn sh-btn--danger" onClick={handleLogout}>
            <LogOut size={16} />
            خروج از حساب کاربری
          </button>
        </div>

        <div className="sci-tabs" role="tablist" aria-label="بخش‌های تنظیمات">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`sh-btn sh-btn--sm ${tab === id ? 'sh-btn--primary' : 'sh-btn--secondary'}`}
              onClick={() => setSearchParams(id === 'appearance' ? {} : { tab: id }, { replace: true })}
            >
              <Icon size={14} />
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'profile' && <ProfilePage />}
      {tab === 'about' && <AboutPage />}
      {tab === 'notifications' && <NotificationSettings />}
      {tab === 'security' && <SecuritySettings />}
      {tab === 'appearance' && (
        <div style={{ flex: 1, overflowY: 'auto', padding: 'clamp(16px, 3vw, 28px)' }}>
          <div style={{ maxWidth: 760, margin: '0 auto' }}>
            <section className="sh-card sh-card--padded">
              <h2 style={{ margin: '0 0 12px', fontSize: 'var(--sh-text-md)' }}>ظاهر و تم</h2>
              <PalettePicker />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <button
                  type="button"
                  className={`sh-role-option ${theme === 'light' ? 'sh-role-option--selected' : ''}`}
                  onClick={() => setTheme('light')}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Sun size={18} color="var(--sh-brand-600)" />
                    <strong>تم روشن (پیش‌فرض)</strong>
                  </div>
                  <span style={{ fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-muted)' }}>
                    پس‌زمینه روشن با کنتراست بالا برای مطالعه روزانه
                  </span>
                </button>

                <button
                  type="button"
                  className={`sh-role-option ${theme === 'dark' ? 'sh-role-option--selected' : ''}`}
                  onClick={() => setTheme('dark')}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Moon size={18} color="var(--sh-brand-400)" />
                    <strong>تم تیره</strong>
                  </div>
                  <span style={{ fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-muted)' }}>
                    طراحی‌شده با رنگ ذغالی تیره برای کاهش خستگی چشم
                  </span>
                </button>
              </div>
            </section>
            <DisplayOptions />
          </div>
        </div>
      )}
    </div>
  );
};
