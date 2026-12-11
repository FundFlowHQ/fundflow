export type ThemeId =
  | 'light'
  | 'dark'
  | 'ocean'
  | 'forest'
  | 'sunset'
  | 'royal'
  | 'rose';

export interface ThemeOption {
  id: ThemeId;
  label: string;
  description: string;
  /** Whether this theme uses the dark-mode component variants. */
  dark: boolean;
  /** Preview swatch colours: [background, surface, accent]. */
  swatch: [string, string, string];
}

export const THEMES: ThemeOption[] = [
  { id: 'light', label: 'Bright', description: 'Classic light', dark: false, swatch: ['#ffffff', '#f3f4f6', '#2563eb'] },
  { id: 'dark', label: 'Dark', description: 'Classic dark', dark: true, swatch: ['#030712', '#111827', '#3b82f6'] },
  { id: 'ocean', label: 'Ocean', description: 'Deep blue dark', dark: true, swatch: ['#04121f', '#0b2a42', '#38bdf8'] },
  { id: 'forest', label: 'Forest', description: 'Deep green dark', dark: true, swatch: ['#061510', '#123527', '#34d399'] },
  { id: 'sunset', label: 'Sunset', description: 'Warm light', dark: false, swatch: ['#fff7ed', '#ffedd5', '#ea580c'] },
  { id: 'royal', label: 'Royal', description: 'Purple dark', dark: true, swatch: ['#150826', '#2e1065', '#a78bfa'] },
  { id: 'rose', label: 'Rose', description: 'Soft pink light', dark: false, swatch: ['#fff1f2', '#ffe4e6', '#e11d48'] },
];

export const THEME_STORAGE_KEY = 'fundflow-theme';
export const THEME_EVENT = 'fundflow-theme-change';

export function isThemeId(value: string | null): value is ThemeId {
  return THEMES.some((t) => t.id === value);
}

export function themeOption(id: ThemeId): ThemeOption {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

/** Saved theme, falling back to the system colour scheme. Client only. */
export function getInitialTheme(): ThemeId {
  const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (isThemeId(saved)) return saved;
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

export function applyTheme(id: ThemeId, persist = true) {
  const root = document.documentElement;
  root.dataset.theme = id;
  root.classList.toggle('dark', themeOption(id).dark);
  root.classList.toggle('light', !themeOption(id).dark);
  if (persist) {
    window.localStorage.setItem(THEME_STORAGE_KEY, id);
    window.dispatchEvent(new CustomEvent<ThemeId>(THEME_EVENT, { detail: id }));
  }
}
