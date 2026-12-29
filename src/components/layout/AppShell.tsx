import { schoolLabel } from '@/utils/schoolLabel';
import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Bell,
  Menu,
  MessageCircle,
  Moon,
  Search,
  Settings,
  Shield,
  Sun,
  Users,
  Megaphone,
  Contact,
  GraduationCap,
  BarChart3,
  LogOut,
  X,
} from 'lucide-react';
import { useAuth } from '@/app/providers/AuthProvider';
import { useMessaging } from '@/app/providers/MessagingProvider';
import { useTheme } from '@/app/providers/ThemeProvider';
import { Avatar } from '@/components/common/Avatar';
import { BrandMark } from '@/components/common/BrandMark';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { LoadingState } from '@/components/common/LoadingState';
import { RoleBadge } from '@/components/common/RoleBadge';
import { ROUTES } from '@/config/app.config';
import { canAccessAdminSection } from '@/permissions/permissionChecker';
import { toPersianDigits } from '@/utils/format';
import './AppShell.css';

interface NavEntry {
  to: string;
  label: string;
  icon: React.ComponentType<{ size?: number }>;
  badge?: number;
}

export const AppShell: React.FC = () => {
  const { user, logout } = useAuth();
  const { conversations, notifications, markNotificationRead, markAllNotificationsRead, connectionStatus } = useMessaging();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifPanelRef = useRef<HTMLDivElement | null>(null);

  // Panels never outlive the page they were opened on (browser back/forward, notification links, ...).
  useEffect(() => {
    setNotifOpen(false);
    setDrawerOpen(false);
  }, [location.pathname]);

  // Escape closes the drawer / notifications; a click outside closes the notifications panel.
  useEffect(() => {
    if (!notifOpen && !drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setNotifOpen(false);
      setDrawerOpen(false);
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!notifOpen || !target) return;
      if (notifPanelRef.current?.contains(target) || target.closest('[data-notif-toggle]')) return;
      setNotifOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [notifOpen, drawerOpen]);

  const unreadByType = useMemo(() => {
    let direct = 0;
    let groups = 0;
    let channels = 0;
    for (const c of conversations) {
      if (c.type === 'direct') direct += c.unreadCount;
      if (c.type === 'group') groups += c.unreadCount;
      if (c.type === 'channel') channels += c.unreadCount;
    }
    return { direct, groups, channels };
  }, [conversations]);

  const unreadNotifications = notifications.filter((n) => !n.isRead).length;
  const bellLabel =
    unreadNotifications > 0
      ? `اعلان‌ها (${toPersianDigits(unreadNotifications)} خوانده‌نشده)`
      : 'اعلان‌ها';
  // Realtime link state (API mode). Mock mode reports 'offline' but needs no indicator.
  const showReconnectBadge = connectionStatus === 'reconnecting';

  const isInsideMobileConversation =
    (location.pathname === ROUTES.CHATS ||
      location.pathname === ROUTES.GROUPS ||
      location.pathname === ROUTES.CHANNELS) &&
    Boolean(searchParams.get('id'));

  const primaryNav: NavEntry[] = useMemo(() => {
    const base: NavEntry[] = [
      { to: ROUTES.CHATS, label: 'گفتگوها', icon: MessageCircle, badge: unreadByType.direct },
      { to: ROUTES.GROUPS, label: 'گروه‌ها', icon: Users, badge: unreadByType.groups },
      { to: ROUTES.CHANNELS, label: 'کانال‌ها', icon: Megaphone, badge: unreadByType.channels },
      { to: ROUTES.CONTACTS, label: 'مخاطبین', icon: Contact },
      { to: ROUTES.EDUCATION, label: 'آموزش', icon: GraduationCap },
      ...(user && (user.role === 'teacher' || ['principal', 'education_deputy', 'student_affairs_deputy'].includes(user.role))
        ? [{ to: ROUTES.ANALYTICS, label: 'تحلیل', icon: BarChart3 }]
        : []),
      { to: ROUTES.SEARCH, label: 'جستجو', icon: Search },
    ];
    if (canAccessAdminSection(user)) {
      base.push({ to: ROUTES.ADMIN, label: 'مدیریت', icon: Shield });
    }
    return base;
  }, [unreadByType, user]);

  const secondaryNav: NavEntry[] = [
    { to: ROUTES.SETTINGS, label: 'تنظیمات', icon: Settings },
  ];

  const mobileBottomNav: NavEntry[] = [
    { to: ROUTES.CHATS, label: 'گفتگوها', icon: MessageCircle, badge: unreadByType.direct },
    { to: ROUTES.GROUPS, label: 'گروه‌ها', icon: Users, badge: unreadByType.groups },
    { to: ROUTES.CHANNELS, label: 'کانال‌ها', icon: Megaphone, badge: unreadByType.channels },
    { to: ROUTES.SETTINGS, label: 'تنظیمات', icon: Settings },
  ];

  const handleLogout = () => {
    logout();
    navigate(ROUTES.LOGIN);
  };

  return (
    <div className="sh-shell">
      {/* Hash routing makes #anchor links unusable, so the skip link is a button that moves focus. */}
      <button
        type="button"
        className="sh-skip-link"
        onClick={() => document.getElementById('main-content')?.focus()}
      >
        پرش به محتوای اصلی
      </button>
      {/* Desktop / Tablet Vertical Navigation Rail */}
      <aside className="sh-rail" aria-label="ناوبری اصلی">
        <div className="sh-rail__brand">
          <NavLink to={ROUTES.CHATS} title="شاد هوش">
            <BrandMark size={38} />
          </NavLink>
        </div>

        <nav className="sh-rail__nav">
          {primaryNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `sh-rail__item ${isActive ? 'sh-rail__item--active' : ''}`
                }
                title={item.label}
              >
                <Icon size={20} />
                <span>{item.label}</span>
                {item.badge && item.badge > 0 ? (
                  <span className="sh-rail__badge">{toPersianDigits(item.badge)}</span>
                ) : null}
              </NavLink>
            );
          })}
        </nav>

        <div className="sh-rail__footer">
          {showReconnectBadge && (
            <span
              title="اتصال زنده قطع است؛ در حال تلاش مجدد"
              aria-label="در حال اتصال مجدد"
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                backgroundColor: 'var(--sh-warning, #d97706)',
                flexShrink: 0,
              }}
            />
          )}
          <div className="sh-dropdown">
            <button
              type="button"
              className="sh-icon-btn"
              onClick={() => setNotifOpen((o) => !o)}
              title="اعلان‌ها"
              aria-label={bellLabel}
              aria-expanded={notifOpen}
              data-notif-toggle
            >
              <Bell size={19} />
              {unreadNotifications > 0 && (
                <span
                  style={{
                    position: 'absolute',
                    top: 6,
                    insetInlineEnd: 6,
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    backgroundColor: 'var(--sh-brand-600)',
                  }}
                />
              )}
            </button>
          </div>

          <button
            type="button"
            className="sh-icon-btn"
            onClick={toggleTheme}
            title={theme === 'light' ? 'حالت تیره' : 'حالت روشن'}
            aria-label="تغییر تم"
          >
            {theme === 'light' ? <Moon size={19} /> : <Sun size={19} />}
          </button>

          {secondaryNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `sh-rail__item ${isActive ? 'sh-rail__item--active' : ''}`
                }
                style={{ minHeight: 42 }}
                title={item.label}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </div>
      </aside>

      {/* Main Content */}
      <div className="sh-shell__main">
        {/* Mobile Top Bar (hidden when inside active full-screen mobile chat) */}
        <header
          className={`sh-mobile-topbar ${
            isInsideMobileConversation ? 'sh-mobile-topbar--hidden' : ''
          }`}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="sh-icon-btn"
              onClick={() => setDrawerOpen(true)}
              aria-label="باز کردن منو"
            >
              <Menu size={21} />
            </button>
            <BrandMark size={30} withWordmark />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            {showReconnectBadge && (
              <span
                title="اتصال زنده قطع است؛ در حال تلاش مجدد"
                aria-label="در حال اتصال مجدد"
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  backgroundColor: 'var(--sh-warning, #d97706)',
                  flexShrink: 0,
                }}
              />
            )}
            <button
              type="button"
              className="sh-icon-btn"
              onClick={() => navigate(ROUTES.SEARCH)}
              aria-label="جستجو"
            >
              <Search size={19} />
            </button>
            <button
              type="button"
              className="sh-icon-btn"
              onClick={() => setNotifOpen((o) => !o)}
              aria-label={bellLabel}
              aria-expanded={notifOpen}
              data-notif-toggle
              style={{ position: 'relative' }}
            >
              <Bell size={19} />
              {unreadNotifications > 0 && (
                <span
                  style={{
                    position: 'absolute',
                    top: 7,
                    insetInlineEnd: 7,
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    backgroundColor: 'var(--sh-brand-600)',
                  }}
                />
              )}
            </button>
            <button
              type="button"
              className="sh-icon-btn"
              onClick={toggleTheme}
              aria-label="تغییر تم"
            >
              {theme === 'light' ? <Moon size={19} /> : <Sun size={19} />}
            </button>
          </div>
        </header>

        {/* Notifications Quick Panel */}
        {notifOpen && (
          <div ref={notifPanelRef} className="sh-card sh-notif-panel" role="region" aria-label="اعلان‌های مدرسه">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 10,
              }}
            >
              <strong style={{ fontSize: 'var(--sh-text-sm)' }}>اعلان‌های مدرسه</strong>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                {unreadNotifications > 0 && (
                  <button type="button" className="sh-btn sh-btn--ghost sh-btn--sm" onClick={markAllNotificationsRead}>
                    خواندن همه
                  </button>
                )}
                <button
                  type="button"
                  className="sh-icon-btn"
                  style={{ width: 28, height: 28 }}
                  onClick={() => setNotifOpen(false)}
                  aria-label="بستن"
                >
                  <X size={15} />
                </button>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {notifications.length === 0 && (
                <p style={{ margin: 0, padding: 8, textAlign: 'center', fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-muted)' }}>
                  اعلانی وجود ندارد.
                </p>
              )}
              {notifications.slice(0, 8).map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    markNotificationRead(n.id);
                    setNotifOpen(false);
                    if (n.targetRoute) navigate(n.targetRoute);
                  }}
                  style={{
                    textAlign: 'start',
                    padding: 10,
                    borderRadius: 'var(--sh-radius-sm)',
                    backgroundColor: n.isRead ? 'var(--sh-bg-subtle)' : 'var(--sh-bg-active)',
                    border: '1px solid var(--sh-border-subtle)',
                  }}
                >
                  <div style={{ fontWeight: 600, fontSize: 'var(--sh-text-xs)' }}>{n.title}</div>
                  <div
                    style={{
                      fontSize: 'var(--sh-text-xs)',
                      color: 'var(--sh-text-secondary)',
                      marginTop: 2,
                    }}
                  >
                    {n.body}
                  </div>
                </button>
              ))}
              <NavLink
                to={ROUTES.NOTIFICATIONS}
                className="sh-btn sh-btn--ghost sh-btn--sm sh-btn--block"
                onClick={() => setNotifOpen(false)}
              >
                مشاهده همه اعلان‌ها
              </NavLink>
            </div>
          </div>
        )}

        <main id="main-content" tabIndex={-1} style={{ outline: 'none', flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex' }}>
          <ErrorBoundary resetKey={location.pathname}>
            <Suspense fallback={<LoadingState label="در حال بارگذاری صفحه..." />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>

        {/* Mobile Bottom Navigation */}
        <nav
          className={`sh-bottom-nav ${
            isInsideMobileConversation ? 'sh-bottom-nav--hidden' : ''
          }`}
          aria-label="منوی پایین"
        >
          {mobileBottomNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `sh-bottom-nav__item ${isActive ? 'sh-bottom-nav__item--active' : ''}`
                }
              >
                <Icon size={20} />
                <span>{item.label}</span>
                {item.badge && item.badge > 0 ? (
                  <span
                    className="sh-rail__badge"
                    style={{ top: 2, insetInlineEnd: '22%' }}
                  >
                    {toPersianDigits(item.badge)}
                  </span>
                ) : null}
              </NavLink>
            );
          })}
        </nav>
      </div>

      {/* Mobile Navigation Drawer */}
      {drawerOpen && (
        <div
          className="sh-drawer-backdrop"
          onClick={() => setDrawerOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="منوی جانبی"
        >
          <div className="sh-drawer" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <BrandMark size={32} withWordmark />
              <button
                type="button"
                className="sh-icon-btn"
                onClick={() => setDrawerOpen(false)}
                aria-label="بستن منو"
              >
                <X size={18} />
              </button>
            </div>

            {user && (
              <div
                className="sh-card"
                style={{
                  padding: 12,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  backgroundColor: 'var(--sh-bg-subtle)',
                }}
              >
                <Avatar name={user.displayName} color={user.avatarColor} imageUrl={user.avatarUrl} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 'var(--sh-text-sm)' }}>
                    {user.displayName}
                  </div>
                  <div style={{ fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-muted)' }}>
                    {schoolLabel(user, user.schoolName)}
                  </div>
                  <div style={{ marginTop: 4 }}>
                    <RoleBadge role={user.role} status={user.roleStatus} compact />
                  </div>
                </div>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {[...primaryNav, ...secondaryNav].map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setDrawerOpen(false)}
                    className={({ isActive }) =>
                      `sh-drawer__item ${isActive ? 'sh-drawer__item--active' : ''}`
                    }
                  >
                    <Icon size={18} />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>

            <div style={{ marginTop: 'auto', paddingTop: 12, borderTop: '1px solid var(--sh-border-subtle)' }}>
              <button
                type="button"
                className="sh-btn sh-btn--danger sh-btn--block"
                onClick={handleLogout}
              >
                <LogOut size={16} />
                خروج از حساب کاربری
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
