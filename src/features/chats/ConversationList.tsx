import React from 'react';
import { BellOff, Lock, MessageSquarePlus, Search } from 'lucide-react';
import { Avatar } from '@/components/common/Avatar';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadingState } from '@/components/common/LoadingState';
import type { Conversation, ConversationType } from '@/types/messaging.types';
import { formatTimeFa, toPersianDigits } from '@/utils/format';

interface ConversationListProps {
  title: string;
  mode: ConversationType;
  conversations: Conversation[];
  selectedId?: string;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSelect: (id: string) => void;
  isLoading: boolean;
  isHiddenOnMobile: boolean;
  onNewAction?: () => void;
  /** Optional pinned content rendered above the list (e.g. the AI teacher entry). */
  pinnedTop?: React.ReactNode;
}

const CATEGORY_LABEL_FA: Record<string, string> = {
  class: 'کلاس',
  subject: 'درسی',
  teachers: 'دبیران',
  community: 'انجمن',
  school_announcements: 'اطلاع‌رسانی مدرسه',
  academic_announcements: 'آموزشی',
  exam_schedules: 'امتحانات',
  student_affairs: 'امور دانش‌آموزی',
  school_news: 'اخبار مدرسه',
};

export const ConversationList: React.FC<ConversationListProps> = React.memo(
  ({
    title,
    mode,
    conversations,
    selectedId,
    searchQuery,
    onSearchChange,
    onSelect,
    isLoading,
    isHiddenOnMobile,
    onNewAction,
    pinnedTop,
  }) => {
    return (
      <aside
        className={`sh-conv-pane ${isHiddenOnMobile ? 'sh-conv-pane--hidden-mobile' : ''}`}
        aria-label={title}
      >
        <div className="sh-conv-pane__header">
          <div className="sh-conv-pane__title-row">
            <h1 style={{ margin: 0, fontSize: 'var(--sh-text-lg)', fontWeight: 700 }}>{title}</h1>
            {onNewAction && (
              <button
                type="button"
                className="sh-btn sh-btn--ghost sh-btn--sm"
                onClick={onNewAction}
                title={mode === 'direct' ? 'گفتگوی جدید با مخاطبین' : mode === 'group' ? 'گروه جدید' : 'کانال جدید'}
              >
                <MessageSquarePlus size={16} />
                جدید
              </button>
            )}
          </div>

          <div className="sh-input-wrap">
            <span className="sh-input-icon">
              <Search size={15} />
            </span>
            <input
              className="sh-input sh-input--with-icon"
              style={{ minHeight: 38 }}
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={`جستجو در ${title}...`}
            />
          </div>
        </div>

        <div className="sh-conv-pane__list">
          {pinnedTop}
          {isLoading ? (
            <LoadingState rows={5} />
          ) : conversations.length === 0 ? (
            <EmptyState
              icon={Search}
              title="موردی یافت نشد"
              description="گفتگویی با این عنوان وجود ندارد."
            />
          ) : (
            conversations.map((conv) => {
              const isSelected = conv.id === selectedId;
              const categoryKey = conv.groupCategory ?? conv.channelCategory;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => onSelect(conv.id)}
                  className={`sh-conv-item ${isSelected ? 'sh-conv-item--active' : ''}`}
                >
                  <Avatar
                    name={conv.title}
                    color={conv.avatarColor}
                    imageUrl={conv.avatarUrl}
                    size={46}
                  />

                  <div className="sh-conv-item__body">
                    <div className="sh-conv-item__top">
                      <span className="sh-conv-item__title">{conv.title}</span>
                      <span className="sh-conv-item__time">{formatTimeFa(conv.lastMessageAt)}</span>
                    </div>

                    <div className="sh-conv-item__bottom">
                      <span className="sh-conv-item__preview">
                        {categoryKey ? `${CATEGORY_LABEL_FA[categoryKey] ?? ''} • ` : ''}
                        {conv.lastMessagePreview}
                      </span>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                        {conv.groupStatus && conv.groupStatus !== 'active' && (
                          <Lock size={13} color="var(--sh-warning-text)" />
                        )}
                        {conv.isMutedByMe && <BellOff size={13} color="var(--sh-text-muted)" />}
                        {conv.unreadCount > 0 && (
                          <span className="sh-badge sh-badge--brand">
                            {toPersianDigits(conv.unreadCount)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>
    );
  },
);

ConversationList.displayName = 'ConversationList';
