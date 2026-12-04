import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as v from 'valibot';
import type { Plugin } from 'vite';
import { DatasetSchema, type Dataset } from '../../src/schema.ts';
import { renderSitemap, sitemapEntries } from './sitemap.ts';
import { renderTopPageHead, renderTopPageRoot } from './top-page.ts';

const DATA_FILE = 'src/data/facilities.json';
const HEAD_MARKER = '<!-- seo:head -->';
const ROOT_MARKER = '<!-- seo:root -->';

function replaceMarker(html: string, marker: string, content: string): string {
  if (html.split(marker).length !== 2) throw new Error(`index.html に ${marker} がちょうど1つ必要です`);
  return html.replace(marker, () => content);
}

/**
 * 検索エンジン向けの静的な内容を施設データから生成する。
 * index.html のタイトル・説明・JavaScript 実行前の本文と sitemap.xml を、データ更新に合わせて作り直す。
 */
export function seoPages(): Plugin {
  let dataPath = '';
  const loadData = (): Dataset => v.parse(DatasetSchema, JSON.parse(readFileSync(dataPath, 'utf8')));

  return {
    name: 'find-daycare:seo-pages',
    configResolved(config) {
      dataPath = resolve(config.root, DATA_FILE);
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url !== '/sitemap.xml') return next();
        res.setHeader('Content-Type', 'application/xml; charset=utf-8');
        res.end(renderSitemap(sitemapEntries(loadData())));
      });
    },
    buildStart() {
      this.addWatchFile(dataPath);
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        if (ctx.path !== '/index.html') return html;
        const data = loadData();
        return replaceMarker(replaceMarker(html, HEAD_MARKER, renderTopPageHead(data)), ROOT_MARKER, renderTopPageRoot(data));
      },
    },
    generateBundle() {
      if (this.environment.name !== 'client') return;
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: renderSitemap(sitemapEntries(loadData())) });
    },
  };
}
