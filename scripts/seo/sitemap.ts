import type { Dataset } from '../../src/schema.ts';
import { AI_GUIDE_LASTMOD } from './ai-page.ts';
import { GUIDE_LASTMOD } from './guide-content.ts';
import { AI_GUIDE_PATH, GUIDE_PATH, facilityPath, wardPath } from './shared.ts';
import { SITE_ORIGIN, escapeHtml } from './site.ts';

interface SitemapEntry {
  path: string;
  /** YYYY-MM-DD */
  lastmod: string;
}

const latest = (dates: readonly string[]) => dates.reduce((a, b) => (a > b ? a : b));

export function sitemapEntries(data: Dataset): SitemapEntry[] {
  const snapshotByWard = new Map(data.wards.map((w) => [w.id, w.snapshot]));
  const latestSnapshot = latest(data.wards.map((w) => w.snapshot));
  return [
    { path: '/', lastmod: latestSnapshot },
    { path: GUIDE_PATH, lastmod: GUIDE_LASTMOD },
    { path: AI_GUIDE_PATH, lastmod: AI_GUIDE_LASTMOD },
    ...data.wards.map((w) => ({ path: wardPath(w), lastmod: w.snapshot })),
    ...data.facilities.map((f) => ({
      path: facilityPath(f),
      lastmod: snapshotByWard.get(f.ward) ?? latestSnapshot,
    })),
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
