import type { Dataset } from '../../src/schema.ts';
import { SITE_ORIGIN, escapeHtml } from './site.ts';
import { wardPath } from './ward-page.ts';

interface SitemapEntry {
  path: string;
  /** YYYY-MM-DD */
  lastmod: string;
}

const latest = (dates: readonly string[]) => dates.reduce((a, b) => (a > b ? a : b));

export function sitemapEntries(data: Dataset): SitemapEntry[] {
  return [
    { path: '/', lastmod: latest(data.wards.map((w) => w.snapshot)) },
    ...data.wards.map((w) => ({ path: wardPath(w), lastmod: w.snapshot })),
  ];
}

export function renderSitemap(entries: readonly SitemapEntry[]): string {
  const urls = entries.map(
    (e) => `  <url>\n    <loc>${escapeHtml(SITE_ORIGIN + e.path)}</loc>\n    <lastmod>${e.lastmod}</lastmod>\n  </url>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>
`;
}
