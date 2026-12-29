import React from 'react';
import { FlaskConical } from 'lucide-react';

/** Small chip marking a feature that runs on the in-browser mock instead of a real service. */
export const MockBadge: React.FC<{ label?: string }> = ({ label = 'آزمایشی (Mock)' }) => (
  <span className="sh-badge sh-badge--warning" title="این بخش به سرویس واقعی متصل نیست">
    <FlaskConical size={12} aria-hidden="true" />
    {label}
  </span>
);

interface MockNoticeProps {
  title: string;
  children: React.ReactNode;
}

/** Banner explaining exactly what is simulated. Used wherever a real email/SMS/push/server would be involved. */
export const MockNotice: React.FC<MockNoticeProps> = ({ title, children }) => (
  <div
    role="note"
    style={{
      display: 'flex',
      gap: 10,
      padding: '10px 12px',
      borderRadius: 'var(--sh-radius-sm)',
      backgroundColor: 'var(--sh-warning-bg)',
      border: '1px dashed var(--sh-warning-border)',
      color: 'var(--sh-warning-text)',
      fontSize: 'var(--sh-text-xs)',
      lineHeight: 1.8,
    }}
  >
    <FlaskConical size={16} aria-hidden="true" style={{ marginTop: 3 }} />
    <div>
      <strong>{title}</strong>
      <div>{children}</div>
    </div>
  </div>
);
