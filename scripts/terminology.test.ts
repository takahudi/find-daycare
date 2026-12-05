import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = fileURLToPath(new URL('../', import.meta.url));

const AVOID_TERMS = [
  'カテゴリ',
  'タイプ',
  'ライセンス',
  '無認可',
  '企業型',
  '企業内保育',
  '空き枠',
  '空き数',
  '一般枠',
  '更新日',
  '古いデータ',
] as const;

const HOIKUEN_ALLOWLIST = new Set([
  'scripts/seo/facility-page.ts',
  'scripts/seo/guide-page.ts',
  'scripts/seo/og-image.ts',
  'scripts/seo/site.ts',
  'scripts/seo/top-page.ts',
  'scripts/seo/ward-page.ts',
  'src/features/dataset/SiteTitle.tsx',
]);

const sourceFiles = [...globSync('src/**/*.{ts,tsx}', { cwd: repoRoot }), ...globSync('scripts/seo/**/*.ts', { cwd: repoRoot })]
  .map((file) => file.replaceAll('\\', '/'))
  .filter((file) => !file.endsWith('.test.ts') && !file.endsWith('.test.tsx') && !file.startsWith('src/data/'))
  .sort();

describe('UI・SEO ソースの用語', () => {
  it('避ける用語を使わない', () => {
    const violations: string[] = [];
    for (const file of sourceFiles) {
      const source = readFileSync(path.join(repoRoot, file), 'utf8');
      for (const term of AVOID_TERMS) {
        if (source.includes(term)) violations.push(`${file}: ${term}`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('「保育園」は検索の入口となるファイルにだけ使う', () => {
    const violations: string[] = [];
    for (const file of sourceFiles) {
      if (HOIKUEN_ALLOWLIST.has(file)) continue;
      const source = readFileSync(path.join(repoRoot, file), 'utf8');
      if (source.includes('保育園')) violations.push(file);
    }
    expect(violations).toEqual([]);
  });
});
