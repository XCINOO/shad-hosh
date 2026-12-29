import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, Bot, Brain, RotateCcw, Send } from 'lucide-react';
import { useAIAssistant } from '@/app/providers/AIAssistantProvider';
import { AIMemoryDialog } from './AIMemoryDialog';
import { Avatar } from '@/components/common/Avatar';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { ModalDialog } from '@/components/dialogs/ModalDialog';
import { formatTimeFa, toPersianDigits } from '@/utils/format';
import type { AIChatMessage, AIForwardedMessage } from '@/services/ai/types';

/** Route/search id that opens the native «معلم هوشمند» thread inside the messenger. */
export const AI_THREAD_ID = 'ai-teacher';
const AI_NAME = 'معلم هوشمند';
const AI_COLOR = '#0e7490';
const SUGGESTIONS = ['کمک', 'تکالیف من را بگو', 'نمراتم', 'آزمون‌های پیش‌رو'];

interface AIThreadProps {
  onBack?: () => void;
}

function ForwardedCard({ msg }: { msg: AIChatMessage }) {
  if (!msg.forwarded?.length) return null;
  return (
    <div
      style={{
        marginBottom: 6,
        padding: '6px 8px',
        borderRadius: 'var(--sh-radius-xs)',
        backgroundColor: 'rgba(255,255,255,0.14)',
        borderInlineStart: '3px solid rgba(255,255,255,0.5)',
        fontSize: 'var(--sh-text-xs)',
      }}
    >
      <div style={{ fontWeight: 600, marginBottom: 2 }}>
        {toPersianDigits(msg.forwarded.length)} پیام فورواردشده
      </div>
      {msg.forwarded.slice(0, 3).map((f: AIForwardedMessage) => (
        <div key={f.messageId} style={{ opacity: 0.9, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {f.senderName}: {f.text}
        </div>
      ))}
      {msg.forwarded.length > 3 && <div style={{ opacity: 0.75 }}>…</div>}
    </div>
  );
}

export const AIThread: React.FC<AIThreadProps> = ({ onBack }) => {
  const { conversation, isThinking, lastError, sendMessage, consumePendingForward, resetConversation, retryLast } =
    useAIAssistant();
  const [draft, setDraft] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const consumedRef = useRef(false);

  const messages = conversation?.messages ?? [];

  // Consume a staged forward-to-AI payload exactly once, then auto-send it.
  useEffect(() => {
    if (consumedRef.current) return;
    consumedRef.current = true;
    const pending = consumePendingForward();
    if (pending) {
      const text = pending.note?.trim() || 'این پیام‌های فورواردشده را بررسی کن';
      void sendMessage(text, pending.messages, pending.focusConversationId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Follow the tail of the conversation.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight });
  }, [messages.length, isThinking]);

  const handleSend = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault();
      const text = draft.trim();
      if (!text || isThinking) return;
      setDraft('');
      await sendMessage(text);
    },
    [draft, isThinking, sendMessage],
  );

  const handleSuggestion = useCallback(
    (s: string) => {
      if (!isThinking) void sendMessage(s);
    },
    [isThinking, sendMessage],
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, height: '100%' }}>
      {/* Header */}
      <header className="sh-thread-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          {onBack && (
            <button
              type="button"
              className="sh-icon-btn sh-thread-header__back"
              onClick={onBack}
              aria-label="بازگشت به لیست"
            >
              <ArrowRight size={20} />
            </button>
          )}
          <button
            type="button"
            className="sh-thread-header__profile"
            onClick={() => setProfileOpen(true)}
            aria-label={`مشاهده پروفایل ${AI_NAME}`}
          >
          <div style={{ position: 'relative' }}>
            <Avatar name={AI_NAME} color={AI_COLOR} size={40} />
            <span
              aria-hidden
              style={{
                position: 'absolute',
                bottom: -2,
                insetInlineEnd: -2,
                width: 18,
                height: 18,
                borderRadius: '50%',
                background: 'var(--sh-bg-surface, #fff)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Bot size={13} color={AI_COLOR} />
            </span>
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 'var(--sh-text-sm)', display: 'flex', alignItems: 'center', gap: 6 }}>
              {AI_NAME}
              <span
                className="sh-badge"
                style={{ fontSize: 10, background: 'rgba(14,116,144,0.12)', color: AI_COLOR }}
              >
                AI
              </span>
            </div>
            <div style={{ fontSize: '11.5px', color: 'var(--sh-text-muted)' }}>دستیار هوشمند آموزشی</div>
          </div>
          </button>
          <ModalDialog
            isOpen={profileOpen}
            onClose={() => setProfileOpen(false)}
            title="پروفایل"
            footer={<button type="button" className="sh-btn sh-btn--secondary" onClick={() => setProfileOpen(false)}>بستن</button>}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', textAlign: 'center' }}>
              <Avatar name={AI_NAME} color={AI_COLOR} size={84} />
              <div>
                <h3 style={{ margin: 0 }}>{AI_NAME}</h3>
                <span className="sh-badge" style={{ fontSize: 10, background: 'rgba(14,116,144,0.12)', color: AI_COLOR }}>AI</span>
              </div>
              <p style={{ margin: 0, fontSize: 'var(--sh-text-sm)', color: 'var(--sh-text-secondary)' }}>
                حساب هوش مصنوعی شاد هوش، دستیار هوشمند آموزشی. این حساب کاربر انسانی نیست؛ پاسخ‌ها خودکار تولید می‌شوند و فقط بر پایه داده‌هایی که شما مجاز به دیدن آن‌ها هستید ساخته می‌شوند.
              </p>
            </div>
          </ModalDialog>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button
            type="button"
            className="sh-icon-btn"
            onClick={() => setMemoryOpen(true)}
            aria-label="حافظه‌ی معلم هوشمند"
            title="مشاهده و مدیریت حافظه"
          >
            <Brain size={18} />
          </button>
          <button
            type="button"
            className="sh-icon-btn"
            onClick={() => setConfirmReset(true)}
            aria-label="گفتگوی جدید"
            title="پاک کردن تاریخچه و شروع گفتگوی جدید"
          >
            <RotateCcw size={18} />
          </button>
        </div>
      </header>

      {/* Messages */}
      <div className="sh-thread-messages" ref={scrollRef}>
        {messages.length === 0 && !isThinking ? (
          <div style={{ margin: 'auto', textAlign: 'center', padding: 24, maxWidth: 420 }}>
            <Bot size={40} color={AI_COLOR} style={{ marginBottom: 10 }} />
            <div style={{ fontWeight: 600, marginBottom: 6 }}>به {AI_NAME} خوش آمدی</div>
            <div style={{ fontSize: 'var(--sh-text-sm)', color: 'var(--sh-text-muted)', marginBottom: 16, lineHeight: 1.9 }}>
              می‌توانی درباره‌ی تکالیف، نمرات، آزمون‌ها و برنامه‌ی درسی‌ات بپرسی، یا پیام‌های
              گفت‌وگوها را برایم فوروارد کنی تا خلاصه یا تحلیلشان کنم.
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  className="sh-btn sh-btn--secondary sh-btn--sm"
                  onClick={() => handleSuggestion(s)}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isOwn = msg.role === 'user';
            return (
              <div key={msg.id} className={`sh-msg-row ${isOwn ? 'sh-msg-row--own' : ''}`}>
                <div
                  className="sh-msg-bubble"
                  style={isOwn ? undefined : { backgroundColor: 'var(--sh-bg-surface, #fff)', color: 'var(--sh-text-primary)' }}
                >
                  {!isOwn && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                      <Bot size={13} color={AI_COLOR} />
                      <strong style={{ fontSize: '12px', color: AI_COLOR }}>{AI_NAME}</strong>
                    </div>
                  )}
                  {isOwn && <ForwardedCard msg={msg} />}
                  {msg.text && (
                    <div className="bidi-auto" style={{ fontSize: 'var(--sh-text-sm)', whiteSpace: 'pre-wrap' }}>
                      {msg.text}
                    </div>
                  )}
                  <div className="sh-msg-meta">
                    <span>{formatTimeFa(msg.createdAt)}</span>
                  </div>
                </div>
              </div>
            );
          })
        )}

        {isThinking && (
          <div className="sh-msg-row">
            <div className="sh-msg-bubble sh-ai-typing" aria-label="در حال نوشتن">
              <span /><span /><span />
            </div>
          </div>
        )}
        <div aria-hidden="true" />
      </div>

      {lastError && (
        <div
          className="sh-thread-banner"
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}
          role="alert"
        >
          <span style={{ fontSize: 'var(--sh-text-xs)', color: 'var(--sh-danger-text, #b91c1c)' }}>
            {lastError}
          </span>
          <button type="button" className="sh-btn sh-btn--secondary sh-btn--sm" onClick={() => void retryLast()}>
            تلاش مجدد
          </button>
        </div>
      )}

      {/* Composer */}
      <form className="sh-composer-wrap" onSubmit={handleSend}>
        <div className="sh-composer">
          <textarea
            ref={inputRef}
            rows={1}
            className="sh-composer__input"
            aria-label="پیام به معلم هوشمند"
            maxLength={4000}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder="سؤالت را از معلم هوشمند بپرس..."
          />
          <button
            type="submit"
            className="sh-btn sh-btn--primary"
            style={{ minWidth: 44, padding: '0 12px' }}
            disabled={!draft.trim() || isThinking}
            aria-label="ارسال پیام"
          >
            <Send size={17} />
          </button>
        </div>
      </form>

      <ConfirmDialog
        isOpen={confirmReset}
        title="گفتگوی جدید"
        description="تاریخچه‌ی گفتگوی فعلی با معلم هوشمند پاک می‌شود. ادامه می‌دهی؟"
        confirmLabel="پاک کردن"
        cancelLabel="انصراف"
        onConfirm={() => {
          resetConversation();
          setConfirmReset(false);
        }}
        onCancel={() => setConfirmReset(false)}
      />
      <AIMemoryDialog isOpen={memoryOpen} onClose={() => setMemoryOpen(false)} />
    </div>
  );
};
