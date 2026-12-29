import { useAuth } from '@/app/providers/AuthProvider';
import { schoolLabel } from '@/utils/schoolLabel';
import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Megaphone, MessageCircle, MessageSquareText, Search, Users } from 'lucide-react';
import { useMessaging } from '@/app/providers/MessagingProvider';
import { useToast } from '@/app/providers/ToastProvider';
import { Avatar } from '@/components/common/Avatar';
import { EmptyState } from '@/components/common/EmptyState';
import { RoleBadge } from '@/components/common/RoleBadge';
import { ROUTES } from '@/config/app.config';
import { repositories } from '@/data/repositories';
import type { MessageSearchHit } from '@/data/repositories/interfaces';
import { UserProfileDialog } from '@/features/profile/UserProfileDialog';
import type { ConversationType } from '@/types/messaging.types';
import type { UserProfile } from '@/types/user.types';
import { excerptAround, formatDateFa, normalizeSearch } from '@/utils/format';

const resultRowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  padding: 10,
  borderRadius: 'var(--sh-radius-sm)',
  backgroundColor: 'var(--sh-bg-subtle)',
  textAlign: 'start',
  width: '100%',
};

export const SearchPage: React.FC = () => {
  const { user: viewer } = useAuth();
  const { conversations, schoolUsers, startDirectConversation } = useMessaging();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [hits, setHits] = useState<MessageSearchHit[]>([]);
  const [viewing, setViewing] = useState<UserProfile | null>(null);

  // Debounce: message search walks every conversation, so it must not run on each keystroke (low-end devices).
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(query), 250);
    return () => window.clearTimeout(t);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    if (normalizeSearch(debounced).length < 2) {
      setHits([]);
      return;
    }
    void repositories.messaging
      .searchMessages(debounced)
      .then((found) => !cancelled && setHits(found))
      .catch(() => !cancelled && setHits([]));
    return () => {
      cancelled = true;
    };
  }, [debounced]);

  const results = useMemo(() => {
    const q = normalizeSearch(debounced);
    if (!q) return { convs: [], users: [] };
    return {
      convs: conversations.filter(
        (c) => normalizeSearch(c.title).includes(q) || normalizeSearch(c.description).includes(q),
      ),
      users: schoolUsers.filter(
        (u) =>
          normalizeSearch(u.displayName).includes(q) ||
          normalizeSearch(u.username).includes(q) ||
          normalizeSearch(u.subject ?? '').includes(q) ||
          normalizeSearch(u.className ?? '').includes(q),
      ),
    };
  }, [debounced, conversations, schoolUsers]);

  const routeFor = (type: ConversationType) =>
    type === 'group' ? ROUTES.GROUPS : type === 'channel' ? ROUTES.CHANNELS : ROUTES.CHATS;
  const openConv = (type: ConversationType, id: string) => navigate(`${routeFor(type)}?id=${id}`);
  const convById = (id: string) => conversations.find((c) => c.id === id);

  const openDirect = async (u: UserProfile) => {
    try {
      const conv = await startDirectConversation(u);
      setViewing(null);
      navigate(`${ROUTES.CHATS}?id=${conv.id}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'شروع گفتگو ممکن نشد.', 'danger');
    }
  };

  const hasQuery = normalizeSearch(query).length > 0;
  const nothing = results.convs.length === 0 && results.users.length === 0 && hits.length === 0;

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: 'clamp(16px, 3vw, 28px)' }}>
      <div style={{ maxWidth: 820, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
        <h1 style={{ margin: 0, fontSize: 'var(--sh-text-xl)' }}>جستجوی سراسری در مدرسه</h1>

        <div className="sh-input-wrap">
          <span className="sh-input-icon">
            <Search size={18} />
          </span>
          <input
            type="search"
            className="sh-input sh-input--with-icon"
            style={{ minHeight: 48 }}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="نام گفتگو، گروه، کانال، دبیر، دانش‌آموز یا عبارت داخل پیام..."
            aria-label="جستجوی سراسری"
            autoFocus
          />
        </div>

        {!hasQuery ? (
          <div className="sh-card">
            <EmptyState
              icon={Search}
              title="جستجو در شاد هوش"
              description="عبارت مورد نظر خود را وارد کنید تا در گفتگوها، گروه‌ها، کانال‌ها، پیام‌ها و اعضای مدرسه جستجو شود."
            />
          </div>
        ) : nothing && debounced === query ? (
          <div className="sh-card">
            <EmptyState icon={Search} title="نتیجه‌ای یافت نشد" description={`هیچ موردی مطابق با «${query}» پیدا نشد.`} />
          </div>
        ) : (
          <div aria-live="polite" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {results.convs.length > 0 && (
              <section className="sh-card sh-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <h2 style={{ margin: 0, fontSize: 'var(--sh-text-sm)' }}>گفتگوها، گروه‌ها و کانال‌ها</h2>
                {results.convs.map((c) => (
                  <button key={c.id} type="button" onClick={() => openConv(c.type, c.id)} style={resultRowStyle}>
                    <Avatar name={c.title} color={c.avatarColor} imageUrl={c.avatarUrl} size={40} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 'var(--sh-text-sm)' }}>{c.title}</div>
                      <div style={{ fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-muted)' }}>{c.lastMessagePreview}</div>
                    </div>
                    <span className="sh-badge sh-badge--neutral">
                      {c.type === 'group' ? (
                        <><Users size={12} /> گروه</>
                      ) : c.type === 'channel' ? (
                        <><Megaphone size={12} /> کانال</>
                      ) : (
                        <><MessageCircle size={12} /> پیام مستقیم</>
                      )}
                    </span>
                  </button>
                ))}
              </section>
            )}

            {hits.length > 0 && (
              <section className="sh-card sh-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <h2 style={{ margin: 0, fontSize: 'var(--sh-text-sm)' }}>پیام‌ها</h2>
                {hits.map(({ conversationId, message }) => {
                  const conv = convById(conversationId);
                  if (!conv) return null;
                  return (
                    <button key={message.id} type="button" onClick={() => openConv(conv.type, conv.id)} style={resultRowStyle}>
                      <span style={{ color: 'var(--sh-brand-600)' }}><MessageSquareText size={20} /></span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="bidi-auto" style={{ fontSize: 'var(--sh-text-sm)' }}>
                          {excerptAround(message.text || message.poll?.question || '', debounced)}
                        </div>
                        <div style={{ fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-muted)' }}>
                          {conv.title} — {message.senderName} — {formatDateFa(message.createdAt)}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </section>
            )}

            {results.users.length > 0 && (
              <section className="sh-card sh-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <h2 style={{ margin: 0, fontSize: 'var(--sh-text-sm)' }}>کاربران مدرسه</h2>
                {results.users.map((u) => (
                  <button key={u.id} type="button" onClick={() => setViewing(u)} style={resultRowStyle}>
                    <Avatar name={u.displayName} color={u.avatarColor} imageUrl={u.avatarUrl} size={40} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 'var(--sh-text-sm)' }}>{u.displayName}</div>
                      <div style={{ fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-muted)' }}>
                        {u.subject || u.className || schoolLabel(viewer, u.schoolName)}
                      </div>
                    </div>
                    <RoleBadge role={u.role} status={u.roleStatus} compact />
                  </button>
                ))}
              </section>
            )}
          </div>
        )}
      </div>
      <UserProfileDialog person={viewing} onClose={() => setViewing(null)} onMessage={(p) => void openDirect(p)} />
    </div>
  );
};
