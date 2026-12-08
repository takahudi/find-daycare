import { readFileSync } from 'node:fs';
import * as v from 'valibot';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderLlmsTxt } from '../../scripts/seo/llms.ts';
import { distanceMeters } from '../../src/lib/geo.ts';
import { DatasetSchema } from '../../src/schema.ts';
import { handleMcpRequest } from './protocol.ts';
import type { McpOptions } from './protocol.ts';

const data = v.parse(DatasetSchema, JSON.parse(readFileSync('src/data/facilities.json', 'utf8')));
const HOMMACHI = { lat: 34.6828, lng: 135.4988 };

const offline = vi.fn<typeof fetch>(async () => {
  throw new Error('テストでは外部へ通信しない');
});

const urlOf = (input: string | URL | Request) => (input instanceof Request ? input.url : input.toString());

const post = (body: unknown, headers?: Record<string, string>) =>
  new Request('https://osaka.hoiku-map.com/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

const RpcResponseSchema = v.object({
  jsonrpc: v.literal('2.0'),
  id: v.nullable(v.union([v.string(), v.number()])),
  result: v.optional(v.unknown()),
  error: v.optional(v.object({ code: v.number(), message: v.string() })),
});

async function rpc(method: string, params?: unknown, options?: Partial<McpOptions>) {
  const response = await handleMcpRequest(post({ jsonrpc: '2.0', id: 1, method, params }), { fetch: offline, ...options });
  expect(response.status).toBe(200);
  return v.parse(RpcResponseSchema, await response.json());
}

const ToolResultSchema = v.object({
  content: v.tuple([v.object({ type: v.literal('text'), text: v.string() })]),
  structuredContent: v.optional(v.unknown()),
  isError: v.optional(v.boolean()),
});

async function toolResult(name: string, args: unknown, options?: Partial<McpOptions>) {
  const { result, error } = await rpc('tools/call', { name, arguments: args }, options);
  expect(error).toBeUndefined();
  return v.parse(ToolResultSchema, result);
}

/** 成功した結果の本文と、schema で確かめた structuredContent を返す */
async function callTool<const S extends v.GenericSchema>(name: string, args: unknown, schema: S, options?: Partial<McpOptions>) {
  const result = await toolResult(name, args, options);
  expect(result.isError).toBeUndefined();
  return { text: result.content[0].text, structured: v.parse(schema, result.structuredContent) };
}

/** 直せる誤りとして isError で返した本文 */
async function callToolError(name: string, args: unknown) {
  const result = await toolResult(name, args);
  expect(result.isError).toBe(true);
  return result.content[0].text;
}

const nullableNumber = v.nullable(v.number());
const FacilityItemSchema = v.object({
  id: v.string(),
  ward: v.string(),
  matchedVacancyTotal: v.number(),
  straightLineMeters: nullableNumber,
  walkingMinutes: nullableNumber,
  walkingMeters: nullableNumber,
  walkingSource: v.nullable(v.string()),
  googleMapsDirectionsUrl: v.optional(v.string()),
  vacanciesByAge: v.array(v.object({ age: v.number(), count: nullableNumber })),
});
const OriginSchema = v.object({ lat: v.number(), lng: v.number(), label: v.string(), resolvedBy: v.string() });
const SearchSchema = v.object({
  totalMatched: v.number(),
  origin: v.nullable(OriginSchema),
  walkingSource: v.nullable(v.string()),
  note: v.optional(v.string()),
  mapUrl: v.string(),
  facilities: v.array(FacilityItemSchema),
});
const ToolListSchema = v.object({
  tools: v.array(
    v.object({
      name: v.string(),
      inputSchema: v.object({ type: v.string() }),
      annotations: v.record(v.string(), v.boolean()),
    }),
  ),
});

/** OSRM Table API の偽物。walkingSecondsFor が返す秒数を、道のりは 80m/分 として返す */
function fakeOsrm(walkingSecondsFor: (index: number, count: number, point: { lat: number; lng: number }) => number) {
  return vi.fn<typeof fetch>(async (input) => {
    const url = new URL(urlOf(input));
    const points = decodeURIComponent(url.pathname.split('/foot/')[1])
      .split(';')
      .map((pair) => pair.split(',').map(Number))
      .map(([lng, lat]) => ({ lat, lng }));
    const destinations = points.slice(1);
    const seconds = destinations.map((p, i) => walkingSecondsFor(i, destinations.length, p));
    return Response.json({ code: 'Ok', durations: [seconds], distances: [seconds.map((s) => (s / 60) * 80)] });
  });
}

const facilityById = (id: string) => data.facilities.find((f) => f.id === id)!;

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('Streamable HTTP', () => {
  it('initialize は対応する版をそのまま返し、知らない版には最新の版を返す', async () => {
    for (const [requested, expected] of [
      ['2025-03-26', '2025-03-26'],
      ['2025-06-18', '2025-06-18'],
      ['2099-01-01', '2025-06-18'],
    ]) {
      const response = await handleMcpRequest(
        post({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: requested, capabilities: {} } }),
        { fetch: offline },
      );
      expect(response.headers.get('MCP-Protocol-Version')).toBe(expected);
      const { result } = v.parse(RpcResponseSchema, await response.json());
      expect(result).toMatchObject({
        protocolVersion: expected,
        capabilities: { tools: {} },
        serverInfo: { name: 'osaka-hoiku-map', version: '1.0.0' },
        instructions: expect.stringContaining('search_facilities'),
      });
    }
  });

  it('応答はキャッシュさせず、CORS と JSON のヘッダを付ける', async () => {
    const response = await handleMcpRequest(post({ jsonrpc: '2.0', id: 'a', method: 'ping' }), { fetch: offline });
    expect(response.status).toBe(200);
    expect(Object.fromEntries(response.headers)).toMatchObject({
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'access-control-allow-origin': '*',
      'mcp-protocol-version': '2025-06-18',
    });
    expect(await response.json()).toEqual({ jsonrpc: '2.0', id: 'a', result: {} });
  });

  it('通知には 202 と空の本文を返す', async () => {
    const response = await handleMcpRequest(post({ jsonrpc: '2.0', method: 'notifications/initialized' }), { fetch: offline });
    expect(response.status).toBe(202);
    expect(await response.text()).toBe('');
  });

  it('GET と POST 以外は 405、OPTIONS は CORS の許可を返す', async () => {
    const get = await handleMcpRequest(new Request('https://osaka.hoiku-map.com/mcp'), { fetch: offline });
    expect(get.status).toBe(405);
    expect(get.headers.get('Allow')).toBe('POST, OPTIONS');
    expect(get.headers.get('Cache-Control')).toBe('no-store');
    expect(get.headers.get('Access-Control-Allow-Origin')).toBe('*');

    const del = await handleMcpRequest(new Request('https://osaka.hoiku-map.com/mcp', { method: 'DELETE' }), { fetch: offline });
    expect(del.status).toBe(405);

    const preflight = await handleMcpRequest(new Request('https://osaka.hoiku-map.com/mcp', { method: 'OPTIONS' }), {
      fetch: offline,
    });
    expect(preflight.status).toBe(204);
    expect(Object.fromEntries(preflight.headers)).toMatchObject({
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'POST, OPTIONS',
      'access-control-allow-headers': 'Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id',
      'access-control-expose-headers': 'MCP-Protocol-Version',
    });
  });

  it('JSON 以外の Content-Type は 415、壊れた JSON は Parse error を返す', async () => {
    const text = await handleMcpRequest(post('{}', { 'Content-Type': 'text/plain' }), { fetch: offline });
    expect(text.status).toBe(415);

    const broken = await handleMcpRequest(post('{"jsonrpc":'), { fetch: offline });
    expect(broken.status).toBe(400);
    expect(await broken.json()).toMatchObject({ jsonrpc: '2.0', id: null, error: { code: -32700 } });
  });

  it('知らないメソッドは -32601、形の誤った要求は -32600 を返す', async () => {
    expect((await rpc('resources/list')).error?.code).toBe(-32601);
    const response = await handleMcpRequest(post({ jsonrpc: '1.0', id: 7, method: 'ping' }), { fetch: offline });
    expect(await response.json()).toMatchObject({ id: 7, error: { code: -32600 } });
  });

  it('バッチは要求ごとに応答し、通知だけのバッチには 202 を返す', async () => {
    const response = await handleMcpRequest(
      post([
        { jsonrpc: '2.0', id: 1, method: 'ping' },
        { jsonrpc: '2.0', method: 'notifications/initialized' },
        { jsonrpc: '2.0', id: 2, method: 'no/such' },
      ]),
      { fetch: offline },
    );
    expect(await response.json()).toEqual([
      { jsonrpc: '2.0', id: 1, result: {} },
      { jsonrpc: '2.0', id: 2, error: { code: -32601, message: 'Method not found: no/such' } },
    ]);

    const notifications = await handleMcpRequest(post([{ jsonrpc: '2.0', method: 'notifications/initialized' }]), {
      fetch: offline,
    });
    expect(notifications.status).toBe(202);

    const empty = await handleMcpRequest(post([]), { fetch: offline });
    expect(await empty.json()).toMatchObject({ error: { code: -32600 } });
  });

  it('tools/list は5つの読み取り専用ツールを返す', async () => {
    const { tools } = v.parse(ToolListSchema, (await rpc('tools/list')).result);
    expect(tools.map((t) => t.name).sort()).toEqual([
      'calculate_osaka_score',
      'get_application_guide',
      'get_facility',
      'list_wards',
      'search_facilities',
    ]);
    for (const tool of tools) {
      expect(tool.inputSchema.type).toBe('object');
      expect(tool.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, idempotentHint: true });
    }
    expect(tools.find((t) => t.name === 'search_facilities')?.annotations.openWorldHint).toBe(true);
    expect(tools.find((t) => t.name === 'list_wards')?.annotations.openWorldHint).toBe(false);
  });

  it('知らないツールと name のない tools/call は -32602 を返す', async () => {
    expect((await rpc('tools/call', { name: 'delete_everything' })).error?.code).toBe(-32602);
    expect((await rpc('tools/call', {})).error?.code).toBe(-32602);
  });

  it('引数の誤りはツールの結果として isError で返す', async () => {
    expect(await callToolError('search_facilities', { ages: [7] })).toContain('ages');
    expect(await callToolError('list_wards', { unknown: true })).toContain('unknown');
  });

  it('llms.txt はすべてのツールを案内する', async () => {
    const { tools } = v.parse(ToolListSchema, (await rpc('tools/list')).result);
    const llms = renderLlmsTxt(data);
    for (const tool of tools) expect(llms).toContain(`\`${tool.name}\``);
  });
});

