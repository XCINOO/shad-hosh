import React, { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

interface TextFieldProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value' | 'id'> {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  hint?: string;
  error?: string;
  icon?: React.ReactNode;
  /** Force left-to-right text (emails, usernames, digits). */
  ltr?: boolean;
}

/** Labelled input with hint/error wired through aria-describedby. Passwords get a show/hide toggle. */
export const TextField: React.FC<TextFieldProps> = ({
  label,
  value,
  onValueChange,
  hint,
  error,
  icon,
  ltr = false,
  type = 'text',
  className = '',
  style,
  ...rest
}) => {
  const id = useId();
  const [revealed, setRevealed] = useState(false);
  const isPassword = type === 'password';
  const describedBy = [error ? `${id}-err` : '', hint ? `${id}-hint` : ''].filter(Boolean).join(' ') || undefined;
  const forceLtr = ltr || isPassword;

  return (
    <div className="sh-field">
      <label className="sh-field__label" htmlFor={id}>
        {label}
        {rest.required && <span aria-hidden="true" style={{ color: 'var(--sh-danger-text)' }}> *</span>}
      </label>
      <div className="sh-input-wrap">
        {icon && <span className="sh-input-icon">{icon}</span>}
        <input
          {...rest}
          id={id}
          type={isPassword && revealed ? 'text' : type}
          value={value}
          onChange={(e) => onValueChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={`sh-input ${icon ? 'sh-input--with-icon' : ''} ${error ? 'sh-input--error' : ''} ${className}`}
          style={{
            ...(forceLtr ? { direction: 'ltr', textAlign: 'left' } : null),
            ...(isPassword ? { paddingInlineEnd: 42 } : null),
            ...style,
          }}
        />
        {isPassword && (
          <button
            type="button"
            className="sh-icon-btn"
            onClick={() => setRevealed((r) => !r)}
            aria-label={revealed ? 'پنهان کردن رمز عبور' : 'نمایش رمز عبور'}
            aria-pressed={revealed}
            style={{ position: 'absolute', insetInlineEnd: 4, width: 34, height: 34 }}
          >
            {revealed ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        )}
      </div>
      {error && (
        <div id={`${id}-err`} className="sh-field__error" role="alert">
          {error}
        </div>
      )}
      {hint && (
        <div id={`${id}-hint`} className="sh-field__hint">
          {hint}
        </div>
      )}
    </div>
  );
};
