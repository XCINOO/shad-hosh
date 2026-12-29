import React, { useMemo, useState } from 'react';
import { Bot, X } from 'lucide-react';
import { ModalDialog } from '@/components/dialogs/ModalDialog';
import type { Message } from '@/types/messaging.types';
import { formatTimeFa, toPersianDigits } from '@/utils/format';
import type { AIForwardedMessage } from '@/services/ai/types';
import type { UserRole } from '@/types/user.types';
import type { UUID } from '@/types/common.types';

interface ForwardToAIModalProps {
  isOpen: boolean;
  /** Selected messages in display order (oldest → newest). */
  messages: Message[];
  conversationId: UUID;
  conversationTitle: string;
  onClose: () => void;
  /** Called with the reviewed payload after explicit confirmation. */
  onConfirm: (payload: {
    forwarded: AIForwardedMessage[];
    note?: string;
    focusConversationId?: UUID;
  }) => void;
}

/**
 * Review step of the forward-to-AI workflow: every selected message is listed
 * (order preserved), can be removed individually, and nothing is sent until
 * the user explicitly confirms.
 */
export const ForwardToAIModal: React.FC<ForwardToAIModalProps> = ({
  isOpen,
  messages,
  conversationId,
  conversationTitle,
  onClose,
  onConfirm,
}) => {
  const [removedIds, setRemovedIds] = useState<ReadonlySet<string>>(new Set());
  const [note, setNote] = useState('');

  // Reset transient review state whenever the modal (re)opens.
  const [prevOpen, setPrevOpen] = useState(isOpen);
  if (isOpen !== prevOpen) {
    setPrevOpen(isOpen);
    if (isOpen) {
      setRemovedIds(new Set());
      setNote('');
    }
  }

  const kept = useMemo(
    () => messages.filter((m) => !removedIds.has(m.id)),
    [messages, removedIds],
  );

  const handleConfirm = () => {
    if (kept.length === 0) return;
    onConfirm({
      forwarded: kept.map((m) => ({
        messageId: m.id,
        conversationId,
        conversationTitle,
        senderName: m.senderName,
        senderRole: m.senderRole as UserRole | undefined,
        text: m.text || `[پیوست: ${m.attachments?.[0]?.name ?? 'فایل'}]`,
        createdAt: m.createdAt,
      })),
      note: note.trim() || undefined,
      focusConversationId: conversationId,
    });
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      title="ارسال به معلم هوشمند"
      footer={
        <>
          <button type="button" className="sh-btn sh-btn--secondary" onClick={onClose}>
            انصراف
          </button>
          <button
            type="button"
            className="sh-btn sh-btn--primary"
            disabled={kept.length === 0}
            onClick={handleConfirm}
          >
            <Bot size={16} />
            ارسال {toPersianDigits(kept.length)} پیام
          </button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <p style={{ margin: 0, fontSize: 'var(--sh-text-sm)', color: 'var(--sh-text-secondary)' }}>
          از «{conversationTitle}» — می‌توانی هر مورد را حذف کنی یا توضیحی اضافه کنی:
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 260, overflowY: 'auto' }}>
          {kept.map((m) => (
            <div
              key={m.id}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 8,
                padding: '8px 10px',
                borderRadius: 'var(--sh-radius-xs)',
                backgroundColor: 'var(--sh-bg-subtle)',
              }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '11px', color: 'var(--sh-text-muted)', marginBottom: 2 }}>
                  {m.senderName} · {formatTimeFa(m.createdAt)}
                </div>
                <div
                  className="bidi-auto"
                  style={{
                    fontSize: 'var(--sh-text-sm)',
                    whiteSpace: 'pre-wrap',
                    overflow: 'hidden',
                    display: '-webkit-box',
                    WebkitLineClamp: 3,
                    WebkitBoxOrient: 'vertical',
                  }}
                >
                  {m.text || '[پیوست]'}
                </div>
              </div>
              <button
                type="button"
                className="sh-icon-btn"
                aria-label="حذف از فهرست ارسال"
                onClick={() => setRemovedIds((prev) => new Set(prev).add(m.id))}
              >
                <X size={15} />
              </button>
            </div>
          ))}
          {messages
            .filter((m) => removedIds.has(m.id))
            .map((m) => (
              <div
                key={m.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '6px 10px',
                  borderRadius: 'var(--sh-radius-xs)',
                  opacity: 0.55,
                  textDecoration: 'line-through',
                  fontSize: 'var(--sh-text-xs)',
                }}
              >
                <span style={{ flex: 1, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>
                  {m.text || '[پیوست]'}
                </span>
                <button
                  type="button"
                  className="sh-btn sh-btn--ghost sh-btn--sm"
                  onClick={() =>
                    setRemovedIds((prev) => {
                      const next = new Set(prev);
                      next.delete(m.id);
                      return next;
                    })
                  }
                >
                  بازگردانی
                </button>
              </div>
            ))}
        </div>

        <textarea
          className="sh-input"
          rows={2}
          maxLength={1000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="توضیح یا سؤال شما برای معلم هوشمند (اختیاری)..."
          aria-label="توضیح برای معلم هوشمند"
        />
      </div>
    </ModalDialog>
  );
};
