import { describe, expect, it, vi } from 'vitest';
import { createMapLoader } from './map-loader';

describe('createMapLoader', () => {
  it('読み込み済みの値を返し、取り込みは1回だけ行う', async () => {
    const importer = vi.fn(() => Promise.resolve('MapView'));
    const loader = createMapLoader(importer);
    expect(loader.getLoaded()).toBeNull();
    await expect(loader.load()).resolves.toBe('MapView');
    expect(loader.getLoaded()).toBe('MapView');
    await expect(loader.load()).resolves.toBe('MapView');
    expect(importer).toHaveBeenCalledTimes(1);
  });

  it('読み込み中の呼び出しは同じ取り込みを共有する', async () => {
    const importer = vi.fn(() => Promise.resolve('MapView'));
    const loader = createMapLoader(importer);
    const [first, second] = await Promise.all([loader.load(), loader.load()]);
    expect([first, second]).toEqual(['MapView', 'MapView']);
    expect(importer).toHaveBeenCalledTimes(1);
  });

  it('失敗した後の呼び出しは取り込みをやり直す', async () => {
    const importer = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('chunk failed'))
      .mockResolvedValueOnce('MapView');
    const loader = createMapLoader(importer);
    await expect(loader.load()).rejects.toThrow('chunk failed');
    expect(loader.getLoaded()).toBeNull();
    await expect(loader.load()).resolves.toBe('MapView');
    expect(importer).toHaveBeenCalledTimes(2);
  });

  // Vitest は未処理の拒否があると実行を失敗させる。
  it('preload の失敗は未処理の拒否にせず、後の load で再試行できる', async () => {
    const importer = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('chunk failed'))
      .mockResolvedValueOnce('MapView');
    const loader = createMapLoader(importer);
    loader.preload();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(loader.getLoaded()).toBeNull();
    await expect(loader.load()).resolves.toBe('MapView');
    expect(importer).toHaveBeenCalledTimes(2);
  });
});
