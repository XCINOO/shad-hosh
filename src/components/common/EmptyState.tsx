import React from 'react';
import type { LucideIcon } from 'lucide-react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  action,
}) => {
  return (
    <div className="sh-empty-state">
      <div className="sh-empty-state__icon">
        <Icon size={26} />
      </div>
      <h3 className="sh-empty-state__title">{title}</h3>
      <p className="sh-empty-state__desc">{description}</p>
      {action}
    </div>
  );
};
