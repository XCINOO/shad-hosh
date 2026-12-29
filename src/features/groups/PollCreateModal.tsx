import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { ModalDialog } from '@/components/dialogs/ModalDialog';
import type { MessagePoll } from '@/types/messaging.types';

interface PollCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (poll: MessagePoll) => void;
}

export const PollCreateModal: React.FC<PollCreateModalProps> = ({
  isOpen,
  onClose,
  onCreate,
}) => {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [allowMultiple, setAllowMultiple] = useState(false);

  const handleAddOption = () => {
    if (options.length >= 6) return;
    setOptions((prev) => [...prev, '']);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = options.map((o) => o.trim()).filter(Boolean);
    if (!question.trim() || cleaned.length < 2) return;

    onCreate({
      id: `poll-${Date.now()}`,
      question: question.trim(),
      allowMultiple,
      isClosed: false,
      options: cleaned.map((text, idx) => ({
        id: `opt-${Date.now()}-${idx}`,
        text,
        voterIds: [],
      })),
    });

    setQuestion('');
    setOptions(['', '']);
    setAllowMultiple(false);
    onClose();
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      title="ایجاد نظرسنجی در گروه"
      footer={
        <>
          <button type="button" className="sh-btn sh-btn--secondary" onClick={onClose}>
            انصراف
          </button>
          <button
            type="submit"
            form="sh-poll-form"
            className="sh-btn sh-btn--primary"
            disabled={!question.trim() || options.filter((o) => o.trim()).length < 2}
          >
            انتشار نظرسنجی
          </button>
        </>
      }
    >
      <form
        id="sh-poll-form"
        onSubmit={handleSubmit}
        style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
      >
        <div className="sh-field">
          <label className="sh-field__label" htmlFor="poll-q">
            پرسش نظرسنجی
          </label>
          <input
            id="poll-q"
            className="sh-input"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="مثال: بهترین زمان برگزاری جلسه چه روزی است؟"
            required
          />
        </div>

        <div className="sh-field">
          <span className="sh-field__label">گزینه‌ها (حداقل ۲ گزینه)</span>
          {options.map((opt, idx) => (
            <div key={idx} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input
                className="sh-input"
                value={opt}
                onChange={(e) =>
                  setOptions((prev) => prev.map((item, i) => (i === idx ? e.target.value : item)))
                }
                placeholder={`گزینه ${idx + 1}`}
              />
              {options.length > 2 && (
                <button
                  type="button"
                  className="sh-icon-btn"
                  onClick={() => setOptions((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label="حذف گزینه"
                >
                  <Trash2 size={15} />
                </button>
              )}
            </div>
          ))}
          {options.length < 6 && (
            <button
              type="button"
              className="sh-btn sh-btn--ghost sh-btn--sm"
              style={{ alignSelf: 'flex-start' }}
              onClick={handleAddOption}
            >
              <Plus size={15} />
              افزودن گزینه
            </button>
          )}
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--sh-text-sm)' }}>
          <input
            type="checkbox"
            checked={allowMultiple}
            onChange={(e) => setAllowMultiple(e.target.checked)}
          />
          امکان انتخاب چند گزینه
        </label>
      </form>
    </ModalDialog>
  );
};
