import { handleMcpRequest } from './mcp/protocol.ts';
import { serveTile } from './tiles.ts';

/** wrangler の vars や secret で任意に設定する。wrangler types の Env には現れない */
interface McpEnv {
  /** 設定すると徒歩時間を Google Maps Routes API で求める */
  GOOGLE_MAPS_API_KEY?: string;
  /** OSRM 互換の徒歩ルートサーバー（既定は routing.openstreetmap.de の foot） */
  WALKING_ROUTER_URL?: string;
}

export default {
  fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    const waitUntil = (promise: Promise<unknown>) => ctx.waitUntil(promise);
    if (pathname.startsWith('/map/tiles/')) {
      return serveTile(request, env.MAP_TILES, { cache: caches.default, waitUntil });
    }
    if (pathname === '/mcp') {
      return handleMcpRequest(request, {
        // workerd のグローバル fetch はレシーバが options に束縛されると Illegal invocation になるため包んで渡す
        fetch: (...args) => fetch(...args),
        googleMapsApiKey: env.GOOGLE_MAPS_API_KEY,
        osrmBaseUrl: env.WALKING_ROUTER_URL,
        cache: caches.default,
        waitUntil,
      });
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env & McpEnv>;
