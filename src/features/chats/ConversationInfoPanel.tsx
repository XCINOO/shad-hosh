import React, { useState } from 'react';
import {
  Bell,
  BellOff,
  Camera,
  Edit3,
  Lock,
  Shield,
  ShieldOff,
  Trash2,
  UserMinus,
  UserPlus,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '@/app/providers/AuthProvider';
import { useMessaging } from '@/app/providers/MessagingProvider';
import { useToast, type ToastTone } from '@/app/providers/ToastProvider';
import { Avatar } from '@/components/common/Avatar';
import { RoleBadge } from '@/components/common/RoleBadge';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { ModalDialog } from '@/components/dialogs/ModalDialog';
import { useMediaPicker } from '@/hooks/useMediaPicker';
import { hasPermission } from '@/permissions/permissionChecker';
import type { Conversation, GroupLifecycleStatus } from '@/types/messaging.types';
import type { PermissionCheckContext } from '@/types/permission.types';
import { toPersianDigits } from '@/utils/format';

interface ConversationInfoPanelProps {
  conversation: Conversation;
  onClose: () => void;
  /** Opens the profile of a member (Telegram-style). */
  onViewProfile?: (userId: string) => void;
}

export const ConversationInfoPanel: React.FC<ConversationInfoPanelProps> = ({
  conversation,
  onClose,
  onViewProfile,
}) => {
  const { user } = useAuth();
  const {
    schoolUsers,
    toggleMuteConversation,
    updateConversationMeta,
    setGroupLifecycleStatus,
    toggleGroupRestriction,
    toggleMemberAdmin,
    toggleMemberMute,
    addConversationMember,
    removeConversationMember,
  } = useMessaging();
  const { showToast } = useToast();

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editTitle, setEditTitle] = useState(conversation.title);
  const [editDesc, setEditDesc] = useState(conversation.description);
  const [addMemberModalOpen, setAddMemberModalOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<
    | { type: 'temp_close' }
    | { type: 'perm_close' }
    | { type: 'reopen' }
    | { type: 'remove_member'; userId: string; name: string }
    | null
  >(null);

  const permContext: PermissionCheckContext = {
    conversationId: conversation.id,
    conversationType: conversation.type,
    groupCategory: conversation.groupCategory,
    channelCategory: conversation.channelCategory,
    assignedManagerIds: conversation.assignedManagerIds,
    groupStatus: conversation.groupStatus,
    restrictStudentMessages: conversation.restrictStudentMessages,
  };

  const canManageInfo = hasPermission(user, 'manage_conversation_info', permContext);
  const canManageMembers = hasPermission(user, 'manage_conversation_members', permContext);
  const canAssignAdmins = hasPermission(user, 'assign_conversation_admins', permContext);
  const canRevokeAdmins = hasPermission(user, 'revoke_admin_permissions', permContext);
  const canMuteStudents = hasPermission(user, 'mute_students', permContext);
  const canRestrictSending = hasPermission(user, 'restrict_group_sending', permContext);
  const canTempClose = hasPermission(user, 'temporarily_close_group', permContext);
  const canPermClose = hasPermission(user, 'permanently_close_group', permContext);

  const imagePicker = useMediaPicker({
    onSelect: async (attachments) => {
      const first = attachments[0];
      if (first?.previewUrl) {
        const url = first.previewUrl;
        await runAction(() => updateConversationMeta(conversation.id, { avatarUrl: url }), 'تصویر تغییر یافت.', 'success');
      }
    },
    onError: (m) => showToast(m, 'danger'),
  });

  /** Runs a mutation and only then reports success; a failure is reported as such instead of "done". */
  const runAction = async (action: () => Promise<void>, okMessage: string, tone: ToastTone = 'info') => {
    try {
      await action();
      showToast(okMessage, tone);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'عملیات ناموفق بود.', 'danger');
    }
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTitle.trim()) return;
    await runAction(
      async () => {
        await updateConversationMeta(conversation.id, {
          title: editTitle.trim(),
          description: editDesc.trim(),
        });
        setEditModalOpen(false);
      },
      'اطلاعات با موفقیت ویرایش شد.',
      'success',
    );
  };

  const executeConfirm = async () => {
    const action = confirmAction;
    if (!action) return;
    setConfirmAction(null); // close first so a double tap cannot run the action twice
    if (action.type === 'temp_close') {
      await runAction(() => setGroupLifecycleStatus(conversation.id, 'temporarily_closed'), 'گروه به صورت موقت بسته شد.', 'warning');
    } else if (action.type === 'perm_close') {
      await runAction(() => setGroupLifecycleStatus(conversation.id, 'permanently_closed'), 'گروه برای همیشه بسته شد.', 'danger');
    } else if (action.type === 'reopen') {
      await runAction(() => setGroupLifecycleStatus(conversation.id, 'active'), 'گروه مجدداً فعال شد.', 'success');
    } else if (action.type === 'remove_member') {
      await runAction(() => removeConversationMember(conversation.id, action.userId), `${action.name} از لیست اعضا حذف شد.`);
    }
  };

  const nonMembers = schoolUsers.filter(
    (su) => !conversation.members.some((m) => m.userId === su.id),
  );

  const statusText = (s?: GroupLifecycleStatus) => {
    if (s === 'temporarily_closed') return 'بسته موقت';
    if (s === 'permanently_closed') return 'بسته دائم';
    return 'فعال';
  };

  return (
    <aside className="sh-info-pane" aria-label="اطلاعات گفتگو">
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '12px 14px',
          borderBottom: '1px solid var(--sh-border-subtle)',
        }}
      >
        <strong style={{ fontSize: 'var(--sh-text-sm)' }}>
          {conversation.type === 'group'
            ? 'اطلاعات و مدیریت گروه'
            : conversation.type === 'channel'
            ? 'اطلاعات و مدیریت کانال'
            : 'مشخصات گفتگو'}
        </strong>
        <button type="button" className="sh-icon-btn" onClick={onClose} aria-label="بستن پنل">
          <X size={17} />
        </button>
      </div>

      <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Header Summary */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 8 }}>
          <div style={{ position: 'relative' }}>
            <Avatar
              name={conversation.title}
              color={conversation.avatarColor}
              imageUrl={conversation.avatarUrl}
              size={72}
            />
            {canManageInfo && conversation.type !== 'direct' && (
              <>
                <button
                  type="button"
                  onClick={imagePicker.openImagePicker}
                  className="sh-btn sh-btn--primary"
                  style={{
                    position: 'absolute',
                    bottom: 0,
                    insetInlineEnd: 0,
                    width: 26,
                    height: 26,
                    minHeight: 26,
                    padding: 0,
                    borderRadius: '50%',
                  }}
                  aria-label="تغییر تصویر"
                >
                  <Camera size={12} />
                </button>
                <input
                  ref={imagePicker.imageInputRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={imagePicker.onImageInputChange}
                />
              </>
            )}
          </div>

          <strong style={{ fontSize: 'var(--sh-text-md)' }}>{conversation.title}</strong>
          <p style={{ margin: 0, fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-secondary)' }}>
            {conversation.description}
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
            {conversation.type === 'group' && (
              <span
                className={`sh-badge ${
                  conversation.groupStatus === 'active'
                    ? 'sh-badge--success'
                    : conversation.groupStatus === 'temporarily_closed'
                    ? 'sh-badge--warning'
                    : 'sh-badge--danger'
                }`}
              >
                وضعیت: {statusText(conversation.groupStatus)}
              </span>
            )}
            <span className="sh-badge sh-badge--neutral">
              {toPersianDigits(conversation.members.length)} عضو
            </span>
          </div>
        </div>

        {/* Quick Actions */}
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="sh-btn sh-btn--secondary sh-btn--sm"
            style={{ flex: 1 }}
            onClick={() => toggleMuteConversation(conversation.id)}
          >
            {conversation.isMutedByMe ? <Bell size={14} /> : <BellOff size={14} />}
            {conversation.isMutedByMe ? 'لغو بی‌صدا' : 'بی‌صدا کردن'}
          </button>

          {canManageInfo && conversation.type !== 'direct' && (
            <button
              type="button"
              className="sh-btn sh-btn--secondary sh-btn--sm"
              style={{ flex: 1 }}
              onClick={() => {
                setEditTitle(conversation.title);
                setEditDesc(conversation.description);
                setEditModalOpen(true);
              }}
            >
              <Edit3 size={14} />
              ویرایش مشخصات
            </button>
          )}
        </div>

        {/* Group Management Controls */}
        {conversation.type === 'group' &&
          (canMuteStudents || canRestrictSending || canTempClose || canPermClose) && (
            <div
              className="sh-card"
              style={{
                padding: 12,
                backgroundColor: 'var(--sh-bg-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <strong style={{ fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-brand)' }}>
                تنظیمات مدیریتی گروه
              </strong>

              {canRestrictSending && (
                <label
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: 'var(--sh-text-xs)',
                  }}
                >
                  <span>محدود کردن ارسال پیام دانش‌آموزان</span>
                  <input
                    type="checkbox"
                    checked={Boolean(conversation.restrictStudentMessages)}
                    onChange={() =>
                      void runAction(
                        () => toggleGroupRestriction(conversation.id, 'restrictStudentMessages'),
                        'تنظیم محدودیت ارسال پیام به‌روزرسانی شد.',
                      )
                    }
                  />
                </label>
              )}

              {canMuteStudents && (
                <label
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: 'var(--sh-text-xs)',
                  }}
                >
                  <span>سکوت همگانی دانش‌آموزان</span>
                  <input
                    type="checkbox"
                    checked={Boolean(conversation.muteStudents)}
                    onChange={() =>
                      void runAction(
                        () => toggleGroupRestriction(conversation.id, 'muteStudents'),
                        'وضعیت سکوت دانش‌آموزان تغییر کرد.',
                      )
                    }
                  />
                </label>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                {canTempClose &&
                  (conversation.groupStatus === 'temporarily_closed' ? (
                    <button
                      type="button"
                      className="sh-btn sh-btn--secondary sh-btn--sm"
                      onClick={() => setConfirmAction({ type: 'reopen' })}
                    >
                      بازگشایی مجدد گروه
                    </button>
                  ) : (
                    conversation.groupStatus === 'active' && (
                      <button
                        type="button"
                        className="sh-btn sh-btn--secondary sh-btn--sm"
                        onClick={() => setConfirmAction({ type: 'temp_close' })}
                      >
                        <Lock size={13} />
                        بستن موقت گروه
                      </button>
                    )
                  ))}

                {canPermClose && conversation.groupStatus !== 'permanently_closed' && (
                  <button
                    type="button"
                    className="sh-btn sh-btn--danger sh-btn--sm"
                    onClick={() => setConfirmAction({ type: 'perm_close' })}
                  >
                    <Trash2 size={13} />
                    بستن دائمی گروه
                  </button>
                )}
              </div>
            </div>
          )}

        {/* Members List */}
        {conversation.type !== 'direct' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 'var(--sh-text-sm)' }}>اعضا</strong>
              {canManageMembers && (
                <button
                  type="button"
                  className="sh-btn sh-btn--ghost sh-btn--sm"
                  onClick={() => setAddMemberModalOpen(true)}
                >
                  <UserPlus size={14} />
                  افزودن عضو
                </button>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {conversation.members.map((member) => (
                <div
                  key={member.userId}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: 8,
                    borderRadius: 'var(--sh-radius-sm)',
                    backgroundColor: 'var(--sh-bg-subtle)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => onViewProfile?.(member.userId)}
                    aria-label={`مشاهده پروفایل ${member.displayName}`}
                    style={{ background: 'none', border: 0, padding: 0, cursor: onViewProfile ? 'pointer' : 'default', display: 'flex' }}
                  >
                    <Avatar name={member.displayName} color={member.avatarColor} size={34} />
                  </button>
                  <div
                    style={{ flex: 1, minWidth: 0, cursor: onViewProfile ? 'pointer' : 'default' }}
                    onClick={() => onViewProfile?.(member.userId)}
                  >
                    <div
                      style={{
                        fontSize: 'var(--sh-text-xs)',
                        fontWeight: 600,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {member.displayName}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 2 }}>
                      <RoleBadge role={member.role} compact />
                      {member.isAdmin && <span className="sh-badge sh-badge--brand">مدیر</span>}
                      {member.isMuted && <span className="sh-badge sh-badge--danger">بی‌صدا</span>}
                    </div>
                  </div>

                  {member.userId !== user?.id && (
                    <div style={{ display: 'flex', gap: 2 }}>
                      {((!member.isAdmin && canAssignAdmins) ||
                        (member.isAdmin && canRevokeAdmins)) && (
                        <button
                          type="button"
                          className="sh-icon-btn"
                          style={{ width: 28, height: 28 }}
                          onClick={() =>
                            void runAction(
                              () => toggleMemberAdmin(conversation.id, member.userId),
                              'سطح دسترسی عضو به‌روزرسانی شد.',
                            )
                          }
                          title={member.isAdmin ? 'لغو مدیریت' : 'انتصاب به عنوان مدیر'}
                          aria-label={member.isAdmin ? 'لغو مدیریت' : 'انتصاب مدیر'}
                        >
                          {member.isAdmin ? <ShieldOff size={14} /> : <Shield size={14} />}
                        </button>
                      )}

                      {canMuteStudents && member.role === 'student' && (
                        <button
                          type="button"
                          className="sh-icon-btn"
                          style={{ width: 28, height: 28 }}
                          onClick={() =>
                            void runAction(
                              () => toggleMemberMute(conversation.id, member.userId),
                              'وضعیت سکوت کاربر تغییر یافت.',
                            )
                          }
                          title={member.isMuted ? 'رفع سکوت' : 'بی‌صدا کردن دانش‌آموز'}
                          aria-label="تغییر سکوت عضو"
                        >
                          <VolumeX size={14} />
                        </button>
                      )}

                      {canManageMembers && (
                        <button
                          type="button"
                          className="sh-icon-btn"
                          style={{ width: 28, height: 28, color: 'var(--sh-danger-text)' }}
                          onClick={() =>
                            setConfirmAction({
                              type: 'remove_member',
                              userId: member.userId,
                              name: member.displayName,
                            })
                          }
                          title="حذف عضو"
                          aria-label="حذف عضو"
                        >
                          <UserMinus size={14} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Edit Meta Modal */}
      <ModalDialog
        isOpen={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        title={conversation.type === 'channel' ? 'ویرایش مشخصات کانال' : 'ویرایش مشخصات گروه'}
        footer={
          <>
            <button
              type="button"
              className="sh-btn sh-btn--secondary"
              onClick={() => setEditModalOpen(false)}
            >
              انصراف
            </button>
            <button type="submit" form="sh-edit-conv-form" className="sh-btn sh-btn--primary">
              ذخیره
            </button>
          </>
        }
      >
        <form
          id="sh-edit-conv-form"
          onSubmit={handleSaveMeta}
          style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          <div className="sh-field">
            <label className="sh-field__label" htmlFor="conv-title-input">
              نام
            </label>
            <input
              id="conv-title-input"
              className="sh-input"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              required
            />
          </div>
          <div className="sh-field">
            <label className="sh-field__label" htmlFor="conv-desc-input">
              توضیحات
            </label>
            <textarea
              id="conv-desc-input"
              className="sh-textarea"
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
            />
          </div>
        </form>
      </ModalDialog>

      {/* Add Member Modal */}
      <ModalDialog
        isOpen={addMemberModalOpen}
        onClose={() => setAddMemberModalOpen(false)}
        title="افزودن عضو از مدرسه"
      >
        {nonMembers.length === 0 ? (
          <p style={{ margin: 0, fontSize: 'var(--sh-text-sm)', color: 'var(--sh-text-muted)' }}>
            همه کاربران مدرسه هم‌اکنون عضو این گفتگو هستند.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {nonMembers.map((u) => (
              <div
                key={u.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: 8,
                  borderRadius: 'var(--sh-radius-sm)',
                  backgroundColor: 'var(--sh-bg-subtle)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Avatar name={u.displayName} color={u.avatarColor} size={34} />
                  <div>
                    <div style={{ fontSize: 'var(--sh-text-sm)', fontWeight: 600 }}>
                      {u.displayName}
                    </div>
                    <RoleBadge role={u.role} status={u.roleStatus} compact />
                  </div>
                </div>
                <button
                  type="button"
                  className="sh-btn sh-btn--primary sh-btn--sm"
                  onClick={() =>
                    void runAction(
                      () => addConversationMember(conversation.id, u),
                      `${u.displayName} اضافه شد.`,
                      'success',
                    )
                  }
                >
                  افزودن
                </button>
              </div>
            ))}
          </div>
        )}
      </ModalDialog>

      {/* Destructive Action Confirmation */}
      <ConfirmDialog
        isOpen={Boolean(confirmAction)}
        title={
          confirmAction?.type === 'perm_close'
            ? 'بستن دائمی گروه'
            : confirmAction?.type === 'temp_close'
            ? 'بستن موقت گروه'
            : confirmAction?.type === 'reopen'
            ? 'بازگشایی گروه'
            : 'حذف عضو از گفتگو'
        }
        description={
          confirmAction?.type === 'perm_close'
            ? 'آیا از بستن دائمی این گروه اطمینان دارید؟ پس از بستن دائمی، ارسال پیام جدید غیرفعال می‌شود.'
            : confirmAction?.type === 'temp_close'
            ? 'با بستن موقت، اعضای گروه تا زمان بازگشایی مجدد امکان ارسال پیام نخواهند داشت.'
            : confirmAction?.type === 'reopen'
            ? 'گروه دوباره فعال شده و مطابق تنظیمات مجوزها قابل استفاده خواهد بود.'
            : `آیا مطمئن هستید که می‌خواهید ${confirmAction?.name ?? ''} را حذف کنید؟`
        }
        tone={confirmAction?.type === 'reopen' ? 'primary' : 'danger'}
        confirmLabel="تایید انجام عملیات"
        onConfirm={executeConfirm}
        onCancel={() => setConfirmAction(null)}
      />
    </aside>
  );
};
