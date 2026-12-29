import React, { useId } from 'react';

interface BrandMarkProps {
  size?: number;
  withWordmark?: boolean;
}

export const BrandMark: React.FC<BrandMarkProps> = ({ size = 36, withWordmark = false }) => {
  const gradientId = useId();
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        style={{ flexShrink: 0 }}
      >
        {/* Black hole: tilted accretion disk around a dark horizon. */}
        <defs>
          <linearGradient id={gradientId} x1="4" y1="32" x2="60" y2="32" gradientUnits="userSpaceOnUse">
            <stop offset="0%" style={{ stopColor: 'var(--sh-brand-500)' }} />
            <stop offset="50%" style={{ stopColor: 'var(--sh-brand-300)' }} />
            <stop offset="100%" style={{ stopColor: 'var(--sh-brand-500)' }} />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="18" style={{ fill: 'var(--sh-brand-950)' }} />
        <g transform="rotate(-20 32 32)" stroke={`url(#${gradientId})`}>
          <ellipse cx="32" cy="32" rx="27" ry="9" strokeWidth="3" />
          <circle cx="32" cy="32" r="13" fill="#000" strokeWidth="2.5" />
          <path d="M5 32A27 9 0 0 0 59 32" strokeWidth="4" strokeLinecap="round" />
        </g>
      </svg>
      {withWordmark && (
        <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.25 }}>
          <strong style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--sh-text-primary)' }}>
            شاد هوش
          </strong>
          <span style={{ fontSize: '0.7rem', color: 'var(--sh-text-muted)', letterSpacing: '0.02em' }}>
            Shad Hosh
          </span>
        </div>
      )}
    </div>
  );
};
