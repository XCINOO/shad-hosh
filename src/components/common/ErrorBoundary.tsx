import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  /** When this value changes (e.g. the route), a previous error is cleared. */
  resetKey?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  resetKey?: string;
}

/**
 * Catches render errors and failed lazy-chunk loads (common on slow or dropped mobile connections),
 * so one broken page shows a recoverable message instead of a blank white screen.
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, resetKey: this.props.resetKey };

  static getDerivedStateFromError(): Partial<ErrorBoundaryState> {
    return { hasError: true };
  }

  static getDerivedStateFromProps(
    props: ErrorBoundaryProps,
    state: ErrorBoundaryState,
  ): Partial<ErrorBoundaryState> | null {
    return props.resetKey !== state.resetKey ? { hasError: false, resetKey: props.resetKey } : null;
  }

  componentDidCatch(error: unknown): void {
    // Kept for diagnostics; there is no remote logging in the frontend-only build.
    console.error('[ErrorBoundary]', error);
  }

  render(): React.ReactNode {
    if (!this.state.hasError) return this.props.children;
    return (
      <div
        role="alert"
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          padding: 24,
          textAlign: 'center',
          color: 'var(--sh-text-secondary)',
        }}
      >
        <AlertTriangle size={32} color="var(--sh-warning-text)" />
        <strong style={{ color: 'var(--sh-text-primary)' }}>بارگذاری این بخش ناموفق بود</strong>
        <span style={{ fontSize: 'var(--sh-text-sm)', maxWidth: 320 }}>
          ممکن است اتصال اینترنت قطع یا ضعیف شده باشد. صفحه را دوباره بارگذاری کنید.
        </span>
        <button type="button" className="sh-btn sh-btn--primary" onClick={() => window.location.reload()}>
          <RotateCcw size={16} />
          بارگذاری مجدد
        </button>
      </div>
    );
  }
}
