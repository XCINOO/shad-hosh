import React from 'react';
import { Code2, Compass, Sparkles, UserRound } from 'lucide-react';
import { BrandMark } from '@/components/common/BrandMark';
import { ABOUT_CONFIG } from '@/config/about.config';

export const AboutPage: React.FC = () => {
  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: 'clamp(16px, 3vw, 28px)' }}>
      <div style={{ maxWidth: 880, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
        {/* Product Hero */}
        <section
          className="sh-card sh-card--padded"
          style={{
            background:
              'linear-gradient(135deg, var(--sh-brand-900) 0%, var(--sh-brand-600) 100%)',
            color: '#ffffff',
            borderColor: 'transparent',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <BrandMark size={54} />
            <div>
              <h1 style={{ margin: 0, fontSize: '1.55rem', fontWeight: 800 }}>
                درباره {ABOUT_CONFIG.appNameFa}
              </h1>
              <div style={{ fontSize: '0.9rem', opacity: 0.9 }}>{ABOUT_CONFIG.appNameEn}</div>
            </div>
          </div>

          <span
            className="sh-badge"
            style={{ backgroundColor: 'rgba(255,255,255,0.18)', color: '#ffffff' }}
          >
            نسخه {ABOUT_CONFIG.version}
          </span>
        </section>

        {/* Developer Card */}
        <section className="sh-card sh-card--padded" style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }}>
          {/* Clean Portrait Placeholder (no fabricated photo) */}
          <div
            aria-label="جایگاه تصویر توسعه‌دهنده"
            style={{
              width: 112,
              height: 112,
              borderRadius: 'var(--sh-radius-lg)',
              background:
                'linear-gradient(145deg, var(--sh-bg-active) 0%, var(--sh-bg-subtle) 100%)',
              border: '1.5px dashed var(--sh-border-brand)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              color: 'var(--sh-text-brand)',
              flexShrink: 0,
            }}
          >
            <UserRound size={40} strokeWidth={1.6} />
            <span style={{ fontSize: '10.5px', color: 'var(--sh-text-muted)' }}>تصویر توسعه‌دهنده</span>
          </div>

          <div style={{ flex: 1, minWidth: 240, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 'var(--sh-text-xl)' }}>
                {ABOUT_CONFIG.developerNameFa}
              </h2>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  marginTop: 4,
                  color: 'var(--sh-text-brand)',
                  fontSize: 'var(--sh-text-sm)',
                  fontWeight: 600,
                }}
              >
                <Code2 size={16} />
                {ABOUT_CONFIG.developerTitleFa}
              </div>
            </div>

            {ABOUT_CONFIG.developerBioParagraphs.map((paragraph, idx) => (
              <p
                key={idx}
                style={{
                  margin: 0,
                  fontSize: 'var(--sh-text-sm)',
                  color: 'var(--sh-text-secondary)',
                  lineHeight: 1.85,
                }}
              >
                {paragraph}
              </p>
            ))}
          </div>
        </section>

        {/* Mission & Vision */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 }}>
          <section className="sh-card sh-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--sh-text-brand)' }}>
              <Compass size={18} />
              <h3 style={{ margin: 0, fontSize: 'var(--sh-text-md)' }}>
                {ABOUT_CONFIG.missionTitleFa}
              </h3>
            </div>
            <p style={{ margin: 0, fontSize: 'var(--sh-text-sm)', color: 'var(--sh-text-secondary)', lineHeight: 1.8 }}>
              {ABOUT_CONFIG.missionDescriptionFa}
            </p>
          </section>

          <section className="sh-card sh-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--sh-text-brand)' }}>
              <Sparkles size={18} />
              <h3 style={{ margin: 0, fontSize: 'var(--sh-text-md)' }}>
                {ABOUT_CONFIG.visionTitleFa}
              </h3>
            </div>
            <p style={{ margin: 0, fontSize: 'var(--sh-text-sm)', color: 'var(--sh-text-secondary)', lineHeight: 1.8 }}>
              {ABOUT_CONFIG.visionDescriptionFa}
            </p>
          </section>
        </div>

        {/* Attribution */}
        <section className="sh-card sh-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div
            style={{
              marginTop: 8,
              paddingTop: 12,
              borderTop: '1px solid var(--sh-border-subtle)',
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              fontSize: 'var(--sh-text-xs)',
              color: 'var(--sh-text-muted)',
            }}
          >
            <div>
              <strong style={{ color: 'var(--sh-text-primary)' }}>{ABOUT_CONFIG.attributionFa}</strong>
              {' • '}
              <span className="ltr-inline">{ABOUT_CONFIG.attributionEn}</span>
            </div>
            <span>{ABOUT_CONFIG.copyrightFa}</span>
          </div>
        </section>
      </div>
    </div>
  );
};
