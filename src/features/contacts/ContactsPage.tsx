import { schoolLabel } from '@/utils/schoolLabel';
import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageSquarePlus, Search, UserRound, Users } from 'lucide-react';
import { useAuth } from '@/app/providers/AuthProvider';
import { useMessaging } from '@/app/providers/MessagingProvider';
import { useToast } from '@/app/providers/ToastProvider';
import { Avatar } from '@/components/common/Avatar';
import { EmptyState } from '@/components/common/EmptyState';
import { RoleBadge } from '@/components/common/RoleBadge';
import { ROUTES } from '@/config/app.config';
import { UserProfileDialog } from '@/features/profile/UserProfileDialog';
import type { UserProfile, UserRole } from '@/types/user.types';
import { normalizeSearch } from '@/utils/format';

export const ContactsPage: React.FC = () => {
  const { user } = useAuth();
  const { schoolUsers, startDirectConversation } = useMessaging();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [viewing, setViewing] = useState<UserProfile | null>(null);

  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');

  const contacts = useMemo(() => {
    return schoolUsers.filter((u) => {
      if (u.id === user?.id) return false;
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      const q = normalizeSearch(query);
      if (!q) return true;
      return (
        normalizeSearch(u.displayName).includes(q) ||
        normalizeSearch(u.username).includes(q) ||
        normalizeSearch(u.subject ?? '').includes(q) ||
        normalizeSearch(u.className ?? '').includes(q)
      );
    });
  }, [schoolUsers, user?.id, roleFilter, query]);

  const handleOpenDirect = async (peer: UserProfile) => {
    try {
      const conv = await startDirectConversation(peer);
      setViewing(null);
      navigate(`${ROUTES.CHATS}?id=${conv.id}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'شروع گفتگو ممکن نشد.', 'danger');
    }
  };

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: 'clamp(16px, 3vw, 28px)' }}>
      <div style={{ maxWidth: 920, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 'var(--sh-text-xl)' }}>مخاطبین مدرسه</h1>
            <p style={{ margin: '4px 0 0', fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-muted)' }}>
              {schoolLabel(user, user?.schoolName)}
            </p>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <div className="sh-input-wrap" style={{ minWidth: 220 }}>
              <span className="sh-input-icon">
                <Search size={15} />
              </span>
              <input
                className="sh-input sh-input--with-icon"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="جستجوی نام، درس یا کلاس..."
              />
            </div>

            <select
              className="sh-select"
              style={{ width: 'auto' }}
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'all' | UserRole)}
              aria-label="فیلتر نقش"
            >
              <option value="all">همه نقش‌ها</option>
              <option value="principal">مدیر مدرسه</option>
              <option value="education_deputy">معاون آموزشی</option>
              <option value="student_affairs_deputy">معاون امور دانش‌آموزی</option>
              <option value="teacher">دبیران</option>
              <option value="student">دانش‌آموزان</option>
            </select>
          </div>
        </div>

        {contacts.length === 0 ? (
          <div className="sh-card">
            <EmptyState
              icon={Users}
              title="مخاطبی یافت نشد"
              description="عبارت جستجو یا فیلتر نقش را تغییر دهید."
            />
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))', gap: 12 }}>
            {contacts.map((person) => (
              <article
                key={person.id}
                className="sh-card"
                style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <Avatar
                    name={person.displayName}
                    color={person.avatarColor}
                    isOnline={person.privacy.showOnlineStatus && person.isOnline}
                  />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: 'var(--sh-text-sm)' }}>
                      {person.displayName}
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--sh-text-muted)' }}>
                      <span className="ltr-inline">@{person.username}</span>
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                  <RoleBadge role={person.role} status={person.roleStatus} compact />
                  {person.privacy.showClassInfo && (person.subject || person.className) && (
                    <span className="sh-badge sh-badge--neutral">
                      {person.subject || `${person.gradeLevel} - ${person.className}`}
                    </span>
                  )}
                </div>

                <p style={{ margin: 0, fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-secondary)', flex: 1 }}>
                  {person.bio}
                </p>

                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="sh-btn sh-btn--secondary sh-btn--sm"
                    style={{ flex: 1 }}
                    onClick={() => void handleOpenDirect(person)}
                  >
                    <MessageSquarePlus size={15} />
                    پیام مستقیم
                  </button>
                  <button
                    type="button"
                    className="sh-btn sh-btn--ghost sh-btn--sm"
                    onClick={() => setViewing(person)}
                    aria-label={`مشاهده پروفایل ${person.displayName}`}
                  >
                    <UserRound size={15} />
                    پروفایل
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
      <UserProfileDialog person={viewing} onClose={() => setViewing(null)} onMessage={(p) => void handleOpenDirect(p)} />
    </div>
  );
};
