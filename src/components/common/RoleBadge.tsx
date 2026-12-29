import React from 'react';
import { Clock, ShieldCheck } from 'lucide-react';
import type { RoleApprovalStatus, UserRole } from '@/types/user.types';
import { ROLE_META_MAP } from '@/utils/roles';

interface RoleBadgeProps {
  role: UserRole;
  status?: RoleApprovalStatus;
  compact?: boolean;
}

export const RoleBadge: React.FC<RoleBadgeProps> = ({
  role,
  status = 'approved',
  compact = false,
}) => {
  const meta = ROLE_META_MAP[role];

  if (status === 'pending') {
    return (
      <span className="sh-badge sh-badge--warning" title="در انتظار تایید مدیریت مدرسه">
        <Clock size={12} />
        {compact ? `${meta.labelFa} (در انتظار)` : `${meta.labelFa} — در انتظار تایید`}
      </span>
    );
  }

  if (status === 'rejected') {
    return (
      <span className="sh-badge sh-badge--danger">
        {meta.labelFa} — ردشده
      </span>
    );
  }

  return (
    <span className={`sh-badge sh-badge--${meta.badgeTone}`}>
      {role !== 'student' && <ShieldCheck size={12} />}
      {meta.labelFa}
    </span>
  );
};
