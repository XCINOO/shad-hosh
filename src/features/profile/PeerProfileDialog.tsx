import React, { useEffect, useState } from 'react';
import { ModalDialog } from '@/components/dialogs/ModalDialog';
import { repositories } from '@/data/repositories';
import type { UserProfile } from '@/types/user.types';
import { UserProfileDialog } from './UserProfileDialog';

interface PeerProfileDialogProps {
  userId: string | null;
  onClose: () => void;
  /** Omit to hide the "send direct message" action (e.g. when already in that direct chat). */
  onMessage?: (person: UserProfile) => void;
}

/**
 * Opens a member's profile fetched from the backend (public-safe fields only; the server DTO
 * never contains national id, email or phone). Reuses UserProfileDialog — no duplicate UI.
 */
export const PeerProfileDialog: React.FC<PeerProfileDialogProps> = ({ userId, onClose, onMessage }) => {
  const [person, setPerson] = useState<UserProfile | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'missing' | 'error'>('idle');

  useEffect(() => {
    if (!userId) {
      setPerson(null);
      setState('idle');
      return;
    }
    let alive = true;
    setPerson(null);
    setState('loading');
    repositories.users
      .getUserById(userId)
      .then((p) => {
        if (!alive) return;
        setPerson(p);
        setState(p ? 'ready' : 'missing');
      })
      .catch(() => {
        if (alive) setState('error');
      });
    return () => {
      alive = false;
    };
  }, [userId]);

  if (!userId) return null;
  if (state === 'ready' && person) return <UserProfileDialog person={person} onClose={onClose} onMessage={onMessage} />;
  return (
    <ModalDialog
      isOpen
      onClose={onClose}
      title="پروفایل کاربر"
      footer={<button type="button" className="sh-btn sh-btn--secondary" onClick={onClose}>بستن</button>}
    >
      <p style={{ margin: 0, textAlign: 'center', color: 'var(--sh-text-muted)' }}>
        {state === 'loading' && 'در حال بارگذاری پروفایل...'}
        {state === 'missing' && 'این کاربر یافت نشد.'}
        {state === 'error' && 'دریافت پروفایل ناموفق بود. دوباره تلاش کنید.'}
      </p>
    </ModalDialog>
  );
};
