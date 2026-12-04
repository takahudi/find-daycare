import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as v from 'valibot';
import type { Plugin } from 'vite';
import { DatasetSchema, type Dataset } from '../../src/schema.ts';
import { renderSitemap, sitemapEntries } from './sitemap.ts';
import { renderTopPageHead, renderTopPageRoot } from './top-page.ts';
import { renderWardPageBody, renderWardPageHead, wardPath } from './ward-page.ts';

const DATA_FILE = 'src/data/facilities.json';
/** 区ページのひな形。Vite が CSS と JS を処理したあと、区ごとの `<id>/index.html` に複製して自身は出力しない */
const WARD_TEMPLATE = 'ward-page.html';
const HEAD_MARKER = '<!-- seo:head -->';
const ROOT_MARKER = '<!-- seo:root -->';
const BODY_MARKER = '<!-- seo:body -->';

function replaceMarker(html: string, marker: string, content: string): string {
  if (html.split(marker).length !== 2) throw new Error(`HTML に ${marker} がちょうど1つ必要です`);
  return html.replace(marker, () => content);
}

function fillWardPage(template: string, data: Dataset, ward: Dataset['wards'][number]): string {
  return replaceMarker(
    replaceMarker(template, HEAD_MARKER, renderWardPageHead(data, ward)),
    BODY_MARKER,
    renderWardPageBody(data, ward),
  );
}

/**
 * 検索エンジン向けの静的な内容を施設データから生成する。
 * index.html のタイトル・説明・JavaScript 実行前の本文、区ごとの静的ページ（/<区ID>/）と sitemap.xml を、
 * データ更新に合わせて作り直す。
 */
export function seoPages(): Plugin {
  let root = '';
  let dataPath = '';
  const loadData = (): Dataset => v.parse(DatasetSchema, JSON.parse(readFileSync(dataPath, 'utf8')));

  return {
    name: 'find-daycare:seo-pages',
    config(config) {
      const base = resolve(config.root ?? process.cwd());
      // Worker の環境に HTML の入口を渡さないよう、ブラウザ向けの client 環境にだけ設定する
      return {
        environments: {
          client: {
            build: {
              rolldownOptions: {
                input: { main: resolve(base, 'index.html'), 'ward-page': resolve(base, WARD_TEMPLATE) },
              },
            },
          },
        },
      };
    },
    configResolved(config) {
      root = config.root;
      dataPath = resolve(root, DATA_FILE);
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathname = (req.url ?? '').split('?')[0];
        if (pathname === '/sitemap.xml') {
          res.setHeader('Content-Type', 'application/xml; charset=utf-8');
          res.end(renderSitemap(sitemapEntries(loadData())));
          return;
        }
        const data = loadData();
        const ward = data.wards.find((w) => pathname === wardPath(w) || pathname === wardPath(w).slice(0, -1));
        if (!ward) return next();
        if (!pathname.endsWith('/')) {
          res.statusCode = 307;
          res.setHeader('Location', wardPath(ward));
          res.end();
          return;
        }
        server
          .transformIndexHtml(pathname, readFileSync(resolve(root, WARD_TEMPLATE), 'utf8'))
          .then((template) => {
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.end(fillWardPage(template, data, ward));
          })
          .catch(next);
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
    generateBundle: {
      // Vite が HTML を出力したあとに、区ページのひな形を差し替える
      order: 'post',
      handler(_options, bundle) {
        if (this.environment.name !== 'client') return;
        const data = loadData();
        const template = bundle[WARD_TEMPLATE];
        if (template?.type !== 'asset' || typeof template.source !== 'string') {
          throw new Error(`${WARD_TEMPLATE} がビルド結果にありません`);
        }
        delete bundle[WARD_TEMPLATE];
        for (const ward of data.wards) {
          this.emitFile({
            type: 'asset',
            fileName: `${ward.id}/index.html`,
            source: fillWardPage(template.source, data, ward),
          });
        }
        this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: renderSitemap(sitemapEntries(data)) });
      },
    },
  };
}
