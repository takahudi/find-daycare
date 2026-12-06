import { describe, expect, it, vi } from 'vitest';
import indexCss from '../index.css?raw';
import indexHtml from '../../index.html?raw';
import wardPageHtml from '../../ward-page.html?raw';
import { THEME_COLORS, syncThemeColor } from './theme-preference.ts';
import {
  THEME_STORAGE_KEY,
  applyThemePreference,
  initTheme,
  parseTheme,
  readStoredTheme,
  readSystemTheme,
  resolveTheme,
  writeStoredTheme,
} from './theme';

function parseVariables(block: string): Map<string, string> {
  return new Map([...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((match) => [match[1], match[2].trim()]));
}

function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const full =
      hex.length === 4
        ? hex
            .slice(1)
            .split('')
            .map((c) => c + c)
            .join('')
        : hex.slice(1);
    const [red, green, blue] = [0, 2, 4]
      .map((i) => Number.parseInt(full.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

describe('テーマ状態の解決と保存', () => {
  it('保存値が未設定または不正ならシステム設定を使う', () => {
    expect(parseTheme('light')).toBe('light');
    expect(parseTheme('dark')).toBe('dark');
    expect(parseTheme('system')).toBeNull();
    expect(parseTheme(null)).toBeNull();

    expect(resolveTheme(null, 'light')).toBe('light');
    expect(resolveTheme(null, 'dark')).toBe('dark');
    expect(resolveTheme('dark', 'light')).toBe('dark');
    expect(resolveTheme('light', 'dark')).toBe('light');
  });

  it('localStorage の読み書きと例外耐性を保つ', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    });

    expect(readStoredTheme()).toBeNull();
    writeStoredTheme('dark');
    expect(store.get(THEME_STORAGE_KEY)).toBe('dark');
    expect(readStoredTheme()).toBe('dark');
    store.set(THEME_STORAGE_KEY, 'invalid');
    expect(readStoredTheme()).toBeNull();

    // システムに戻すと保存値を消す。
    writeStoredTheme('light');
    writeStoredTheme(null);
    expect(store.has(THEME_STORAGE_KEY)).toBe(false);
    expect(readStoredTheme()).toBeNull();

    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    });
    expect(readStoredTheme()).toBeNull();
    expect(() => writeStoredTheme('light')).not.toThrow();
    expect(readStoredTheme()).toBe('light');
    // ストレージが使えなくてもシステムに戻せばメモリ上の選択を消す。
    expect(() => writeStoredTheme(null)).not.toThrow();
    expect(readStoredTheme()).toBeNull();
    writeStoredTheme('light');
    expect(readStoredTheme()).toBe('light');

    // 後続テストへメモリ上のフォールバックを残さない。
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {},
    });
    writeStoredTheme('dark');
    expect(readStoredTheme()).toBeNull();
  });

  it('documentElement の data-theme 属性を同期する', () => {
    const dataset: Record<string, string | undefined> = {};
    vi.stubGlobal('document', { documentElement: { dataset } });
    vi.stubGlobal('localStorage', {
      getItem: () => 'dark',
    });

    initTheme();
    expect(dataset.theme).toBe('dark');

    applyThemePreference('light');
    expect(dataset.theme).toBe('light');

    applyThemePreference(null);
    expect('theme' in dataset).toBe(false);
  });

  it('theme-color は手動選択中は選んだ配色に揃え、システムに戻すと media ごとの既定値に戻す', () => {
    const metas = [
      { media: '(prefers-color-scheme: light)', content: THEME_COLORS.light },
      { media: '(prefers-color-scheme: dark)', content: THEME_COLORS.dark },
    ].map(({ media, content }) => ({ content, getAttribute: (name: string) => (name === 'media' ? media : null) }));
    vi.stubGlobal('document', { documentElement: { dataset: {} }, querySelectorAll: () => metas });
    const contents = () => metas.map((meta) => meta.content);

    applyThemePreference('dark');
    expect(contents()).toEqual([THEME_COLORS.dark, THEME_COLORS.dark]);

    syncThemeColor('light');
    expect(contents()).toEqual([THEME_COLORS.light, THEME_COLORS.light]);

    applyThemePreference(null);
    expect(contents()).toEqual([THEME_COLORS.light, THEME_COLORS.dark]);

    // document がない環境（SSR・ビルド時）では何もしない。
    vi.stubGlobal('document', undefined);
    expect(() => syncThemeColor('dark')).not.toThrow();
  });

  it('prefers-color-scheme からシステムテーマを読む', () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
    expect(readSystemTheme()).toBe('dark');

    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    expect(readSystemTheme()).toBe('light');
  });
});

