import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/app/providers/ThemeProvider';
import { BrandMark } from '@/components/common/BrandMark';
import './AuthLayout.css';

const SUBJECTS = [
  ['π', 'ریاضی'],
  ['F', 'فیزیک'],
  ['H₂O', 'شیمی'],
  ['DNA', 'زیست'],
  ['Aa', 'زبان'],
  ['</>', 'رایانه'],
] as const;

/** Shared two-column frame (hero + form panel) for every pre-login screen. */
export const AuthFrame: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { theme, toggleTheme } = useTheme();
  return (
    <div className="sh-auth-page">
      <section className="sh-auth-hero">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <BrandMark size={46} />
          <div>
            <div style={{ fontSize: '1.5rem', fontWeight: 800 }}>شاد هوش</div>
            <div style={{ fontSize: '0.85rem', opacity: 0.85 }}>Shad Hosh Education Platform</div>
          </div>
        </div>

        <div className="sci-hero__body">
          <h2>هر درس، یک کشف تازه</h2>
          <p>سؤال بپرس، تمرین کن و با دبیران و هم‌کلاسی‌هایت در یک محیط امن در ارتباط باش.</p>
          <ul className="sci-table">
            {SUBJECTS.map(([symbol, name]) => (
              <li key={symbol}>
                <b dir="ltr">{symbol}</b>
                <span>{name}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <main className="sh-auth-panel" id="main-content">
        <div className="sh-auth-box">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <BrandMark size={38} withWordmark />
            <button type="button" className="sh-icon-btn" onClick={toggleTheme} aria-label="تغییر تم">
              {theme === 'light' ? <Moon size={19} /> : <Sun size={19} />}
            </button>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
};