describe('list_wards', () => {
  it('24区の施設数・空きのある施設数・区ページの URL を返す', async () => {
    const { structured } = await callTool(
      'list_wards',
      {},
      v.object({
        wards: v.array(
          v.object({
            id: v.string(),
            name: v.string(),
            vacancyAsOf: v.string(),
            facilityCount: v.number(),
            openFacilityCount: v.number(),
            url: v.string(),
          }),
        ),
      }),
    );
    expect(structured.wards).toHaveLength(24);
    expect(structured.wards.reduce((sum, w) => sum + w.facilityCount, 0)).toBe(data.facilities.length);
    const nishi = structured.wards.find((w) => w.id === 'nishi')!;
    expect(nishi).toMatchObject({ name: '西区', url: 'https://osaka.hoiku-map.com/nishi/' });
    expect(nishi.facilityCount).toBe(data.facilities.filter((f) => f.ward === 'nishi').length);
    expect(nishi.openFacilityCount).toBe(
      data.facilities.filter((f) => f.ward === 'nishi' && f.vacancies.some((n) => (n ?? 0) > 0)).length,
    );
    expect(nishi.vacancyAsOf).toBe(data.wards.find((w) => w.id === 'nishi')!.vacancyAsOf);
  });
});

describe('search_facilities', () => {
  it('区名・区 id のどちらでも絞り込み、origin がなければ空き人数の多い順に並べる', async () => {
    const byName = await callTool('search_facilities', { wards: ['西区'], ages: [1], limit: 20 }, SearchSchema);
    const byId = await callTool('search_facilities', { wards: ['nishi'], ages: [1], limit: 20 }, SearchSchema);
    expect(byName.structured).toEqual(byId.structured);
    const { facilities, totalMatched, mapUrl } = byName.structured;
    expect(totalMatched).toBe(data.facilities.filter((f) => f.ward === 'nishi' && f.vacancies[1] !== null).length);
    expect(facilities).toHaveLength(Math.min(20, totalMatched));
    expect(facilities.every((f) => f.ward === 'nishi' && f.vacanciesByAge[1].count !== null)).toBe(true);
    const totals = facilities.map((f) => f.matchedVacancyTotal);
    expect(totals).toEqual([...totals].sort((a, b) => b - a));
    expect(facilities[0].walkingMinutes).toBeNull();
    expect(facilities[0].googleMapsDirectionsUrl).toBeUndefined();
    expect(mapUrl).toMatch(/^https:\/\/osaka\.hoiku-map\.com\/\?list=[^&]+&age=1$/);
    expect(new URL(mapUrl).searchParams.get('list')!.split(',')).toHaveLength(10);
  });

  it('駅を出発地にすると、直線距離ではなく実際の徒歩時間の短い順に並べる', async () => {
    // 直線距離で遠い施設ほど徒歩ルートが短くなる道路網を想定する
    const fetch = fakeOsrm((i, count) => (count - i) * 60);
    const { structured } = await callTool('search_facilities', { origin: { station: '本町駅' }, limit: 5 }, SearchSchema, {
      fetch,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(structured.origin).toEqual({ ...HOMMACHI, label: '本町駅', resolvedBy: 'station' });
    expect(structured.walkingSource).toBe('osrm-foot');
    const [first, second] = structured.facilities;
    expect(first).toMatchObject({ walkingMinutes: 1, walkingMeters: 80, walkingSource: 'osrm-foot' });
    expect(first.straightLineMeters!).toBeGreaterThan(second.straightLineMeters!);
    const minutes = structured.facilities.map((f) => f.walkingMinutes!);
    expect(minutes).toEqual([...minutes].sort((a, b) => a - b));
    // 直線距離で最も近い施設は、徒歩時間では上位5件に入らない
    const nearest = [...data.facilities].sort((a, b) => distanceMeters(HOMMACHI, a) - distanceMeters(HOMMACHI, b))[0];
    expect(structured.facilities.map((f) => f.id)).not.toContain(nearest.id);
    const firstFacility = facilityById(first.id);
    expect(first.googleMapsDirectionsUrl).toBe(
      `https://www.google.com/maps/dir/?api=1&origin=34.6828,135.4988&destination=${firstFacility.lat},${firstFacility.lng}&travelmode=walking`,
    );
    expect(structured.mapUrl).toBe(
      `https://osaka.hoiku-map.com/?list=${structured.facilities.map((f) => encodeURIComponent(f.id)).join(',')}`,
    );
  });

  it('maxWalkingMinutes は実際の徒歩時間で絞り込む', async () => {
    // 道のりの徒歩時間を直線距離 50m/分 とみなす（直線距離では上限内でも、道のりで超える施設が出る）
    const fetch = fakeOsrm((_i, _count, p) => (distanceMeters(HOMMACHI, p) / 50) * 60);
    const { structured } = await callTool(
      'search_facilities',
      { origin: { station: 'hommachi' }, maxWalkingMinutes: 10, limit: 20 },
      SearchSchema,
      { fetch },
    );
    expect(structured.facilities.length).toBeGreaterThan(0);
    expect(structured.facilities.every((f) => f.walkingMinutes! <= 10)).toBe(true);
    const routed = new URL(urlOf(fetch.mock.calls[0][0])).searchParams.get('destinations')!.split(';').length;
    expect(structured.facilities.length).toBeLessThan(routed);
  });

  it('住所を出発地にすると国土地理院の住所検索で座標を求める', async () => {
    const osrm = fakeOsrm((i) => (i + 1) * 60);
    const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const url = new URL(urlOf(input));
      if (url.hostname !== 'msearch.gsi.go.jp') return osrm(input);
      expect(url.searchParams.get('q')).toBe('大阪市西区北堀江1丁目');
      return Response.json([
        { geometry: { coordinates: [135.4941, 34.6727] }, properties: { title: '大阪府大阪市西区北堀江一丁目' } },
      ]);
    });
    const { structured } = await callTool(
      'search_facilities',
      { origin: { address: '西区北堀江1丁目' }, limit: 3 },
      SearchSchema,
      { fetch },
    );
    expect(structured.origin).toEqual({
      lat: 34.6727,
      lng: 135.4941,
      label: '大阪府大阪市西区北堀江一丁目',
      resolvedBy: 'address',
    });
    expect(structured.facilities).toHaveLength(3);
    expect(structured.walkingSource).toBe('osrm-foot');
  });

  it('徒歩ルートを取得できなければ直線距離で並べ、その旨を note に書く', async () => {
    const { structured, text } = await callTool(
      'search_facilities',
      { origin: { lat: 34.6828, lng: 135.4988 }, limit: 3 },
      SearchSchema,
    );
    expect(structured.walkingSource).toBe('straight-line-estimate');
    expect(structured.note).toContain('直線距離');
    expect(text).toContain('直線距離');
    expect(structured.facilities.every((f) => f.walkingMeters === null)).toBe(true);
  });

  it.each([
    [{ maxWalkingMinutes: 10 }, 'origin'],
    [{ sort: 'walking' }, 'origin'],
    [{ origin: { station: 'ホグワーツ' } }, '駅一覧にありません'],
    [{ origin: { station: '谷町' } }, '谷町四丁目駅'],
    [{ origin: { lat: 34.68 } }, 'lat と lng'],
    [{ origin: { lat: 35.68, lng: 139.76 } }, '大阪市内の範囲外'],
    [{ origin: {} }, 'station、address、lat と lng'],
    [{ wards: ['新宿区'] }, '新宿区'],
  ])('%j は直せる誤りとして isError を返す', async (args, message) => {
    expect(await callToolError('search_facilities', args)).toContain(message);
  });
});

