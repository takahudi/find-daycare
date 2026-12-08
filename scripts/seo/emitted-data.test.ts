import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { build } from 'vite';
import { expect, it } from 'vitest';
import { seoPages } from './plugin.ts';

it('emits minified facility JSON with the original dataset content', async () => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const result = await build({
    root,
    configFile: false,
    plugins: [react(), seoPages()],
    build: { write: false },
    logLevel: 'silent',
  });
  const outputs = Array.isArray(result) ? result : [result];
  const asset = outputs
    .flatMap((output) => {
      if (!('output' in output)) throw new Error('Expected a completed build');
      return output.output;
    })
    .find((output) => /^assets\/facilities-[^/]+\.json$/.test(output.fileName));
  if (asset?.type !== 'asset' || typeof asset.source !== 'string') throw new Error('Missing facility JSON asset');
  const original = JSON.parse(readFileSync(new URL('../../src/data/facilities.json', import.meta.url), 'utf8'));
  expect(JSON.parse(asset.source)).toEqual(original);
  expect(asset.source).toBe(JSON.stringify(original));
}, 30_000);
