import React from 'react';
import { getInitials } from '@/utils/format';

interface AvatarProps {
  name: string;
  color?: string;
  imageUrl?: string;
  size?: number;
  isOnline?: boolean;
}

export const Avatar: React.FC<AvatarProps> = React.memo(
  ({ name, color = '#0a7286', imageUrl, size = 42, isOnline = false }) => {
    const fontSize = Math.max(12, Math.round(size * 0.36));

    return (
      <div
        style={{
          position: 'relative',
          width: size,
          height: size,
          borderRadius: '50%',
          backgroundColor: color,
          color: '#ffffff',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontWeight: 600,
          fontSize,
          flexShrink: 0,
          overflow: 'visible',
          userSelect: 'none',
        }}
      >
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={name}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              borderRadius: '50%',
            }}
          />
        ) : (
          <span>{getInitials(name)}</span>
        )}
        {isOnline && (
          <span
            aria-label="آنلاین"
            style={{
              position: 'absolute',
              bottom: 0,
              insetInlineEnd: 0,
              width: Math.max(10, Math.round(size * 0.26)),
              height: Math.max(10, Math.round(size * 0.26)),
              borderRadius: '50%',
              backgroundColor: '#10b981',
              border: '2px solid var(--sh-bg-surface)',
            }}
          />
        )}
      </div>
    );
  },
);

Avatar.displayName = 'Avatar';
