import * as v from 'valibot';
import { getDataset } from './dataset.ts';
import { ToolError } from './tool-error.ts';
import { TOOLS } from './tools.ts';
import type { WalkingOptions } from './walking.ts';

export type McpOptions = WalkingOptions;

const SUPPORTED_PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26'];
const LATEST_PROTOCOL_VERSION = SUPPORTED_PROTOCOL_VERSIONS[0];

const SERVER_INFO = { name: 'osaka-hoiku-map', version: '1.0.0' };

const INSTRUCTIONS =
  '大阪市24区の保育施設の空き状況（各区の公表データ）を調べるサーバーです。区の id は list_wards、施設探しは search_facilities、詳細は get_facility で調べます。駅・住所・座標を origin に渡すと、実際の道路網での徒歩時間と道のりで並べ替えます。利用調整の点数は calculate_osaka_score、申込みの流れや日程は get_application_guide で確認できます。空き人数は公表時点の予定人数なので、回答では時点（vacancyAsOf）と施設ページの URL を添えてください。';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id',
  'Access-Control-Expose-Headers': 'MCP-Protocol-Version',
};

type JsonRpcId = string | number | null;
type JsonRpcResponse =
  | { jsonrpc: '2.0'; id: JsonRpcId; result: unknown }
  | { jsonrpc: '2.0'; id: JsonRpcId; error: { code: number; message: string } };

const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;

const rpcError = (id: JsonRpcId, code: number, message: string): JsonRpcResponse => ({
  jsonrpc: '2.0',
  id,
  error: { code, message },
});

const MessageSchema = v.object({
  jsonrpc: v.literal('2.0'),
  id: v.optional(v.union([v.string(), v.number()])),
  method: v.string(),
  params: v.optional(v.record(v.string(), v.unknown())),
});

const InitializeParamsSchema = v.object({ protocolVersion: v.optional(v.string()) });
const CallParamsSchema = v.object({
  name: v.string(),
  arguments: v.optional(v.record(v.string(), v.unknown())),
});

/** JSON-RPC のエラーとして返す、要求そのものの誤り */
class RpcError extends Error {
  readonly code: number;
  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

/** 1回の HTTP 要求の中で共有する状態。initialize で決めた版を応答ヘッダに使う */
interface Exchange {
  options: McpOptions;
  protocolVersion: string;
}

type Method = (params: Record<string, unknown> | undefined, exchange: Exchange) => unknown;

const METHODS: Record<string, Method> = {
  initialize(params, exchange) {
    const requested = v.safeParse(InitializeParamsSchema, params ?? {});
    const version = requested.success ? requested.output.protocolVersion : undefined;
    exchange.protocolVersion = version && SUPPORTED_PROTOCOL_VERSIONS.includes(version) ? version : LATEST_PROTOCOL_VERSION;
    return {
      protocolVersion: exchange.protocolVersion,
      capabilities: { tools: {} },
      serverInfo: SERVER_INFO,
      instructions: INSTRUCTIONS,
    };
  },
  ping: () => ({}),
  'tools/list': () => ({
    tools: Object.values(TOOLS).map(({ name, title, description, inputSchema, annotations }) => ({
      name,
      title,
      description,
      inputSchema,
      annotations,
    })),
  }),
  async 'tools/call'(params, { options }) {
    const call = v.safeParse(CallParamsSchema, params);
    if (!call.success) throw new RpcError(INVALID_PARAMS, 'tools/call には name が必要です');
    const tool = Object.hasOwn(TOOLS, call.output.name) ? TOOLS[call.output.name] : undefined;
    if (!tool) throw new RpcError(INVALID_PARAMS, `Unknown tool: ${call.output.name}`);
    try {
      const result = await tool.call(call.output.arguments ?? {}, { ...options, dataset: getDataset() });
      return { content: [{ type: 'text', text: result.text }], structuredContent: result.structuredContent };
    } catch (error) {
      if (!(error instanceof ToolError)) console.error(`MCP ツール ${tool.name} の実行に失敗しました`, error);
      const text =
        error instanceof ToolError ? error.message : 'ツールの実行中にエラーが起きました。時間をおいて再度お試しください。';
      return { content: [{ type: 'text', text }], isError: true };
    }
  },
};

async function handleMessage(raw: unknown, exchange: Exchange): Promise<JsonRpcResponse | null> {
  const parsed = v.safeParse(MessageSchema, raw);
  if (!parsed.success) {
    // クライアントからの応答（result / error だけを持つ）には返事をしない
    if (typeof raw === 'object' && raw !== null && !('method' in raw) && ('result' in raw || 'error' in raw)) return null;
    const id = typeof raw === 'object' && raw !== null && 'id' in raw ? raw.id : null;
    return rpcError(typeof id === 'string' || typeof id === 'number' ? id : null, INVALID_REQUEST, 'Invalid Request');
  }
  const { id, method, params } = parsed.output;
  // 通知（id なし）は応答しない。notifications/initialized や notifications/cancelled もここで受け流す
  if (id === undefined) return null;
  const handler = Object.hasOwn(METHODS, method) ? METHODS[method] : undefined;
  if (!handler) return rpcError(id, METHOD_NOT_FOUND, `Method not found: ${method}`);
  try {
    return { jsonrpc: '2.0', id, result: await handler(params, exchange) };
  } catch (error) {
    if (error instanceof RpcError) return rpcError(id, error.code, error.message);
    console.error(`MCP メソッド ${method} の処理に失敗しました`, error);
    return rpcError(id, -32603, 'Internal error');
  }
}

function respond(status: number, body: unknown, protocolVersion: string, extra?: Record<string, string>): Response {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      ...(body === null ? {} : { 'Content-Type': 'application/json; charset=utf-8' }),
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'MCP-Protocol-Version': protocolVersion,
      ...extra,
    },
  });
}

/**
 * MCP の Streamable HTTP（ステートレス）。セッションを持たず、POST の JSON-RPC にだけ JSON で答える。
 * サーバーから送る通知がないので、GET の SSE ストリームは開かない（405）。
 */
export async function handleMcpRequest(request: Request, options: McpOptions): Promise<Response> {
  const headerVersion = request.headers.get('MCP-Protocol-Version');
  const exchange: Exchange = {
    options,
    protocolVersion:
      headerVersion && SUPPORTED_PROTOCOL_VERSIONS.includes(headerVersion) ? headerVersion : LATEST_PROTOCOL_VERSION,
  };
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (request.method !== 'POST') return respond(405, null, exchange.protocolVersion, { Allow: 'POST, OPTIONS' });
  if (!request.headers.get('Content-Type')?.toLowerCase().includes('application/json'))
    return respond(415, rpcError(null, INVALID_REQUEST, 'Content-Type must be application/json'), exchange.protocolVersion);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return respond(400, rpcError(null, PARSE_ERROR, 'Parse error'), exchange.protocolVersion);
  }
  if (Array.isArray(body)) {
    if (body.length === 0) return respond(400, rpcError(null, INVALID_REQUEST, 'Invalid Request'), exchange.protocolVersion);
    const responses: JsonRpcResponse[] = [];
    for (const message of body) {
      const response = await handleMessage(message, exchange);
      if (response) responses.push(response);
    }
    return responses.length > 0
      ? respond(200, responses, exchange.protocolVersion)
      : respond(202, null, exchange.protocolVersion);
  }
  const response = await handleMessage(body, exchange);
  return response ? respond(200, response, exchange.protocolVersion) : respond(202, null, exchange.protocolVersion);
}
