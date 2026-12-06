export type MapFailureReason = 'chunk-load' | 'webgl-unsupported' | 'webgl-context-lost' | 'map-error' | 'render-error';

interface MapFailureCopy {
  title: string;
  detail: string;
  actionLabel: string;
}

const STILL_USABLE = '施設一覧・絞り込み・候補リストはこのまま使えます。';

export const MAP_FAILURE_COPY: Record<MapFailureReason, MapFailureCopy> = {
  'chunk-load': {
    title: '地図を読み込めませんでした',
    detail: `通信状況を確認して、もう一度お試しください。${STILL_USABLE}`,
    actionLabel: '地図を再読み込み',
  },
  'webgl-unsupported': {
    title: 'この環境では地図を表示できません',
    detail: `ブラウザで WebGL が使えないため、地図を描画できません。${STILL_USABLE}`,
    actionLabel: '地図をもう一度試す',
  },
  'webgl-context-lost': {
    title: '地図の描画が中断されました',
    detail: `ブラウザの描画機能が一時的に使えなくなりました。${STILL_USABLE}`,
    actionLabel: '地図を再表示',
  },
  'map-error': {
    title: '地図データを読み込めませんでした',
    detail: `地図の背景データを取得できませんでした。${STILL_USABLE}`,
    actionLabel: '地図を再読み込み',
  },
  'render-error': {
    title: '地図の表示中にエラーが発生しました',
    detail: `地図を表示し直してください。${STILL_USABLE}`,
    actionLabel: '地図を再表示',
  },
};

/** isWebGLSupported が使うキャンバスの部分。 */
interface WebGLProbeCanvas {
  getContext(contextId: 'webgl2' | 'webgl'): { getExtension(name: 'WEBGL_lose_context'): { loseContext(): void } | null } | null;
}

export function isWebGLSupported(
  createCanvas: () => WebGLProbeCanvas | null = () => (typeof document === 'undefined' ? null : document.createElement('canvas')),
): boolean {
  try {
    const canvas = createCanvas();
    const gl = canvas ? (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) : null;
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/** MapLibre の ErrorEvent のうち判定に使う部分。 */
export interface MapErrorLike {
  error?: { name?: string; message?: string; status?: number } | null;
  sourceId?: string;
}

const BASEMAP_SOURCE_ID = 'basemap';
const NETWORK_ERROR = /failed to fetch|load failed|networkerror|ajaxerror/i;

export function createMapErrorTracker({ tileErrorThreshold = 3 }: { tileErrorThreshold?: number } = {}) {
  let consecutiveErrors = 0;
  return {
    recordError(event: MapErrorLike): MapFailureReason | null {
      const name = event.error?.name ?? '';
      const message = event.error?.message ?? '';
      if (name === 'AbortError' || /abort/i.test(message)) return null;
      if (/webgl|failed to initialize/i.test(message)) return 'webgl-unsupported';
      const status = event.error?.status ?? 0;
      const fatal =
        event.sourceId === BASEMAP_SOURCE_ID ||
        status >= 400 ||
        NETWORK_ERROR.test(`${name} ${message}`) ||
        /style/i.test(message);
      if (!fatal) return null;
      consecutiveErrors += 1;
      return consecutiveErrors >= tileErrorThreshold ? 'map-error' : null;
    },
    recordSourceLoaded(sourceId?: string) {
      if (sourceId === BASEMAP_SOURCE_ID) consecutiveErrors = 0;
    },
    reset() {
      consecutiveErrors = 0;
    },
  };
}
