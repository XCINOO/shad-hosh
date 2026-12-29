import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { APP_CONFIG } from '@/config/app.config';
import { storageService } from '@/services/storage/storageService';
import type { ThemeMode } from '@/types/common.types';

export const PALETTES = [
  { id: 'lab', name: 'آزمایشگاه', color: '#0a7286' },
  { id: 'nebula', name: 'سحابی', color: '#6d28d9' },
  { id: 'blackhole', name: 'سیاه‌چاله', color: '#000000' },
  { id: 'forest', name: 'فتوسنتز', color: '#15803d' },
  { id: 'mars', name: 'مریخ', color: '#c2410c' },
] as const;
export type Palette = (typeof PALETTES)[number]['id'];

interface ThemeContextValue {
  palette: Palette;
  setPalette: (palette: Palette) => void;
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);
const THEME_STORAGE_KEY = 'theme_mode';

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<ThemeMode>(() =>
    storageService.getItem<ThemeMode>(THEME_STORAGE_KEY, APP_CONFIG.defaultTheme),
  );

  const [palette, setPalette] = useState<Palette>(() => {
    const saved = storageService.getItem<Palette>('theme_palette', 'lab');
    return PALETTES.some((p) => p.id === saved) ? saved : 'lab';
  });
  // Black hole only exists as a dark theme.
  const shown: ThemeMode = palette === 'blackhole' ? 'dark' : theme;

  useEffect(() => {
    document.documentElement.setAttribute('data-palette', palette);
    storageService.setItem('theme_palette', palette);

    // The tab icon cannot read CSS variables, so write the theme colours into it.
    const css = getComputedStyle(document.documentElement);
    const colour = (step: number) => css.getPropertyValue(`--sh-brand-${step}`).trim();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none"><rect width="64" height="64" rx="18" fill="${colour(950)}"/><g transform="rotate(-20 32 32)" stroke="${colour(300)}"><ellipse cx="32" cy="32" rx="27" ry="9" stroke-width="3"/><circle cx="32" cy="32" r="13" fill="#000" stroke-width="2.5"/><path d="M5 32A27 9 0 0 0 59 32" stroke-width="4" stroke-linecap="round"/></g></svg>`;
    document.querySelector('link[rel="icon"]')?.setAttribute('href', `data:image/svg+xml,${encodeURIComponent(svg)}`);
  }, [palette]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', shown);
    storageService.setItem(THEME_STORAGE_KEY, theme);
  }, [theme, shown]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      palette,
      setPalette,
      theme: shown,
      // Choosing light/dark leaves the dark-only black hole theme.
      setTheme: (mode: ThemeMode) => {
        if (mode === 'light' && palette === 'blackhole') setPalette('lab');
        setThemeState(mode);
      },
      toggleTheme: () => {
        if (palette === 'blackhole') setPalette('lab');
        setThemeState(shown === 'light' ? 'dark' : 'light');
      },
    }),
    [palette, shown],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