describe('get_facility', () => {
  const facility = data.facilities.find((f) => f.vacancyHistory.length > 0)!;
  const ward = data.wards.find((w) => w.id === facility.ward)!;

  it('施設の詳細とデータの時点・空き人数の推移・URL を返す', async () => {
    const { structured, text } = await callTool(
      'get_facility',
      { id: facility.id },
      v.object({
        facility: v.object({ id: v.string(), address: v.string() }),
        wardData: v.object({
          vacancyAsOf: v.string(),
          vacancyFor: v.string(),
          admissionDate: v.string(),
          sources: v.array(v.unknown()),
        }),
        vacancyHistory: v.array(v.unknown()),
        pageUrl: v.string(),
        mapUrl: v.string(),
        walking: v.optional(v.unknown()),
      }),
    );
    expect(structured.facility).toEqual({ id: facility.id, address: facility.address });
    expect(structured.wardData).toEqual({
      vacancyAsOf: ward.vacancyAsOf,
      vacancyFor: ward.vacancyFor,
      admissionDate: ward.admissionDate,
      sources: ward.sources,
    });
    expect(structured.vacancyHistory).toEqual(facility.vacancyHistory.map((entry) => expect.objectContaining(entry)));
    expect(structured.pageUrl).toBe(`https://osaka.hoiku-map.com/facility/${encodeURIComponent(facility.id)}/`);
    expect(structured.mapUrl).toBe(
      `https://osaka.hoiku-map.com/?ward=${facility.ward}&facility=${encodeURIComponent(facility.id)}`,
    );
    expect(structured.walking).toBeUndefined();
    expect(text).toContain(facility.name);
  });

  it('空き人数の推移を、過去の入所月と現在の入所月を区別して返す', async () => {
    const { structured, text } = await callTool(
      'get_facility',
      { id: facility.id },
      v.object({
        wardData: v.object({ currentAdmissionMonth: v.string(), currentAdmissionMonthLabel: v.string() }),
        vacancyHistory: v.array(v.object({ month: v.string(), admissionMonth: v.string(), admissionMonthLabel: v.string() })),
        vacancyHistoryNote: v.string(),
      }),
    );
    const current = ward.admissionDate.slice(0, 7);
    const past = facility.vacancyHistory[0].month;
    const label = (month: string) => `${month.slice(0, 4)}年${Number(month.slice(5, 7))}月入所`;
    expect(past < current).toBe(true);
    expect(structured.wardData).toEqual({ currentAdmissionMonth: current, currentAdmissionMonthLabel: label(current) });
    expect(structured.vacancyHistory[0]).toEqual({ month: past, admissionMonth: past, admissionMonthLabel: label(past) });
    expect(structured.vacancyHistoryNote).toContain(current);
    expect(text).toContain('空き人数の推移（入所月別）:');
    expect(text).toContain(`- ${label(past)}: `);
    expect(text).toContain(`- ${label(current)}（現在）: `);
  });

  it('origin を渡すと徒歩時間と Google マップの徒歩ルートを返す', async () => {
    const { structured, text } = await callTool(
      'get_facility',
      { id: facility.id, origin: { station: '本町' } },
      v.object({
        walking: v.object({ walkingMinutes: v.number(), walkingMeters: v.number(), source: v.string() }),
        googleMapsDirectionsUrl: v.string(),
      }),
      { fetch: fakeOsrm(() => 540) },
    );
    expect(structured.walking).toEqual({ walkingMinutes: 9, walkingMeters: 720, source: 'osrm-foot' });
    expect(structured.googleMapsDirectionsUrl).toBe(
      `https://www.google.com/maps/dir/?api=1&origin=34.6828,135.4988&destination=${facility.lat},${facility.lng}&travelmode=walking`,
    );
    expect(text).toContain('徒歩9分');
  });

  it('知らない id は isError を返す', async () => {
    expect(await callToolError('get_facility', { id: 'no-such-facility' })).toContain('no-such-facility');
  });
});

