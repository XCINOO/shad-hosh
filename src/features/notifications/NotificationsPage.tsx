import { useSwipeTabs } from '@/hooks/useSwipeTabs';
import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Megaphone, MessageCircle, Settings, ShieldCheck, Info, GraduationCap } from 'lucide-react';
import { useMessaging } from '@/app/providers/MessagingProvider';
import { EmptyState } from '@/components/common/EmptyState';
import { MockBadge } from '@/components/common/MockNotice';
import { ROUTES } from '@/config/app.config';
import type { NotificationItem } from '@/types/messaging.types';
import { formatDateFa, formatTimeFa, toPersianDigits } from '@/utils/format';

const KIND_ICON: Record<NotificationItem['kind'], React.ComponentType<{ size?: number }>> = {
  message: MessageCircle,
  announcement: Megaphone,
  role: ShieldCheck,
  system: Info,
  education: GraduationCap,
};

export const NotificationsPage: React.FC = () => {
  const { notifications, markNotificationRead, markAllNotificationsRead } = useMessaging();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const unreadCount = useMemo(() => notifications.filter((n) => !n.isRead).length, [notifications]);
  const visible = filter === 'unread' ? notifications.filter((n) => !n.isRead) : notifications;

  const swipe = useSwipeTabs(['all', 'unread'] as const, filter, setFilter);

  return (
    <div {...swipe} style={{ flex: 1, overflowY: 'auto', padding: 'clamp(16px, 3vw, 28px)' }}>
      <div style={{ maxWidth: 760, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 'var(--sh-text-xl)', display: 'flex', alignItems: 'center', gap: 8 }}>
              اعلان‌ها <MockBadge label="فقط درون‌برنامه‌ای" />
            </h1>
            <p style={{ margin: '4px 0 0', fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-muted)' }}>
              {unreadCount > 0 ? `${toPersianDigits(unreadCount)} اعلان خوانده‌نشده` : 'همه اعلان‌ها خوانده شده‌اند'}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="sh-btn sh-btn--secondary sh-btn--sm" onClick={markAllNotificationsRead} disabled={unreadCount === 0}>
              <CheckCheck size={15} />
              علامت‌گذاری همه به‌عنوان خوانده‌شده
            </button>
            <Link to={`${ROUTES.SETTINGS}?tab=notifications`} className="sh-btn sh-btn--ghost sh-btn--sm">
              <Settings size={15} />
              تنظیمات اعلان
            </Link>
          </div>
        </div>

        <div className="sci-tabs" role="tablist" aria-label="فیلتر اعلان‌ها">
          {(['all', 'unread'] as const).map((f) => (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={filter === f}
              className={`sh-btn sh-btn--sm ${filter === f ? 'sh-btn--primary' : 'sh-btn--secondary'}`}
              onClick={() => setFilter(f)}
            >
              {f === 'all' ? 'همه' : 'خوانده‌نشده'}
            </button>
          ))}
        </div>

        {visible.length === 0 ? (
          <div className="sh-card">
            <EmptyState
              icon={Bell}
              title={filter === 'unread' ? 'اعلان خوانده‌نشده‌ای ندارید' : 'اعلانی وجود ندارد'}
              description="پیام‌های جدید، اطلاعیه‌های کانال و وضعیت درخواست نقش شما اینجا نمایش داده می‌شود."
            />
          </div>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {visible.map((n) => {
              const Icon = KIND_ICON[n.kind];
              return (
                <li key={n.id}>
                  <button
                    type="button"
                    className="sh-card"
                    onClick={() => {
                      markNotificationRead(n.id);
                      if (n.targetRoute) navigate(n.targetRoute);
                    }}
                    style={{
                      width: '100%',
                      textAlign: 'start',
                      padding: 12,
                      display: 'flex',
                      gap: 12,
                      alignItems: 'flex-start',
                      backgroundColor: n.isRead ? undefined : 'var(--sh-bg-active)',
                    }}
                  >
                    <span style={{ color: 'var(--sh-brand-600)', marginTop: 2 }}><Icon size={18} /></span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                        <strong style={{ fontSize: 'var(--sh-text-sm)' }}>{n.title}</strong>
                        <span style={{ fontSize: '11px', color: 'var(--sh-text-muted)', whiteSpace: 'nowrap' }}>
                          {formatDateFa(n.createdAt)} — {formatTimeFa(n.createdAt)}
                        </span>
                      </span>
                      <span style={{ display: 'block', fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-secondary)', marginTop: 2 }}>
                        {n.body}
                      </span>
                    </span>
                    {!n.isRead && <span className="sh-badge sh-badge--brand" aria-label="خوانده‌نشده">جدید</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};
