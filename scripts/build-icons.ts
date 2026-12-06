// public/ のファビコン・ホーム画面用アイコンを 1 つの SVG 定義から生成する。`pnpm icons:build` で実行する。
import { writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

export const PNG_ICON_SPECS = [
  { file: 'apple-touch-icon.png', size: 180 },
  { file: 'icon-192.png', size: 192 },
  { file: 'icon-512.png', size: 512 },
] as const;

// PNG は iOS やマスク可能アイコンが角を切り抜くため、角丸なしの正方形で塗りつぶす。
export function renderIconSvg({ rounded }: { rounded: boolean }): string {
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">',
    '<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1a7187"/><stop offset="100%" stop-color="#114b5a"/></linearGradient></defs>',
    `<rect width="64" height="64"${rounded ? ' rx="14"' : ''} fill="url(#bg)"/>`,
    '<path d="M32 11.5c1.3 0 2.6.5 3.6 1.4l13.2 11.6c1.5 1.3 1.7 3.7.4 5.2-.7.8-1.6 1.3-2.6 1.3h-.8v4.2c0 6.8-7.4 13.7-12.1 17.8a2.6 2.6 0 0 1-3.4 0c-4.7-4.1-12.1-11-12.1-17.8V31h-.8c-1 0-1.9-.5-2.6-1.3-1.3-1.5-1.1-3.9.4-5.2l13.2-11.6c1-.9 2.3-1.4 3.6-1.4Z" fill="#fff"/>',
    '<circle cx="32" cy="32.5" r="7.4" fill="#227848"/>',
    '</svg>\n',
  ].join('');
}

export function renderIconPng(size: number): Uint8Array {
  return new Resvg(renderIconSvg({ rounded: false }), { fitTo: { mode: 'width', value: size } }).render().asPng();
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const publicDir = new URL('../public/', import.meta.url);
  writeFileSync(new URL('favicon.svg', publicDir), renderIconSvg({ rounded: true }));
  for (const { file, size } of PNG_ICON_SPECS) writeFileSync(new URL(file, publicDir), renderIconPng(size));
  console.log(`wrote favicon.svg and ${PNG_ICON_SPECS.length} PNG icons to ${fileURLToPath(publicDir)}`);
}
