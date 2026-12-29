import { useEffect } from 'react';

/**
 * Capacitor-compatible hardware/browser back-navigation hook.
 * Calls `onBack` when a back event occurs while `isActive` is true.
 */
export function useMobileBackNavigation(isActive: boolean, onBack: () => void): void {
  useEffect(() => {
    if (!isActive) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // Escape belongs to an open modal/drawer first; otherwise closing a dialog also left the conversation.
      if (document.querySelector('[aria-modal="true"]')) return;
      onBack();
    };

    const handleCapacitorBack = (event: Event) => {
      event.preventDefault?.();
      onBack();
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('backbutton', handleCapacitorBack);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('backbutton', handleCapacitorBack);
    };
  }, [isActive, onBack]);
}
