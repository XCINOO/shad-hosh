import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCheck,
  Edit3,
  Eye,
  FileText,
  MoreVertical,
  Pin,
  Reply,
  Trash2,
} from 'lucide-react';
import { RoleBadge } from '@/components/common/RoleBadge';
import { backendMode } from '@/data/repositories';
import { ApiAttachment } from './AttachmentContent';
import type { ConversationType, Message } from '@/types/messaging.types';
import { formatFileSize, formatTimeFa, toPersianDigits } from '@/utils/format';
import { safeImageSrc } from '@/utils/safeUrl';

interface MessageBubbleProps {
  message: Message;
  conversationType: ConversationType;
  isOwn: boolean;
  currentUserId: string;
  canPin: boolean;
  canEdit: boolean;
  canDelete: boolean;
  isHighlighted?: boolean;
  /** Selection mode (forward-to-AI): shows a checkbox and highlights picked messages. */
  selectable?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (message: Message) => void;
  onReply: (message: Message) => void;
  onEdit: (message: Message) => void;
  onDelete: (message: Message) => void;
  onTogglePin: (message: Message) => void;
  onVotePoll: (messageId: string, optionId: string) => void;
  onJumpTo?: (messageId: string) => void;
  /** userId -> display name; used for the "read by" tooltip of own messages. */
  memberNames?: Record<string, string>;
}

type TickState = 'sent' | 'delivered' | 'read';

/** Maps the stored status (including legacy `mock_*` values) to what the tick shows. */
function tickStateOf(message: Message): TickState {
  if (message.status === 'read' || message.status === 'mock_read' || (message.readBy?.length ?? 0) > 0) return 'read';
  if (message.status === 'delivered' || message.status === 'mock_delivered') return 'delivered';
  return 'sent';
}