describe('テーマ CSS トークン', () => {
  const lightVars = parseVariables(/:root\s*\{([^}]+)\}/.exec(indexCss)![1]);
  const darkAttrVars = parseVariables(/:root\[data-theme='dark'\]\s*\{([^}]+)\}/.exec(indexCss)![1]);
  const darkMediaVars = parseVariables(
    /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root:not\(\[data-theme='light'\]\)\s*\{([^}]+)\}/.exec(indexCss)![1],
  );
  const resolvedThemes = {
    light: lightVars,
    dark: new Map([...lightVars, ...darkAttrVars]),
  } as const;

  it('theme-color は --surface と、両テンプレートの meta 既定値に一致する', () => {
    const hex = (value: string) =>
      value.length === 4
        ? '#' +
          value
            .slice(1)
            .split('')
            .map((c) => c + c)
            .join('')
        : value;
    expect(hex(resolvedThemes.light.get('--surface')!)).toBe(THEME_COLORS.light);
    expect(hex(resolvedThemes.dark.get('--surface')!)).toBe(THEME_COLORS.dark);
    for (const html of [indexHtml, wardPageHtml]) {
      const metas = [...html.matchAll(/<meta name="theme-color" content="([^"]+)" media="\(prefers-color-scheme: (\w+)\)" \/>/g)];
      expect(Object.fromEntries(metas.map((match) => [match[2], match[1]]))).toEqual(THEME_COLORS);
    }
  });

  it('手動ダークとシステムダークで同じトークンを定義する', () => {
    expect([...darkAttrVars.entries()]).toEqual([...darkMediaVars.entries()]);
  });

  it('ダークモードで上書きするトークンはすべてライト（:root）にも存在する', () => {
    for (const key of darkAttrVars.keys()) {
      expect(lightVars.has(key), key).toBe(true);
    }
  });

  it.each(['light', 'dark'] as const)('%s モードの主要な文字色と背景色が WCAG AA を満たす', (mode) => {
    const vars = resolvedThemes[mode];
    const v = (name: string) => {
      const value = vars.get(name);
      expect(value, `${mode}: ${name}`).toBeDefined();
      return value!;
    };
    const normalPairs: [string, string, string][] = [
      ['ink on surface', v('--ink'), v('--surface')],
      ['ink on bg', v('--ink'), v('--bg')],
      ['muted on surface', v('--muted'), v('--surface')],
      ['muted on bg', v('--muted'), v('--bg')],
      ['muted on full-bg', v('--muted'), v('--full-bg')],
      ['on-accent on accent', v('--on-accent'), v('--accent')],
      ['on-fill on accent-fill', v('--on-fill'), v('--accent-fill')],
      ['accent-ink on surface', v('--accent-ink'), v('--surface')],
      ['accent-ink on bg', v('--accent-ink'), v('--bg')],
      ['accent-ink on accent-bg', v('--accent-ink'), v('--accent-bg')],
      ['open on surface', v('--open'), v('--surface')],
      ['open on bg', v('--open'), v('--bg')],
      ['open on open-bg', v('--open'), v('--open-bg')],
      ['full on full-bg', v('--full'), v('--full-bg')],
      ['full on na-stripe-a', v('--full'), v('--na-stripe-a')],
      ['full on na-stripe-b', v('--full'), v('--na-stripe-b')],
      ['on-fill on nursery', v('--on-fill'), v('--nursery')],
      ['nursery-ink on nursery-bg', v('--nursery-ink'), v('--nursery-bg')],
      ['on-fill on kodomoen', v('--on-fill'), v('--kodomoen')],
      ['kodomoen-ink on kodomoen-bg', v('--kodomoen-ink'), v('--kodomoen-bg')],
      ['on-fill on community', v('--on-fill'), v('--community')],
      ['community-ink on community-bg', v('--community-ink'), v('--community-bg')],
      ['on-fill on kigyo', v('--on-fill'), v('--kigyo')],
      ['kigyo-ink on kigyo-bg', v('--kigyo-ink'), v('--kigyo-bg')],
      ['unlicensed on unlicensed-bg', v('--unlicensed'), v('--unlicensed-bg')],
      ['error on surface', v('--error'), v('--surface')],
    ];
    for (const [label, fg, bg] of normalPairs) {
      expect(contrast(fg, bg), `${mode}: ${label}`).toBeGreaterThanOrEqual(4.5);
    }
    // SiteTitle の見出し span（1.35rem 太字）は WCAG AA Large 基準（3:1）、ダークは 4.5:1 以上を維持する。
    expect(contrast(v('--accent'), v('--surface')), `${mode}: accent on surface`).toBeGreaterThanOrEqual(
      mode === 'dark' ? 4.5 : 3,
    );
  });
});
