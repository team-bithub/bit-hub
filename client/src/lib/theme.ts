/**
 * Light / dark theme. The choice is kept in localStorage; with no choice yet, the device's
 * setting decides. index.html applies it before the first paint, so pages never flash white.
 */
export type Theme = 'light' | 'dark';

export const THEME_KEY = 'bithub-theme';

export function storedTheme(): Theme | null {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === 'light' || v === 'dark' ? v : null;
  } catch {
    return null;
  }
}

export function systemTheme(): Theme {
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

export function currentTheme(): Theme {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

export function applyTheme(theme: Theme, remember = true) {
  document.documentElement.classList.toggle('dark', theme === 'dark');
  if (!remember) return;
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Private mode: the choice lasts until the tab closes.
  }
}