describe('calculate_osaka_score', () => {
  const ScoreSchema = v.object({
    total: v.number(),
    baseTotal: v.number(),
    adjustmentTotal: v.number(),
    baseDescription: v.string(),
    guideUrl: v.string(),
  });

  it('ふたり親は父母それぞれの基本点数を合計する', async () => {
    const { structured } = await callTool(
      'calculate_osaka_score',
      {
        household: 'two-parent',
        parent1: { status: 'working', hours: '160+' },
        parent2: { status: 'offered', hours: '120+' },
      },
      ScoreSchema,
    );
    expect(structured).toEqual({
      total: 180,
      baseTotal: 180,
      adjustmentTotal: 0,
      baseDescription: '保護者1 100点＋保護者2 80点',
      guideUrl: 'https://osaka.hoiku-map.com/guide/#scoring',
    });
  });

  it('ひとり親世帯等は本人の点数に100点を加える', async () => {
    const { structured } = await callTool(
      'calculate_osaka_score',
      { household: 'single-parent', parent1: { status: 'working', hours: '48+' } },
      ScoreSchema,
    );
    expect(structured).toMatchObject({ total: 190, baseDescription: '本人 90点＋ひとり親世帯等 100点' });
  });

  it('転所希望は基本点数を半分にし、調整指数を加減する', async () => {
    const { structured } = await callTool(
      'calculate_osaka_score',
      {
        household: 'two-parent',
        parent1: { status: 'working', hours: '160+' },
        parent2: { status: 'working', hours: '96+' },
        transfer: true,
        siblings: 'two-or-more',
        tanshinFunin: 'overseas',
        cohabitingRelative: true,
      },
      ScoreSchema,
    );
    expect(structured).toMatchObject({ baseTotal: 90, adjustmentTotal: 10 + 8 - 7, total: 101 });
  });

  it('ふたり親で parent2 がない、または選択肢にない値は isError を返す', async () => {
    const parent1 = { status: 'working', hours: '160+' };
    expect(await callToolError('calculate_osaka_score', { household: 'two-parent', parent1 })).toContain('parent2');
    expect(await callToolError('calculate_osaka_score', { household: 'single-parent', parent1, siblings: 'three' })).toContain(
      'siblings',
    );
  });
});

