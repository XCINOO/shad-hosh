import { schoolLabel } from '@/utils/schoolLabel';
import { useSwipeTabs } from '@/hooks/useSwipeTabs';
import type { Conversation } from '@/types/messaging.types';
import React, { useEffect, useState } from 'react';
import {
  Activity,
  Check,
  FileWarning,
  Lock,
  Megaphone,
  Settings,
  Shield,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/app/providers/AuthProvider';
import { useMessaging } from '@/app/providers/MessagingProvider';
import { useToast } from '@/app/providers/ToastProvider';
import { Avatar } from '@/components/common/Avatar';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadingState } from '@/components/common/LoadingState';
import { RoleBadge } from '@/components/common/RoleBadge';
import { ROUTES } from '@/config/app.config';
import { repositories } from '@/data/repositories';
import { canAccessAdminSection, hasPermission } from '@/permissions/permissionChecker';
import type {
  AuditLogEntry,
  ModerationReport,
  SchoolSettings,
} from '@/types/permission.types';
import type { PendingRoleRequest } from '@/types/user.types';
import { formatDateFa, toPersianDigits } from '@/utils/format';
import { getRoleLabelFa } from '@/utils/roles';

type AdminTab =
  | 'overview'
  | 'users'
  | 'approvals'
  | 'groups'
  | 'channels'
  | 'permissions'
  | 'moderation'
  | 'reports'
  | 'settings'
  | 'audit';

const TAB_LIST: { id: AdminTab; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
  { id: 'overview', label: 'نمای کلی', icon: Activity },
  { id: 'approvals', label: 'تایید نقش‌ها', icon: UserCheck },
  { id: 'users', label: 'کاربران', icon: Users },
  { id: 'groups', label: 'گروه‌ها', icon: Users },
  { id: 'channels', label: 'کانال‌ها', icon: Megaphone },
  { id: 'permissions', label: 'دسترسی‌ها', icon: Lock },
  { id: 'moderation', label: 'نظارت', icon: Shield },
  { id: 'reports', label: 'گزارش‌ها', icon: FileWarning },
  { id: 'settings', label: 'تنظیمات مدرسه', icon: Settings },
  { id: 'audit', label: 'گزارش ممیزی', icon: Activity },
];

