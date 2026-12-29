import { useEffect, useRef, type TouchEvent } from 'react';

/** Swipe left = next tab, swipe right = previous tab. */
export function useSwipeTabs<T extends string>(ids: readonly T[], active: T, select: (id: T) => void) {
  const start = useRef<{ x: number; y: number } | null>(null);

  // Keep the selected tab visible in a scrolled tab row.
  useEffect(() => {
    document.querySelector('[role="tab"][aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active]);

  return {
    onTouchStart: (event: TouchEvent) => {
      start.current = null;
      if (event.touches.length !== 1) return;
      // Leave fields and sideways-scrolling areas (tables, tab rows) alone.
      for (let el = event.target as HTMLElement | null; el && el !== event.currentTarget; el = el.parentElement) {
        if (el.matches('input, textarea, select, [role="dialog"]')) return;
        if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return;
      }
      const touch = event.touches[0]!;
      start.current = { x: touch.clientX, y: touch.clientY };
    },
    onTouchEnd: (event: TouchEvent) => {
      const from = start.current;
      start.current = null;
      if (!from) return;
      const touch = event.changedTouches[0]!;
      const dx = touch.clientX - from.x;
      const dy = touch.clientY - from.y;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      const next = ids[ids.indexOf(active) + (dx < 0 ? 1 : -1)];
      if (next !== undefined) select(next);
    },
  };
}