export const MessageBubble: React.FC<MessageBubbleProps> = React.memo(
  ({
    message,
    conversationType,
    isOwn,
    currentUserId,
    canPin,
    canEdit,
    canDelete,
    isHighlighted = false,
    selectable = false,
    isSelected = false,
    onToggleSelect,
    onReply,
    onEdit,
    onDelete,
    onTogglePin,
    onVotePoll,
    onJumpTo,
    memberNames,
  }) => {
    const [menuOpen, setMenuOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement | null>(null);

    // Close the message menu on outside press / Escape (several menus could otherwise stay open at once).
    useEffect(() => {
      if (!menuOpen) return;
      const onPointerDown = (e: PointerEvent) => {
        if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
      };
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key !== 'Escape') return;
        e.preventDefault(); // consumed here: do not also treat it as "leave the conversation"
        setMenuOpen(false);
      };
      document.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('keydown', onKeyDown, true);
      return () => {
        document.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('keydown', onKeyDown, true);
      };
    }, [menuOpen]);

    const totalVotes =
      message.poll?.options.reduce((acc, opt) => acc + opt.voterIds.length, 0) ?? 0;

    return (
      <div
        id={`msg-${message.id}`}
        className={`sh-msg-row ${isOwn ? 'sh-msg-row--own' : ''} ${selectable ? 'sh-msg-row--selectable' : ''} ${menuOpen ? 'sh-msg-row--menu-open' : ''}`}
      >
        {selectable && (
          <button
            type="button"
            className={`sh-msg-select ${isSelected ? 'sh-msg-select--on' : ''}`}
            role="checkbox"
            aria-checked={isSelected}
            aria-label={isSelected ? 'لغو انتخاب پیام' : 'انتخاب پیام برای ارسال به معلم هوشمند'}
            onClick={() => onToggleSelect?.(message)}
          >
            {isSelected ? <Check size={13} /> : null}
          </button>
        )}
        <div
          className={`sh-msg-bubble ${isHighlighted ? 'sh-msg-bubble--highlighted' : ''} ${
            isSelected ? 'sh-msg-bubble--selected' : ''
          }`}
        >
          {/* Sender Header for Group/Channel */}
          {(!isOwn || conversationType === 'channel') && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                marginBottom: 4,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <strong
                  style={{
                    fontSize: '12px',
                    color: isOwn ? '#fff' : 'var(--sh-text-brand)',
                  }}
                >
                  {message.senderName}
                </strong>
                {conversationType !== 'direct' && (
                  <RoleBadge role={message.senderRole} compact />
                )}
              </div>
            </div>
          )}

          {/* Reply Preview */}
          {message.replyTo && (
            <div
              className="sh-msg-reply"
              role={onJumpTo ? 'button' : undefined}
              tabIndex={onJumpTo ? 0 : undefined}
              style={onJumpTo ? { cursor: 'pointer' } : undefined}
              aria-label={`رفتن به پیام ${message.replyTo.senderName}`}
              onClick={() => message.replyTo && onJumpTo?.(message.replyTo.messageId)}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && message.replyTo) {
                  e.preventDefault();
                  onJumpTo?.(message.replyTo.messageId);
                }
              }}
            >
              <div style={{ fontWeight: 600 }}>{message.replyTo.senderName}</div>
              <div
                style={{
                  opacity: 0.85,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: 260,
                }}
              >
                {message.replyTo.snippet}
              </div>
            </div>
          )}

          {/* Attachments */}
          {message.attachments && message.attachments.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 6 }}>
              {message.attachments.map((att) =>
                backendMode === 'api' ? (
                  <ApiAttachment key={att.id} attachment={att} isOwn={isOwn} />
                ) : att.kind === 'image' && safeImageSrc(att.previewUrl) ? (
                  <img
                    key={att.id}
                    src={safeImageSrc(att.previewUrl)}
                    alt={att.name}
                    loading="lazy"
                    decoding="async"
                    style={{
                      maxWidth: 'min(280px, 100%)',
                      maxHeight: 220,
                      borderRadius: 'var(--sh-radius-sm)',
                      objectFit: 'cover',
                    }}
                  />
                ) : (
                  <div
                    key={att.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 10px',
                      borderRadius: 'var(--sh-radius-xs)',
                      backgroundColor: isOwn
                        ? 'rgba(255,255,255,0.16)'
                        : 'var(--sh-bg-subtle)',
                    }}
                  >
                    <FileText size={18} />
                    <div style={{ minWidth: 0 }} title="نسخه آزمایشی: محتوای فایل ذخیره نمی‌شود و فقط نام و حجم ثبت می‌شود">
                      <div
                        className="ltr-inline"
                        style={{
                          fontSize: '12px',
                          fontWeight: 600,
                          maxWidth: 200,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {att.name}
                      </div>
                      <div style={{ fontSize: '11px', opacity: 0.8 }}>
                        {formatFileSize(att.sizeBytes)} · نمایشی (Mock)
                      </div>
                    </div>
                  </div>
                ),
              )}
            </div>
          )}

          {/* Message Body */}
          {message.text && (
            <div className="bidi-auto" style={{ fontSize: 'var(--sh-text-sm)', whiteSpace: 'pre-wrap' }}>
              {message.text}
            </div>
          )}

          {/* Poll */}
          {message.poll && (() => { const poll = message.poll; return (
            <div className="sh-poll">
              <strong style={{ fontSize: 'var(--sh-text-xs)' }}>{poll.question}</strong>
              {poll.options.map((opt) => {
                const voted = opt.voterIds.includes(currentUserId);
                const pct =
                  totalVotes > 0 ? Math.round((opt.voterIds.length / totalVotes) * 100) : 0;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    className={`sh-poll__option ${voted ? 'sh-poll__option--voted' : ''}`}
                    aria-pressed={voted}
                    disabled={poll.isClosed}
                    onClick={() => onVotePoll(message.id, opt.id)}
                  >
                    <span className="sh-poll__bar" style={{ width: `${pct}%` }} />
                    <span style={{ position: 'relative' }}>{opt.text}</span>
                    <span style={{ position: 'relative', fontSize: '11px', color: 'var(--sh-text-muted)' }}>
                      {toPersianDigits(pct)}٪
                    </span>
                  </button>
                );
              })}
              <span style={{ fontSize: '11px', color: 'var(--sh-text-muted)' }}>
                مجموع آرا: {toPersianDigits(totalVotes)}
              </span>
            </div>
          ); })()}

          {/* Footer Meta + Context Menu Trigger */}
          <div className="sh-msg-meta">
            {message.isPinned && <Pin size={11} />}
            {message.editedAt && <span>ویرایش‌شده</span>}
            {typeof message.viewCount === 'number' && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                <Eye size={11} />
                {toPersianDigits(message.viewCount)}
              </span>
            )}
            <span>{formatTimeFa(message.createdAt)}</span>
            {isOwn && !message.isSystemEvent && conversationType !== 'channel' && (() => {
              const tick = tickStateOf(message);
              const readers = (message.readBy ?? []).map((id) => memberNames?.[id]).filter(Boolean) as string[];
              const label =
                tick === 'read'
                  ? conversationType === 'direct' || readers.length === 0
                    ? 'خوانده شد'
                    : `خوانده‌شده توسط ${readers.join('، ')}`
                  : tick === 'delivered'
                    ? 'تحویل داده شد'
                    : 'ارسال شد';
              return (
                <span
                  title={label}
                  aria-label={label}
                  data-tick={tick}
                  style={{ display: 'inline-flex', opacity: tick === 'read' ? 1 : 0.7, color: tick === 'read' ? '#7dd3fc' : undefined }}
                >
                  {tick === 'sent' ? <Check size={13} /> : <CheckCheck size={13} />}
                </span>
              );
            })()}

            <div className="sh-dropdown" ref={menuRef}>
              <button
                type="button"
                className="sh-msg-menu-btn"
                onClick={() => setMenuOpen((o) => !o)}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-label="گزینه‌های پیام"
                style={{
                  color: 'inherit',
                  opacity: 0.85,
                  display: 'inline-flex',
                  padding: 2,
                }}
              >
                <MoreVertical size={13} />
              </button>

              {menuOpen && (
                <div
                  className="sh-dropdown__menu"
                  role="menu"
                  style={{
                    insetInlineEnd: isOwn ? 0 : 'auto',
                    insetInlineStart: isOwn ? 'auto' : 0,
                  }}
                >
                  {conversationType !== 'channel' && (
                    <button
                      type="button"
                      className="sh-dropdown__item"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onReply(message);
                      }}
                    >
                      <Reply size={14} />
                      پاسخ دادن
                    </button>
                  )}

                  {canEdit && (
                    <button
                      type="button"
                      className="sh-dropdown__item"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onEdit(message);
                      }}
                    >
                      <Edit3 size={14} />
                      ویرایش پیام
                    </button>
                  )}

                  {canPin && (
                    <button
                      type="button"
                      className="sh-dropdown__item"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onTogglePin(message);
                      }}
                    >
                      <Pin size={14} />
                      {message.isPinned ? 'برداشتن سنجاق' : 'سنجاق کردن پیام'}
                    </button>
                  )}

                  {canDelete && (
                    <button
                      type="button"
                      className="sh-dropdown__item sh-dropdown__item--danger"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onDelete(message);
                      }}
                    >
                      <Trash2 size={14} />
                      حذف پیام
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  },
);

MessageBubble.displayName = 'MessageBubble';
