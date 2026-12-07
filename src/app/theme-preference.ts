// React に依存しないテーマ設定の保存形式。React を読み込まない区ページ（src/ward-page）とアプリで共有する。
export type Theme = 'light' | 'dark';

export type ThemePreference = Theme | 'system';

export const THEME_STORAGE_KEY = 'find-daycare:theme';

export function parseTheme(value: unknown): Theme | null {
  return value === 'light' || value === 'dark' ? value : null;
}

// ブラウザ UI の配色。index.css の --surface と、index.html / ward-page.html の theme-color と揃える。
export const THEME_COLORS: Readonly<Record<Theme, string>> = { light: '#ffffff', dark: '#191c29' };

// 手動選択中は media 条件によらず選んだ配色にし、システムに戻すと media ごとの既定値へ戻す。
export function syncThemeColor(stored: Theme | null): void {
  if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const media = meta.getAttribute('media') ?? '';
    const theme = stored ?? (media.includes('dark') ? 'dark' : media.includes('light') ? 'light' : null);
    if (theme) meta.content = THEME_COLORS[theme];
  }
}
