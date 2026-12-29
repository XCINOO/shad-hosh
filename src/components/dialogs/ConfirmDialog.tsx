import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { ModalDialog } from './ModalDialog';

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  title,
  description,
  confirmLabel = 'تایید',
  cancelLabel = 'انصراف',
  tone = 'danger',
  onConfirm,
  onCancel,
}) => {
  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onCancel}
      title={title}
      footer={
        <>
          <button type="button" className="sh-btn sh-btn--secondary" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`sh-btn ${tone === 'danger' ? 'sh-btn--danger' : 'sh-btn--primary'}`}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
        {tone === 'danger' && (
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 'var(--sh-radius-full)',
              backgroundColor: 'var(--sh-danger-bg)',
              color: 'var(--sh-danger-text)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <AlertTriangle size={20} />
          </div>
        )}
        <p style={{ margin: 0, color: 'var(--sh-text-secondary)', fontSize: 'var(--sh-text-sm)' }}>
          {description}
        </p>
      </div>
    </ModalDialog>
  );
};
