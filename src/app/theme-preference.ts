// React に依存しないテーマ設定の保存形式。React を読み込まない区ページ（src/ward-page）とアプリで共有する。
export type Theme = 'light' | 'dark';

export type ThemePreference = Theme | 'system';

export const THEME_STORAGE_KEY = 'find-daycare:theme';

export function parseTheme(value: unknown): Theme | null {
  return value === 'light' || value === 'dark' ? value : null;
}
