export type Theme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'benjamin-bettin-theme';

export function themeInitScript(): string {
  return `document.documentElement.classList.remove('light');document.documentElement.classList.add('dark');`;
}
