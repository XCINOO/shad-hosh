import React from 'react';

interface LoadingStateProps {
  label?: string;
  rows?: number;
}

export const LoadingState: React.FC<LoadingStateProps> = ({
  label = 'در حال بارگذاری...',
  rows = 0,
}) => {
  if (rows > 0) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 16 }}>
        {Array.from({ length: rows }).map((_, idx) => (
          <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div className="sh-skeleton" style={{ width: 42, height: 42, borderRadius: '50%' }} />
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div className="sh-skeleton" style={{ width: '48%', height: 14 }} />
              <div className="sh-skeleton" style={{ width: '78%', height: 11 }} />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 32,
        gap: 12,
        color: 'var(--sh-text-muted)',
      }}
    >
      <div className="sh-spinner" aria-hidden="true" />
      <span style={{ fontSize: 'var(--sh-text-sm)' }}>{label}</span>
    </div>
  );
};
