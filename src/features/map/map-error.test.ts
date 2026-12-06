import { describe, expect, it, vi } from 'vitest';
import { MAP_FAILURE_COPY, createMapErrorTracker, isWebGLSupported, type MapFailureReason } from './map-error';

type ProbeContext = { getExtension: () => { loseContext: () => void } | null };

function canvasWith(contexts: Partial<Record<'webgl2' | 'webgl', ProbeContext>>) {
  return { getContext: (kind: 'webgl2' | 'webgl') => contexts[kind] ?? null };
}

describe('isWebGLSupported', () => {
  it('document がない環境では false', () => {
    expect(isWebGLSupported()).toBe(false);
  });

  it('キャンバスを作れなければ false', () => {
    expect(isWebGLSupported(() => null)).toBe(false);
  });

  it('WebGL2 が使えれば true を返し、確認用の文脈を手放す', () => {
    const loseContext = vi.fn();
    const gl = { getExtension: vi.fn(() => ({ loseContext })) };
    expect(isWebGLSupported(() => canvasWith({ webgl2: gl }))).toBe(true);
    expect(gl.getExtension).toHaveBeenCalledWith('WEBGL_lose_context');
    expect(loseContext).toHaveBeenCalledTimes(1);
  });

  it('WebGL2 がなくても WebGL1 があれば true', () => {
    const gl = { getExtension: vi.fn(() => null) };
    expect(isWebGLSupported(() => canvasWith({ webgl: gl }))).toBe(true);
  });

  it('どちらの文脈も作れなければ false', () => {
    expect(isWebGLSupported(() => canvasWith({}))).toBe(false);
  });

  it('文脈の作成で例外が出たら false', () => {
    const canvas = {
      getContext: (): null => {
        throw new Error('blocked');
      },
    };
    expect(isWebGLSupported(() => canvas)).toBe(false);
  });
});

describe('createMapErrorTracker', () => {
  const tileError = { sourceId: 'basemap', error: { name: 'AJAXError', message: 'Internal Server Error', status: 500 } };

  it('中断したリクエストは無視する', () => {
    const tracker = createMapErrorTracker({ tileErrorThreshold: 1 });
    expect(tracker.recordError({ sourceId: 'basemap', error: { name: 'AbortError', message: '' } })).toBeNull();
    expect(tracker.recordError({ sourceId: 'basemap', error: { message: 'The request was aborted' } })).toBeNull();
  });

  it('WebGL の初期化失敗はすぐに webgl-unsupported を返す', () => {
    const tracker = createMapErrorTracker();
    expect(tracker.recordError({ error: { message: 'Failed to initialize WebGL' } })).toBe('webgl-unsupported');
    expect(tracker.recordError({ error: { message: 'WebGL context could not be created' } })).toBe('webgl-unsupported');
  });

  it('地図データの取得失敗が続くと閾値で map-error を返す', () => {
    const tracker = createMapErrorTracker();
    expect(tracker.recordError(tileError)).toBeNull();
    expect(tracker.recordError(tileError)).toBeNull();
    expect(tracker.recordError(tileError)).toBe('map-error');
  });

  it.each([
    { name: 'HTTP エラー', event: { error: { message: 'Not Found', status: 404 } } },
    { name: 'fetch 失敗', event: { error: { name: 'TypeError', message: 'Failed to fetch' } } },
    { name: 'Safari の取得失敗', event: { error: { name: 'TypeError', message: 'Load failed' } } },
    { name: 'AJAXError', event: { error: { name: 'AJAXError', message: '' } } },
    { name: 'スタイルの失敗', event: { error: { message: 'style is invalid' } } },
  ])('$name は致命的な失敗として数える', ({ event }) => {
    expect(createMapErrorTracker({ tileErrorThreshold: 1 }).recordError(event)).toBe('map-error');
  });

  it('致命的でないエラーは数えない', () => {
    const tracker = createMapErrorTracker({ tileErrorThreshold: 1 });
    expect(tracker.recordError({ sourceId: 'facilities', error: { message: 'Image "x" could not be loaded' } })).toBeNull();
    expect(tracker.recordError({})).toBeNull();
  });

  it('basemap が読み込めたら連続回数を戻す', () => {
    const tracker = createMapErrorTracker({ tileErrorThreshold: 2 });
    expect(tracker.recordError(tileError)).toBeNull();
    tracker.recordSourceLoaded('facilities');
    expect(tracker.recordError(tileError)).toBe('map-error');
    tracker.recordSourceLoaded('basemap');
    expect(tracker.recordError(tileError)).toBeNull();
  });

  it('reset で連続回数を戻す', () => {
    const tracker = createMapErrorTracker({ tileErrorThreshold: 2 });
    tracker.recordError(tileError);
    tracker.reset();
    expect(tracker.recordError(tileError)).toBeNull();
  });
});

describe('MAP_FAILURE_COPY', () => {
  const reasons: MapFailureReason[] = ['chunk-load', 'webgl-unsupported', 'webgl-context-lost', 'map-error', 'render-error'];

  it.each(reasons)('%s は見出し・説明・操作名をもち、一覧が使えることを伝える', (reason) => {
    const copy = MAP_FAILURE_COPY[reason];
    expect(copy.title).not.toBe('');
    expect(copy.actionLabel).not.toBe('');
    expect(copy.detail).toContain('施設一覧・絞り込み・候補リストはこのまま使えます。');
  });
});