describe('get_application_guide', () => {
  const GuideSchema = v.object({
    guideUrl: v.string(),
    sections: v.array(v.object({ id: v.string(), url: v.string(), officialLinks: v.array(v.object({ url: v.string() })) })),
    sourceNote: v.string(),
  });

  it('指定した章だけを公式資料の URL つきで返す', async () => {
    const { structured, text } = await callTool('get_application_guide', { section: 'scoring' }, GuideSchema);
    expect(structured.sections.map((s) => s.id)).toEqual(['scoring']);
    expect(structured.sections[0].url).toBe('https://osaka.hoiku-map.com/guide/#scoring');
    expect(structured.sections[0].officialLinks.map((l) => l.url)).toContain(
      'https://www.city.osaka.lg.jp/kodomo/cmsfiles/contents/0000682/682656/15.tyouseikijyun.pdf',
    );
    expect(text).toContain('基本点数');
    expect(structured.sourceNote).toContain('公式資料');
  });

  it('section を省くとすべての章を返す', async () => {
    const { structured } = await callTool('get_application_guide', {}, GuideSchema);
    expect(structured.guideUrl).toBe('https://osaka.hoiku-map.com/guide/');
    expect(structured.sections.map((s) => s.id)).toEqual(['flow', 'schedule', 'types', 'scoring', 'fee', 'faq']);
  });
});
