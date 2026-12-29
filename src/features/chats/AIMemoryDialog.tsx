import React, { useCallback, useEffect, useState } from 'react';
import { Brain, Trash2 } from 'lucide-react';
import { useAuth } from '@/app/providers/AuthProvider';
import { ModalDialog } from '@/components/dialogs/ModalDialog';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { memoryBackend } from '@/services/ai/memory';
import type { AIMemory, AIMemoryType } from '@/services/ai/memory';
import { formatDateFa, toPersianDigits } from '@/utils/format';

const TYPE_LABEL: Record<AIMemoryType, string> = {
  personal: 'شخصی',
  educational: 'آموزشی',
  conversational: 'گفت‌وگویی',
  system: 'سیستمی',
};

interface AIMemoryDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

/** Memory controls: view, delete individual, clear all — always own scope only. */
export const AIMemoryDialog: React.FC<AIMemoryDialogProps> = ({ isOpen, onClose }) => {
  const { user } = useAuth();
  const [memories, setMemories] = useState<AIMemory[]>([]);
  const [loading, setLoading] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const reload = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      setMemories(await memoryBackend(user.id).list());
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (isOpen) void reload();
  }, [isOpen, reload]);

  const handleDelete = async (id: string) => {
    if (!user) return;
    await memoryBackend(user.id).remove(id);
    await reload();
  };

  const handleClear = async () => {
    if (!user) return;
    await memoryBackend(user.id).clear();
    setConfirmClear(false);
    await reload();
  };

  return (
    <>
      <ModalDialog
        isOpen={isOpen}
        onClose={onClose}
        title="حافظه‌ی معلم هوشمند"
        footer={
          <>
            <button type="button" className="sh-btn sh-btn--secondary" onClick={onClose}>
              بستن
            </button>
            {memories.length > 0 && (
              <button type="button" className="sh-btn sh-btn--danger" onClick={() => setConfirmClear(true)}>
                پاک کردن همه
              </button>
            )}
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 420, overflowY: 'auto' }}>
          {loading ? (
            <p className="edu-meta" style={{ margin: 0 }}>در حال بارگذاری...</p>
          ) : memories.length === 0 ? (
            <p className="edu-meta" style={{ margin: 0 }}>
              هنوز حافظه‌ای ذخیره نشده. وقتی ترجیح، هدف یا سابقه‌ی درسی‌ات را به معلم هوشمند بگویی، اینجا می‌توانی آن‌ها را ببینی و مدیریت کنی.
            </p>
          ) : (
            memories.map((m) => (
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
                <Brain size={15} color="var(--sh-brand-600)" style={{ flexShrink: 0, marginTop: 2 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 2 }}>
                    <span className="sh-badge sh-badge--neutral">{TYPE_LABEL[m.memoryType]}</span>
                    <span className="edu-meta">{m.category}</span>
                  </div>
                  <div className="bidi-auto" style={{ fontSize: 'var(--sh-text-sm)', whiteSpace: 'pre-wrap' }}>
                    {m.content}
                  </div>
                  <div className="edu-meta" style={{ marginTop: 2 }}>
                    {formatDateFa(m.updatedAt)} • اهمیت {toPersianDigits(m.importance)}/۵
                  </div>
                </div>
                <button
                  type="button"
                  className="sh-icon-btn"
                  aria-label="حذف حافظه"
                  onClick={() => void handleDelete(m.id)}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))
          )}
        </div>
      </ModalDialog>

      <ConfirmDialog
        isOpen={confirmClear}
        title="پاک کردن حافظه"
        description={`همه‌ی ${toPersianDigits(memories.length)} حافظه‌ی ذخیره‌شده پاک می‌شود. ادامه می‌دهی؟`}
        confirmLabel="پاک کردن همه"
        onConfirm={() => void handleClear()}
        onCancel={() => setConfirmClear(false)}
      />
    </>
  );
};
