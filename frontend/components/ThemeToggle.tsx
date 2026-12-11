'use client';
import { useEffect, useState } from 'react';
import {
  THEME_EVENT,
  applyTheme,
  getInitialTheme,
  themeOption,
  type ThemeId,
} from '@/lib/theme';
import Tooltip from '@/components/Tooltip';

export default function ThemeToggle() {
  const [theme, setTheme] = useState<ThemeId | null>(null);

  useEffect(() => {
    const initial = getInitialTheme();
    setTheme(initial);
    applyTheme(initial, false);
    const onTheme = (e: Event) => setTheme((e as CustomEvent<ThemeId>).detail);
    window.addEventListener(THEME_EVENT, onTheme);
    return () => window.removeEventListener(THEME_EVENT, onTheme);
  }, []);

  function toggle() {
    // Quick toggle between the classic bright/dark themes; the full
    // seven-theme picker lives in the settings menu.
    const next: ThemeId = theme && themeOption(theme).dark ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
  }

  return (
    <Tooltip label={theme && themeOption(theme).dark ? 'Switch to bright mode (more themes in Settings)' : 'Switch to dark mode (more themes in Settings)'} position="bottom">
    <button
      onClick={toggle}
      aria-label={theme && themeOption(theme).dark ? 'Switch to bright mode' : 'Switch to dark mode'}
      className="flex items-center justify-center w-11 h-11 min-h-[44px] rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-900 transition-colors text-gray-700 dark:text-gray-300"
    >
      {theme && themeOption(theme).dark ? (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v2m0 14v2m9-9h-2M5 12H3m14.5-6.5L16 7M8 17l-1.5 1.5M17.5 17.5L16 16M8 8L6.5 6.5M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
        </svg>
      ) : (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12.8A9 9 0 1111.2 3 7 7 0 0021 12.8z" />
        </svg>
      )}
    </button>
    </Tooltip>
  );
}
