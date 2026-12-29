import { useAuth } from '@/app/providers/AuthProvider';
import { schoolLabel } from '@/utils/schoolLabel';
import React from 'react';
import { MessageSquarePlus, School } from 'lucide-react';
import { Avatar } from '@/components/common/Avatar';
import { RoleBadge } from '@/components/common/RoleBadge';
import { ModalDialog } from '@/components/dialogs/ModalDialog';
import type { UserProfile } from '@/types/user.types';
import { formatDateFa } from '@/utils/format';

interface UserProfileDialogProps {
  person: UserProfile | null;
  onClose: () => void;
  onMessage?: (person: UserProfile) => void;
}

/** Read-only profile of another school member. Respects that person's privacy switches. */
export const UserProfileDialog: React.FC<UserProfileDialogProps> = ({ person, onClose, onMessage }) => {
  const { user: viewer } = useAuth();
  if (!person) return null;
  const showClass = person.privacy.showClassInfo && (person.subject || person.className || person.gradeLevel);
  const presence = person.privacy.showOnlineStatus && person.isOnline
    ? 'آنلاین'
    : person.privacy.showLastSeen
      ? person.lastSeenText
      : '';

  return (
    <ModalDialog
      isOpen
      onClose={onClose}
      title="پروفایل کاربر"
      footer={
        <>
          <button type="button" className="sh-btn sh-btn--secondary" onClick={onClose}>
            بستن
          </button>
          {onMessage && (
            <button type="button" className="sh-btn sh-btn--primary" onClick={() => onMessage(person)}>
              <MessageSquarePlus size={16} />
              ارسال پیام مستقیم
            </button>
          )}
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', textAlign: 'center' }}>
        <Avatar
          name={person.displayName}
          color={person.avatarColor}
          imageUrl={person.avatarUrl}
          size={84}
          isOnline={person.privacy.showOnlineStatus && person.isOnline}
        />
        <div>
          <h3 style={{ margin: 0 }}>{person.displayName}</h3>
          <span className="ltr-inline" style={{ fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-muted)' }}>
            @{person.username}
          </span>
        </div>
        <RoleBadge role={person.role} status={person.roleStatus} />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center', fontSize: 'var(--sh-text-xs)', color: 'var(--sh-text-muted)' }}>
          {schoolLabel(viewer, person.schoolName) && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <School size={13} aria-hidden="true" />
              {person.schoolName}
            </span>
          )}
          {presence && <span>{presence}</span>}
          <span>عضویت: {formatDateFa(person.joinDate)}</span>
        </div>
        {showClass && (
          <span className="sh-badge sh-badge--neutral">
            {person.subject || [person.gradeLevel, person.className].filter(Boolean).join(' - ')}
          </span>
        )}
        {person.bio && (
          <p className="bidi-auto" style={{ margin: 0, fontSize: 'var(--sh-text-sm)', color: 'var(--sh-text-secondary)', whiteSpace: 'pre-wrap' }}>
            {person.bio}
          </p>
        )}
      </div>
    </ModalDialog>
  );
};