export const AdminDashboardPage: React.FC = () => {
  const { user } = useAuth();
  const { schoolUsers } = useMessaging();
  const [managed, setManaged] = useState<Conversation[]>([]);
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const swipe = useSwipeTabs(TAB_LIST.map((t) => t.id), activeTab, setActiveTab);
  const [loading, setLoading] = useState(true);
  const [pendingRequests, setPendingRequests] = useState<PendingRoleRequest[]>([]);
  const [reports, setReports] = useState<ModerationReport[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [schoolSettings, setSchoolSettings] = useState<SchoolSettings | null>(null);

  useEffect(() => {
    if (!user || !canAccessAdminSection(user)) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    void repositories.messaging.listManageable().then((list) => !cancelled && setManaged(list));
    Promise.all([
      repositories.admin.listPendingRoleRequests(user.schoolId),
      repositories.admin.listModerationReports(user.schoolId),
      repositories.admin.listAuditLogs(user.schoolId),
      repositories.admin.getSchoolSettings(user.schoolId),
    ])
      .then(([reqs, reps, logs, settings]) => {
        if (cancelled) return;
        setPendingRequests(reqs);
        setReports(reps);
        setAuditLogs(logs);
        setSchoolSettings(settings);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user]);

  if (!canAccessAdminSection(user)) {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <div className="sh-card" style={{ maxWidth: 460 }}>
          <EmptyState
            icon={Shield}
            title="دسترسی محدود به مدیریت"
            description="داشبورد مدیریت فقط برای مدیر و معاونان تاییدشده مدرسه قابل مشاهده است."
          />
        </div>
      </div>
    );
  }

  const canApproveRoles = hasPermission(user, 'approve_pending_roles');
  const canEditSchoolSettings = hasPermission(user, 'manage_school_settings');
  const canViewAuditLogs = hasPermission(user, 'view_audit_logs');

  // Joining is explicit and audited; a full reload refreshes the member's conversation list.
  const openManaged = async (id: string, route: string) => {
    await repositories.messaging.joinAsManager(id);
    window.location.hash = `${route}?id=${id}`;
    window.location.reload();
  };

  const groups = managed.filter((c) => c.type === 'group');
  const channels = managed.filter((c) => c.type === 'channel');
  const pendingCount = pendingRequests.filter((r) => r.status === 'pending').length;
  const openReportsCount = reports.filter((r) => r.status === 'open').length;

  const handleRoleDecision = async (reqId: string, decision: 'approved' | 'rejected') => {
    await repositories.admin.resolveRoleRequest(reqId, decision);
    const [updatedReqs, updatedLogs] = await Promise.all([
      repositories.admin.listPendingRoleRequests(user!.schoolId),
      repositories.admin.listAuditLogs(user!.schoolId),
    ]);
    setPendingRequests(updatedReqs);
    setAuditLogs(updatedLogs);
    showToast(
      decision === 'approved' ? 'درخواست نقش تایید شد.' : 'درخواست نقش رد شد.',
      decision === 'approved' ? 'success' : 'warning',
    );
  };

  const handleReportDecision = async (repId: string, status: 'resolved' | 'dismissed') => {
    await repositories.admin.resolveModerationReport(repId, status);
    setReports(await repositories.admin.listModerationReports(user!.schoolId));
    showToast('وضعیت گزارش به‌روزرسانی شد.', 'info');
  };

  const handleSaveSettings = async (next: SchoolSettings) => {
    const saved = await repositories.admin.updateSchoolSettings(next);
    setSchoolSettings(saved);
    showToast('تنظیمات مدرسه ذخیره شد.', 'success');
  };

  return (
    <div {...swipe} style={{ flex: 1, overflowY: 'auto', padding: 'clamp(16px, 3vw, 28px)' }}>
      <div style={{ maxWidth: 1120, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 'var(--sh-text-xl)' }}>داشبورد مدیریت مدرسه</h1>
            <p style={{ margin: '4px 0 0', fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-muted)' }}>
              {schoolLabel(user, user?.schoolName) && `${user?.schoolName} — `}کنترل دسترسی‌ها بر اساس نقش تاییدشده
            </p>
          </div>
          {user && <RoleBadge role={user.role} status={user.roleStatus} />}
        </div>

        {/* Horizontal Scrollable Admin Section Tabs */}
        <div className="sci-tabs" role="tablist">
          {TAB_LIST.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`sh-btn sh-btn--sm ${active ? 'sh-btn--primary' : 'sh-btn--secondary'}`}
              >
                <Icon size={14} />
                {tab.label}
                {tab.id === 'approvals' && pendingCount > 0 && (
                  <span className="sh-badge sh-badge--warning">{toPersianDigits(pendingCount)}</span>
                )}
                {tab.id === 'reports' && openReportsCount > 0 && (
                  <span className="sh-badge sh-badge--danger">{toPersianDigits(openReportsCount)}</span>
                )}
              </button>
            );
          })}
        </div>

        {loading ? (
          <LoadingState label="در حال بارگذاری اطلاعات مدیریتی..." />
        ) : (
          <>
            {activeTab === 'overview' && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
                {[
                  { label: 'اعضای مدرسه', value: schoolUsers.length, tone: 'brand' },
                  { label: 'درخواست‌های نقش در انتظار', value: pendingCount, tone: 'warning' },
                  { label: 'گروه‌های فعال و کلاسی', value: groups.length, tone: 'info' },
                  { label: 'کانال‌های اطلاع‌رسانی', value: channels.length, tone: 'success' },
                ].map((stat) => (
                  <div key={stat.label} className="sh-card sh-card--padded">
                    <div style={{ fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-muted)' }}>
                      {stat.label}
                    </div>
                    <div style={{ fontSize: '1.8rem', fontWeight: 700, marginTop: 6 }}>
                      {toPersianDigits(stat.value)}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {activeTab === 'approvals' && (
              <section className="sh-card sh-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <h2 style={{ margin: 0, fontSize: 'var(--sh-text-md)' }}>درخواست‌های نقش در انتظار تایید</h2>
                {!canApproveRoles && (
                  <div className="sh-badge sh-badge--warning" style={{ whiteSpace: 'normal', padding: '8px 12px' }}>
                    تایید یا رد نهایی نقش‌های جدید فقط در اختیار مدیر مدرسه است.
                  </div>
                )}
                {pendingRequests.map((req) => (
                  <div
                    key={req.id}
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      padding: 12,
                      borderRadius: 'var(--sh-radius-sm)',
                      backgroundColor: 'var(--sh-bg-subtle)',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 'var(--sh-text-sm)' }}>
                        {req.displayName}{' '}
                        <span className="ltr-inline" style={{ fontWeight: 400, color: 'var(--sh-text-muted)' }}>
                          (@{req.username})
                        </span>
                      </div>
                      <div style={{ fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-secondary)', marginTop: 4 }}>
                        نقش درخواستی: <strong>{getRoleLabelFa(req.requestedRole)}</strong>
                        {req.subjectOrDepartment ? ` • ${req.subjectOrDepartment}` : ''}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {req.status === 'pending' && canApproveRoles ? (
                        <>
                          <button
                            type="button"
                            className="sh-btn sh-btn--primary sh-btn--sm"
                            onClick={() => handleRoleDecision(req.id, 'approved')}
                          >
                            <Check size={14} /> تایید
                          </button>
                          <button
                            type="button"
                            className="sh-btn sh-btn--danger sh-btn--sm"
                            onClick={() => handleRoleDecision(req.id, 'rejected')}
                          >
                            <X size={14} /> رد
                          </button>
                        </>
                      ) : (
                        <RoleBadge role={req.requestedRole} status={req.status} />
                      )}
                    </div>
                  </div>
                ))}
              </section>
            )}

            {activeTab === 'users' && (
              <section className="sh-card sh-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <h2 style={{ margin: 0, fontSize: 'var(--sh-text-md)' }}>فهرست کاربران مدرسه</h2>
                {schoolUsers.map((u) => (
                  <div
                    key={u.id}
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: 10,
                      borderRadius: 'var(--sh-radius-sm)',
                      backgroundColor: 'var(--sh-bg-subtle)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <Avatar name={u.displayName} color={u.avatarColor} size={36} />
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 'var(--sh-text-sm)' }}>{u.displayName}</div>
                        <div style={{ fontSize: '11.5px', color: 'var(--sh-text-muted)' }}>
                          <span className="ltr-inline">@{u.username}</span> •{' '}
                          {u.subject || u.className || 'کادر مدرسه'}
                        </div>
                      </div>
                    </div>
                    <RoleBadge role={u.role} status={u.roleStatus} />
                  </div>
                ))}
              </section>
            )}

            {activeTab === 'groups' && (
              <section className="sh-card sh-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <h2 style={{ margin: 0, fontSize: 'var(--sh-text-md)' }}>مدیریت گروه‌ها</h2>
                {groups.map((g) => (
                  <div
                    key={g.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                      padding: 10,
                      borderRadius: 'var(--sh-radius-sm)',
                      backgroundColor: 'var(--sh-bg-subtle)',
                    }}
                  >
                    <div>
                      <strong style={{ fontSize: 'var(--sh-text-sm)' }}>{g.title}</strong>
                      <div style={{ fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-muted)' }}>
                        {toPersianDigits(g.members.length)} عضو • وضعیت: {g.groupStatus}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="sh-btn sh-btn--secondary sh-btn--sm"
                      onClick={() => void openManaged(g.id, ROUTES.GROUPS)}
                    >
                      باز کردن گروه
                    </button>
                  </div>
                ))}
              </section>
            )}

            {activeTab === 'channels' && (
              <section className="sh-card sh-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <h2 style={{ margin: 0, fontSize: 'var(--sh-text-md)' }}>مدیریت کانال‌ها</h2>
                {channels.map((ch) => (
                  <div
                    key={ch.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                      padding: 10,
                      borderRadius: 'var(--sh-radius-sm)',
                      backgroundColor: 'var(--sh-bg-subtle)',
                    }}
                  >
                    <div>
                      <strong style={{ fontSize: 'var(--sh-text-sm)' }}>{ch.title}</strong>
                      <div style={{ fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-muted)' }}>
                        {ch.description}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="sh-btn sh-btn--secondary sh-btn--sm"
                      onClick={() => void openManaged(ch.id, ROUTES.CHANNELS)}
                    >
                      مشاهده کانال
                    </button>
                  </div>
                ))}
              </section>
            )}

            {activeTab === 'permissions' && (
              <section className="sh-card sh-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <h2 style={{ margin: 0, fontSize: 'var(--sh-text-md)' }}>ماتریس سطوح دسترسی متمرکز</h2>
                {[
                  {
                    role: 'مدیر مدرسه',
                    scope: 'دسترسی کامل به تمام گروه‌ها، کانال‌ها، تایید نقش‌ها، لغو دسترسی مدیران دیگر و تنظیمات مدرسه.',
                  },
                  {
                    role: 'معاون آموزشی',
                    scope: 'مدیریت گروه‌ها و کانال‌های آموزشی و برنامه امتحانات واگذارشده.',
                  },
                  {
                    role: 'معاون امور دانش‌آموزی',
                    scope: 'مدیریت گروه‌ها و کانال‌های امور دانش‌آموزی و انجمن‌های مدرسه.',
                  },
                  {
                    role: 'دبیر / آموزگار',
                    scope: 'مدیریت صرفاً گروه‌ها و کانال‌های درسی واگذارشده (پس از تایید).',
                  },
                  {
                    role: 'دانش‌آموز',
                    scope: 'بدون دسترسی مدیریتی؛ مشارکت در گفتگوها و نظرسنجی‌ها مطابق قوانین گروه.',
                  },
                ].map((item) => (
                  <div
                    key={item.role}
                    style={{
                      padding: 12,
                      borderRadius: 'var(--sh-radius-sm)',
                      backgroundColor: 'var(--sh-bg-subtle)',
                    }}
                  >
                    <strong style={{ fontSize: 'var(--sh-text-sm)' }}>{item.role}</strong>
                    <div style={{ fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-secondary)', marginTop: 4 }}>
                      {item.scope}
                    </div>
                  </div>
                ))}
              </section>
            )}

            {activeTab === 'moderation' && (
              <section className="sh-card sh-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <h2 style={{ margin: 0, fontSize: 'var(--sh-text-md)' }}>وضعیت نظارت بر گروه‌ها</h2>
                {groups.map((g) => (
                  <div
                    key={g.id}
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: 10,
                      borderRadius: 'var(--sh-radius-sm)',
                      backgroundColor: 'var(--sh-bg-subtle)',
                      fontSize: 'var(--sh-text-xs)',
                    }}
                  >
                    <strong>{g.title}</strong>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {g.restrictStudentMessages && (
                        <span className="sh-badge sh-badge--warning">محدودیت پیام دانش‌آموز</span>
                      )}
                      {g.muteStudents && <span className="sh-badge sh-badge--danger">سکوت دانش‌آموزان</span>}
                      {!g.restrictStudentMessages && !g.muteStudents && (
                        <span className="sh-badge sh-badge--success">گفتگوی عادی فعال</span>
                      )}
                    </div>
                  </div>
                ))}
              </section>
            )}

            {activeTab === 'reports' && (
              <section className="sh-card sh-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <h2 style={{ margin: 0, fontSize: 'var(--sh-text-md)' }}>گزارش‌های تخلف</h2>
                {reports.map((rep) => (
                  <div
                    key={rep.id}
                    style={{
                      padding: 12,
                      borderRadius: 'var(--sh-radius-sm)',
                      backgroundColor: 'var(--sh-bg-subtle)',
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      gap: 10,
                      alignItems: 'center',
                    }}
                  >
                    <div>
                      <strong style={{ fontSize: 'var(--sh-text-sm)' }}>
                        {rep.conversationTitle} — {rep.targetName}
                      </strong>
                      <div style={{ fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-secondary)', marginTop: 4 }}>
                        گزارش‌دهنده: {rep.reporterName} • علت: {rep.reason}
                      </div>
                    </div>

                    {rep.status === 'open' ? (
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="sh-btn sh-btn--primary sh-btn--sm"
                          onClick={() => handleReportDecision(rep.id, 'resolved')}
                        >
                          رسیدگی شد
                        </button>
                        <button
                          type="button"
                          className="sh-btn sh-btn--secondary sh-btn--sm"
                          onClick={() => handleReportDecision(rep.id, 'dismissed')}
                        >
                          بستن گزارش
                        </button>
                      </div>
                    ) : (
                      <span className="sh-badge sh-badge--success">
                        {rep.status === 'resolved' ? 'رسیدگی‌شده' : 'ردشده'}
                      </span>
                    )}
                  </div>
                ))}
              </section>
            )}

            {activeTab === 'settings' && schoolSettings && (
              <section className="sh-card sh-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <h2 style={{ margin: 0, fontSize: 'var(--sh-text-md)' }}>تنظیمات کلان مدرسه</h2>
                {!canEditSchoolSettings && (
                  <div className="sh-badge sh-badge--warning" style={{ whiteSpace: 'normal', padding: '8px 12px' }}>
                    ویرایش تنظیمات مدرسه فقط برای مدیر مدرسه مجاز است.
                  </div>
                )}
                {(
                  [
                    ['allowStudentDirectMessages', 'اجازه گفتگوی مستقیم بین دانش‌آموزان'],
                    ['requirePrincipalApprovalForStaff', 'الزام تایید مدیر برای نقش‌های کادر مدرسه'],
                    ['enablePublicSchoolChannels', 'فعال بودن کانال‌های عمومی اطلاع‌رسانی مدرسه'],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: 10,
                      borderRadius: 'var(--sh-radius-sm)',
                      backgroundColor: 'var(--sh-bg-subtle)',
                      fontSize: 'var(--sh-text-sm)',
                    }}
                  >
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      disabled={!canEditSchoolSettings}
                      checked={schoolSettings[key]}
                      onChange={(e) =>
                        handleSaveSettings({ ...schoolSettings, [key]: e.target.checked })
                      }
                    />
                  </label>
                ))}
              </section>
            )}

            {activeTab === 'audit' && (
              <section className="sh-card sh-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <h2 style={{ margin: 0, fontSize: 'var(--sh-text-md)' }}>گزارش ممیزی و رویدادها (Audit Log)</h2>
                {!canViewAuditLogs ? (
                  <div className="sh-badge sh-badge--warning">
                    مشاهده کامل لاگ‌های ممیزی صرفاً برای مدیر مدرسه مجاز است.
                  </div>
                ) : (
                  auditLogs.map((log) => (
                    <div
                      key={log.id}
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: 10,
                        borderRadius: 'var(--sh-radius-sm)',
                        backgroundColor: 'var(--sh-bg-subtle)',
                        fontSize: 'var(--sh-text-xs)',
                      }}
                    >
                      <div>
                        <strong>{log.actionLabel}</strong> — {log.targetLabel}
                        <div style={{ color: 'var(--sh-text-muted)', marginTop: 2 }}>
                          توسط: {log.actorName} ({getRoleLabelFa(log.actorRole)})
                        </div>
                      </div>
                      <span style={{ color: 'var(--sh-text-muted)' }}>{formatDateFa(log.createdAt)}</span>
                    </div>
                  ))
                )}
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
};
