import { existsSync, readFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { PNG_ICON_SPECS, renderIconPng, renderIconSvg } from './build-icons.ts';

const publicDir = new URL('../public/', import.meta.url);

function pngSize(png: Uint8Array): { width: number; height: number } {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  // PNG シグネチャ（8 バイト）の直後が IHDR チャンクで、幅と高さが続く。
  expect(new TextDecoder().decode(png.subarray(12, 16))).toBe('IHDR');
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

describe('生成済みアイコン', () => {
  it('favicon.svg は角丸の生成結果と一致する', () => {
    expect(readFileSync(new URL('favicon.svg', publicDir), 'utf8')).toBe(renderIconSvg({ rounded: true }));
  });

  it.each(PNG_ICON_SPECS)('$file は $size×$size の不透明な生成結果と一致する', ({ file, size }) => {
    const png = new Uint8Array(readFileSync(new URL(file, publicDir)));
    expect(pngSize(png)).toEqual({ width: size, height: size });
    expect(png).toEqual(new Uint8Array(renderIconPng(size)));

    // ファイルは同じ描画の PNG なので、その描画の画素で不透明さを確かめる。
    const pixels = new Resvg(renderIconSvg({ rounded: false }), { fitTo: { mode: 'width', value: size } }).render().pixels;
    expect(pixels.length).toBe(size * size * 4);
    for (let alpha = 3; alpha < pixels.length; alpha += 4) {
      if (pixels[alpha] !== 255) expect.fail(`${file}: 透明な画素がある（offset ${alpha}）`);
    }
  });
});

describe('manifest.webmanifest', () => {
  const color = v.pipe(v.string(), v.regex(/^#[0-9a-f]{6}$/));
  const ManifestSchema = v.object({
    name: v.pipe(v.string(), v.nonEmpty()),
    short_name: v.pipe(v.string(), v.nonEmpty(), v.maxLength(12)),
    description: v.pipe(v.string(), v.nonEmpty()),
    lang: v.literal('ja'),
    start_url: v.literal('/'),
    scope: v.literal('/'),
    display: v.literal('standalone'),
    background_color: color,
    theme_color: color,
    icons: v.array(
      v.object({
        src: v.pipe(v.string(), v.startsWith('/')),
        sizes: v.string(),
        type: v.literal('image/png'),
        purpose: v.picklist(['any', 'maskable']),
      }),
    ),
  });
  const manifest = v.parse(ManifestSchema, JSON.parse(readFileSync(new URL('manifest.webmanifest', publicDir), 'utf8')));

  it('192px と 512px のアイコンを any と maskable の両方で示し、参照先が実在して寸法が合う', () => {
    expect(manifest.icons.map(({ sizes, purpose }) => `${sizes} ${purpose}`).sort()).toEqual([
      '192x192 any',
      '192x192 maskable',
      '512x512 any',
      '512x512 maskable',
    ]);
    for (const icon of manifest.icons) {
      const file = new URL(icon.src.replace(/^\//, ''), publicDir);
      expect(existsSync(file), icon.src).toBe(true);
      const { width, height } = pngSize(new Uint8Array(readFileSync(file)));
      expect(`${width}x${height}`).toBe(icon.sizes);
    }
  });
});
