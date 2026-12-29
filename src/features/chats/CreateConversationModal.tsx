import React, { useState } from 'react';
import { ModalDialog } from '@/components/dialogs/ModalDialog';
import { useAuth } from '@/app/providers/AuthProvider';
import { useMessaging, type NewConversationInput } from '@/app/providers/MessagingProvider';
import { getCreatableCategories } from '@/permissions/permissionChecker';
import type { ChannelCategory, GroupCategory } from '@/types/messaging.types';

const LABELS: Record<GroupCategory | ChannelCategory, string> = {
  class: 'کلاس',
  subject: 'درس',
  teachers: 'دبیران',
  community: 'گروه دانش‌آموزی',
  school_announcements: 'اطلاعیه‌های مدرسه',
  academic_announcements: 'اطلاعیه‌های آموزشی',
  exam_schedules: 'امتحانات',
  student_affairs: 'امور پرورشی',
  school_news: 'اخبار مدرسه',
};

interface Props {
  type: 'group' | 'channel';
  onClose: () => void;
  onCreated: (id: string) => void;
}

export const CreateConversationModal: React.FC<Props> = ({ type, onClose, onCreated }) => {
  const { user } = useAuth();
  const { createConversation } = useMessaging();
  const categories = getCreatableCategories(user, type) as (GroupCategory | ChannelCategory)[];
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(categories[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const noun = type === 'group' ? 'گروه' : 'کانال';

  const submit = async () => {
    if (!title.trim() || !category || busy) return;
    setBusy(true);
    const base = { title: title.trim(), description: description.trim() };
    const input: NewConversationInput =
      type === 'group'
        ? { ...base, type, groupCategory: category as GroupCategory }
        : { ...base, type, channelCategory: category as ChannelCategory };
    try {
      onCreated((await createConversation(input)).id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطا در ایجاد');
      setBusy(false);
    }
  };

  return (
    <ModalDialog
      isOpen
      onClose={onClose}
      title={`${noun} جدید`}
      footer={
        <button
          type="button"
          className="sh-btn sh-btn--primary"
          disabled={!title.trim() || busy}
          onClick={submit}
        >
          ایجاد {noun}
        </button>
      }
    >
      <div style={{ display: 'grid', gap: 12 }}>
        <input
          className="sh-input"
          aria-label={`نام ${noun}`}
          placeholder={`نام ${noun}`}
          maxLength={60}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <input
          className="sh-input"
          aria-label="توضیحات"
          placeholder="توضیحات (اختیاری)"
          maxLength={200}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        <select
          className="sh-input"
          aria-label="دسته‌بندی"
          value={category}
          onChange={(e) => setCategory(e.target.value as GroupCategory | ChannelCategory)}
        >
          {categories.map((c) => (
            <option key={c} value={c}>
              {LABELS[c]}
            </option>
          ))}
        </select>
        {error && <p role="alert">{error}</p>}
      </div>
    </ModalDialog>
  );
};
