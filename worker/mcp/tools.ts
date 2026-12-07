import * as v from 'valibot';
import { MAX_SHORTLIST, buildShareUrl } from '../../src/features/shortlist/shortlist.ts';
import {
  CLOSE_TIME_FILTERS,
  CLOSE_TIME_FILTER_DEFINITIONS,
  OPEN_HOURS_FLAGS,
  OPEN_HOURS_FLAG_DEFINITIONS,
  SERVICE_FILTERS,
  SERVICE_FILTER_DEFINITIONS,
} from '../../src/lib/facility-filters.ts';
import { FACILITY_TYPES, FACILITY_TYPE_LABELS, LICENSING_LABELS } from '../../src/lib/facility-labels.ts';
import { listFacilities, type ListingOptions } from '../../src/lib/list-facilities.ts';
import {
  ADJUSTMENT_GROUPS,
  ADJUSTMENT_TOGGLES,
  BASE_SCORE_TIERS,
  HOUSEHOLD_TYPES,
  WORK_STATUSES,
  calculateScore,
  describeBase,
  formatSignedPoints,
  type ScoreInput,
} from '../../src/lib/scoring.ts';
import { formatMonthFull } from '../../src/lib/vacancy-history.ts';
import { AGES, vacancyCount } from '../../src/lib/vacancy.ts';
import { FacilityTypeSchema, type Dataset, type Facility } from '../../src/schema.ts';
import {
  ADJUSTMENTS,
  APRIL_AFTER_NOTE,
  APRIL_PRIMARY_CAPTION,
  APRIL_PRIMARY_SCHEDULE,
  APRIL_SECONDARY_CAPTION,
  APRIL_SECONDARY_SCHEDULE,
  BASE_SCORES,
  BASE_SCORE_RULES,
  CARE_HOURS,
  CARE_HOURS_NOTE,
  CERTIFICATIONS,
  FACILITY_TYPE_GUIDES,
  FEES,
  FLOW_DIRECT_NOTE,
  FLOW_INTRO,
  FLOW_STEPS,
  GUIDE_CONTENT_SECTIONS,
  GUIDE_FAQS,
  GUIDE_SOURCE_NOTE,
  MIDYEAR_ITEMS,
  NEED_REASONS,
  OFFICIAL_LINKS,
  PRIORITY_NOTE,
  SCORING_INTRO,
  TIE_BREAKERS,
  type GuideContentSectionId,
} from '../../scripts/seo/guide-content.ts';
import { GUIDE_PATH, appUrl, facilityPath, wardPath } from '../../scripts/seo/shared.ts';
import { SITE_ORIGIN, hasVacancy } from '../../scripts/seo/site.ts';
import { ORIGIN_JSON_SCHEMA, OriginInputSchema, resolveOrigin, type ResolvedOrigin } from './origin.ts';
import { ToolError } from './tool-error.ts';
import {
  MAX_ROUTING_DESTINATIONS,
  googleMapsDirectionsUrl,
  walkingEstimates,
  type WalkingEstimate,
  type WalkingOptions,
  type WalkingSource,
} from './walking.ts';

type ToolContext = WalkingOptions & { dataset: Dataset };

interface ToolResult {
  text: string;
  structuredContent: Record<string, unknown>;
}

interface ToolSpec<S extends v.GenericSchema> {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  openWorld: boolean;
  schema: S;
  handler: (input: v.InferOutput<S>, ctx: ToolContext) => ToolResult | Promise<ToolResult>;
}

export interface ToolDef {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: { readOnlyHint: true; destructiveHint: false; idempotentHint: true; openWorldHint: boolean };
  /** 引数を検証してから実行する。直せる誤りは ToolError を投げる */
  call: (args: unknown, ctx: ToolContext) => Promise<ToolResult>;
}

function describeIssues(issues: readonly v.BaseIssue<unknown>[]): string {
  const details = issues.map((issue) => `${v.getDotPath(issue) ?? '引数'}: ${issue.message}`);
  return `引数が正しくありません。${details.join(' ／ ')}`;
}

function defineTool<S extends v.GenericSchema>(spec: ToolSpec<S>): ToolDef {
  return {
    name: spec.name,
    title: spec.title,
    description: spec.description,
    inputSchema: spec.inputSchema,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: spec.openWorld },
    async call(args, ctx) {
      const parsed = v.safeParse(spec.schema, args ?? {});
      if (!parsed.success) throw new ToolError(describeIssues(parsed.issues));
      return spec.handler(parsed.output, ctx);
    },
  };
}

const siteUrl = (path: string) => `${SITE_ORIGIN}${path}`;
const GUIDE_URL = siteUrl(GUIDE_PATH);

const SOURCE_LABELS: Record<WalkingSource, string> = {
  'google-routes': 'Google Maps Routes API の徒歩ルート',
  'osrm-foot': 'OpenStreetMap（OSRM）の徒歩ルート',
  'straight-line-estimate': '直線距離からの見積もり（80m/分）',
};

const VACANCY_NOTE =
  '空き人数は各区が公表した時点の予定人数です。申込み前に区の保健福祉センターや施設へ最新の状況をご確認ください。';

const originDeps = (ctx: ToolContext) => ({ fetch: ctx.fetch, wardNames: ctx.dataset.wards.map((w) => w.name) });

function resolveWardIds(dataset: Dataset, inputs: readonly string[] | undefined): string[] {
  if (!inputs || inputs.length === 0) return dataset.wards.map((w) => w.id);
  return inputs.map((input) => {
    const key = input.trim().normalize('NFKC');
    const ward = dataset.wards.find((w) => w.id === key.toLowerCase() || w.name === key || w.name === `${key}区`);
    if (!ward)
      throw new ToolError(`区「${input}」が見つかりません。list_wards の id か区名（例: nishi、西区）を指定してください。`);
    return ward.id;
  });
}

function formatVacancies(f: Pick<Facility, 'vacancies' | 'sharedVacancy'>): string {
  const parts = AGES.flatMap((age) => (f.vacancies[age] === null ? [] : [`${age}歳${f.vacancies[age]}`]));
  const shared = f.sharedVacancy ? `（${f.sharedVacancy.ages.join('・')}歳は共有で${f.sharedVacancy.count}人）` : '';
  return parts.length > 0 ? `${parts.join('・')}${shared}` : '受入れ年齢の記載なし';
}

const formatWalking = (w: WalkingEstimate) =>
  `徒歩${w.walkingMinutes}分${w.walkingMeters === null ? `（直線${w.straightLineMeters}m）` : `・${w.walkingMeters}m`}`;

function facilityItem(f: Facility, ages: readonly number[], origin: ResolvedOrigin | null, walking: WalkingEstimate | null) {
  return {
    id: f.id,
    name: f.name,
    ward: f.ward,
    wardName: f.wardName,
    facilityType: f.facilityType,
    facilityTypeLabel: FACILITY_TYPE_LABELS[f.facilityType].label,
    licensing: f.licensing,
    licensingLabel: LICENSING_LABELS[f.licensing],
    address: f.address,
    lat: f.lat,
    lng: f.lng,
    /** count が null の年齢は受入れなし、0 は空きなし */
    vacanciesByAge: AGES.map((age) => ({ age, count: f.vacancies[age] })),
    sharedVacancy: f.sharedVacancy,
    matchedVacancyTotal: vacancyCount(f, ages),
    hoursWeekday: f.hours?.weekday ?? null,
    services: f.services,
    straightLineMeters: walking?.straightLineMeters ?? null,
    walkingMinutes: walking?.walkingMinutes ?? null,
    walkingMeters: walking?.walkingMeters ?? null,
    walkingSource: walking?.source ?? null,
    pageUrl: siteUrl(facilityPath(f)),
    ...(origin ? { googleMapsDirectionsUrl: googleMapsDirectionsUrl(origin, f) } : {}),
  };
}

const AgeSchema = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(5));
const SEARCH_SORTS = ['walking', 'distance', 'vacancy', 'name'] as const;

const searchFacilities = defineTool({
  name: 'search_facilities',
  title: '保育施設を探す',
  description:
    '大阪市内の保育施設（保育所・認定こども園・地域型保育事業・企業主導型）を、区・年齢・空き・開所時間・サービスで絞り込む。origin（駅・住所・座標）を渡すと、実際の道路網での徒歩時間と道のり（Google Maps Routes API または OpenStreetMap の徒歩ルート）を求め、徒歩時間の短い順に並べる。結果には施設ページ、候補を地図で開く mapUrl、Google マップの徒歩ルート URL が付く。',
  openWorld: true,
  inputSchema: {
    type: 'object',
    properties: {
      wards: {
        type: 'array',
        items: { type: 'string' },
        description: '区の id（例: nishi）または区名（例: 西区）。省略時は全24区',
      },
      ages: {
        type: 'array',
        items: { type: 'integer', minimum: 0, maximum: 5 },
        description: 'クラス年齢（4月1日時点の満年齢、0〜5）。指定した年齢を受け入れる施設だけを返す',
      },
      facilityTypes: {
        type: 'array',
        items: { type: 'string', enum: FACILITY_TYPES },
        description: Object.entries(FACILITY_TYPE_LABELS)
          .map(([id, { label }]) => `${id}=${label}`)
          .join('、'),
      },
      onlyOpen: { type: 'boolean', description: 'true なら選んだ年齢（未指定なら全年齢）に空きがある施設だけ' },
      query: { type: 'string', description: '施設名・ふりがなの部分一致' },
      closeTime: {
        type: 'string',
        enum: CLOSE_TIME_FILTERS,
        description: `平日の閉所時刻で絞り込む（${Object.values(CLOSE_TIME_FILTER_DEFINITIONS)
          .map((d) => d.label)
          .join('、')}）`,
      },
      hoursFlags: {
        type: 'array',
        items: { type: 'string', enum: OPEN_HOURS_FLAGS },
        description: Object.entries(OPEN_HOURS_FLAG_DEFINITIONS)
          .map(([id, { label }]) => `${id}=${label}`)
          .join('、'),
      },
      services: {
        type: 'array',
        items: { type: 'string', enum: SERVICE_FILTERS },
        description: Object.entries(SERVICE_FILTER_DEFINITIONS)
          .map(([id, { label }]) => `${id}=${label}`)
          .join('、'),
      },
      origin: ORIGIN_JSON_SCHEMA,
      maxWalkingMinutes: {
        type: 'number',
        minimum: 1,
        maximum: 120,
        description: '徒歩時間の上限（分）。origin が必要',
      },
      sort: {
        type: 'string',
        enum: SEARCH_SORTS,
        description:
          'walking=実際の徒歩時間、distance=直線距離、vacancy=空き人数の多い順、name=名前順。既定は origin があれば walking、なければ vacancy',
      },
      limit: { type: 'integer', minimum: 1, maximum: 20, default: 10, description: '返す件数（既定10）' },
    },
    additionalProperties: false,
  },
  schema: v.strictObject({
    wards: v.optional(v.array(v.string())),
    ages: v.optional(v.array(AgeSchema), []),
    facilityTypes: v.optional(v.array(FacilityTypeSchema), FACILITY_TYPES),
    onlyOpen: v.optional(v.boolean(), false),
    query: v.optional(v.string(), ''),
    closeTime: v.optional(v.picklist(CLOSE_TIME_FILTERS)),
    hoursFlags: v.optional(v.array(v.picklist(OPEN_HOURS_FLAGS)), []),
    services: v.optional(v.array(v.picklist(SERVICE_FILTERS)), []),
    origin: v.optional(OriginInputSchema),
    maxWalkingMinutes: v.optional(v.pipe(v.number(), v.minValue(1), v.maxValue(120))),
    sort: v.optional(v.picklist(SEARCH_SORTS)),
    limit: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(20)), 10),
  }),
  async handler(input, ctx) {
    const { dataset } = ctx;
    const sort = input.sort ?? (input.origin ? 'walking' : 'vacancy');
    if (!input.origin && input.maxWalkingMinutes !== undefined)
      throw new ToolError('maxWalkingMinutes を使うには origin（出発地）が必要です。');
    if (!input.origin && (sort === 'walking' || sort === 'distance'))
      throw new ToolError(`sort: '${sort}' には origin（出発地）が必要です。`);
    const origin = input.origin ? await resolveOrigin(input.origin, originDeps(ctx)) : null;
    const options: ListingOptions = {
      ages: [...new Set(input.ages)],
      wardIds: resolveWardIds(dataset, input.wards),
      facilityTypes: input.facilityTypes,
      onlyOpen: input.onlyOpen,
      query: input.query,
      closeTime: input.closeTime ?? null,
      hoursFlags: input.hoursFlags,
      services: input.services,
      sort: origin ? 'distance' : sort === 'name' ? 'name' : 'vacancy',
    };
    const listing = listFacilities(dataset.facilities, options, origin);

    let rows: { facility: Facility; walking: WalkingEstimate | null }[];
    let note: string | undefined;
    let walkingSource: WalkingSource | null = null;
    if (!origin) {
      rows = listing.visible.slice(0, input.limit).map((facility) => ({ facility, walking: null }));
    } else {
      const max = input.maxWalkingMinutes;
      // 道のりは直線距離より短くならないので、上限の徒歩時間で届かない施設は経路を求めずに外す
      const reach = max === undefined ? Infinity : max * 110;
      const pool = listing.visible
        .filter((f) => (listing.distanceOf(f) ?? 0) <= reach)
        .slice(0, Math.min(Math.max(input.limit * 2, 12), MAX_ROUTING_DESTINATIONS));
      const batch = await walkingEstimates(origin, pool, ctx);
      note = batch.note;
      walkingSource = batch.source;
      const routed = pool
        .map((facility, i) => ({ facility, walking: batch.estimates[i] }))
        .filter(({ walking }) => max === undefined || walking.walkingMinutes <= max);
      if (sort === 'walking') {
        routed.sort(
          (a, b) =>
            a.walking.walkingMinutes - b.walking.walkingMinutes ||
            (a.walking.walkingMeters ?? Infinity) - (b.walking.walkingMeters ?? Infinity) ||
            a.walking.straightLineMeters - b.walking.straightLineMeters,
        );
      } else if (sort === 'vacancy' || sort === 'name') {
        const order = listFacilities(
          dataset.facilities,
          { ...options, sort, onlyIds: routed.map((r) => r.facility.id) },
          null,
        ).visible.map((f) => f.id);
        routed.sort((a, b) => order.indexOf(a.facility.id) - order.indexOf(b.facility.id));
      }
      rows = routed.slice(0, input.limit);
    }

    const ids = rows.map((r) => r.facility.id);
    const mapUrl = ids.length > 0 ? buildShareUrl(siteUrl('/'), ids.slice(0, MAX_SHORTLIST), options.ages) : siteUrl('/');
    const facilities = rows.map(({ facility, walking }) => facilityItem(facility, options.ages, origin, walking));
    const lines = [
      `条件に合う施設: ${listing.visible.length}件（表示 ${rows.length}件）`,
      ...(origin ? [`出発地: ${origin.label}`, `徒歩時間: ${SOURCE_LABELS[walkingSource ?? 'straight-line-estimate']}`] : []),
      ...(note ? [note] : []),
      '',
      ...rows.flatMap(({ facility: f, walking }, i) => [
        `${i + 1}. ${f.name}（${f.wardName}・${FACILITY_TYPE_LABELS[f.facilityType].label}・${LICENSING_LABELS[f.licensing]}）id: ${f.id}`,
        `   空き: ${formatVacancies(f)}${walking ? ` ／ ${formatWalking(walking)}` : ''}`,
        `   ${siteUrl(facilityPath(f))}`,
      ]),
      '',
      `地図で見る: ${mapUrl}`,
      VACANCY_NOTE,
    ];
    return {
      text: lines.join('\n'),
      structuredContent: {
        totalMatched: listing.visible.length,
        sort,
        origin,
        walkingSource,
        ...(note ? { note } : {}),
        mapUrl,
        facilities,
      },
    };
  },
});

const getFacility = defineTool({
  name: 'get_facility',
  title: '保育施設の詳細',
  description:
    '施設 id（search_facilities の結果）から、住所・連絡先・年齢別の空き人数とその推移・定員・開所時間・サービス・データの時点を返す。origin を渡すと実際の徒歩時間と道のり、Google マップの徒歩ルート URL も返す。',
  openWorld: true,
  inputSchema: {
    type: 'object',
    properties: { id: { type: 'string', description: '施設 id（例: chuo-53101）' }, origin: ORIGIN_JSON_SCHEMA },
    required: ['id'],
    additionalProperties: false,
  },
  schema: v.strictObject({ id: v.pipe(v.string(), v.trim(), v.nonEmpty()), origin: v.optional(OriginInputSchema) }),
  async handler(input, ctx) {
    const facility = ctx.dataset.facilities.find((f) => f.id === input.id);
    const ward = facility && ctx.dataset.wards.find((w) => w.id === facility.ward);
    if (!facility || !ward)
      throw new ToolError(`施設 id「${input.id}」が見つかりません。search_facilities で id を確かめてください。`);
    const origin = input.origin ? await resolveOrigin(input.origin, originDeps(ctx)) : null;
    const batch = origin ? await walkingEstimates(origin, [facility], ctx) : null;
    const walking = batch?.estimates[0] ?? null;
    const pageUrl = siteUrl(facilityPath(facility));
    const mapUrl = siteUrl(appUrl(ward, facility));
    const hours = facility.hours;
    const currentAdmissionMonth = ward.admissionDate.slice(0, 7);
    const currentAdmissionMonthLabel = `${formatMonthFull(currentAdmissionMonth)}入所`;
    const vacancyHistory = facility.vacancyHistory.map((entry) => ({
      ...entry,
      admissionMonth: entry.month,
      admissionMonthLabel: `${formatMonthFull(entry.month)}入所`,
    }));
    const lines = [
      `${facility.name}（${facility.wardName}・${FACILITY_TYPE_LABELS[facility.facilityType].label}・${LICENSING_LABELS[facility.licensing]}）`,
      `住所: ${facility.address}　電話: ${facility.phone}`,
      `空き（${ward.vacancyFor}、${facility.facilityType === 'kigyo' ? (ward.kigyoVacancyAsOf ?? ward.vacancyAsOf) : ward.vacancyAsOf}）: ${formatVacancies(facility)}`,
      ...(vacancyHistory.length > 0
        ? [
            '空き人数の推移（入所月別）:',
            ...vacancyHistory.map((entry) => `- ${entry.admissionMonthLabel}: ${formatVacancies(entry)}`),
            `- ${currentAdmissionMonthLabel}（現在）: ${formatVacancies(facility)}`,
          ]
        : []),
      ...(facility.capacity ? [`定員: ${facility.capacity.total}人`] : []),
      ...(hours
        ? [
            `開所時間: 平日 ${hours.weekday}${hours.saturday ? `／土 ${hours.saturday}` : ''}${hours.holiday ? `／日祝 ${hours.holiday}` : ''}`,
          ]
        : []),
      ...(facility.services.length > 0 ? [`サービス: ${facility.services.join('、')}`] : []),
      ...(origin && walking && batch
        ? [
            `${origin.label}から${formatWalking(walking)}（${SOURCE_LABELS[walking.source]}）`,
            ...(batch.note ? [batch.note] : []),
            `徒歩ルート: ${googleMapsDirectionsUrl(origin, facility)}`,
          ]
        : []),
      `施設ページ: ${pageUrl}`,
      `地図で見る: ${mapUrl}`,
      VACANCY_NOTE,
    ];
    return {
      text: lines.join('\n'),
      structuredContent: {
        facility: {
          ...facility,
          facilityTypeLabel: FACILITY_TYPE_LABELS[facility.facilityType].label,
          licensingLabel: LICENSING_LABELS[facility.licensing],
          totalVacancy: vacancyCount(facility, []),
        },
        wardData: {
          id: ward.id,
          name: ward.name,
          vacancyAsOf: ward.vacancyAsOf,
          vacancyFor: ward.vacancyFor,
          kigyoVacancyAsOf: ward.kigyoVacancyAsOf,
          admissionDate: ward.admissionDate,
          currentAdmissionMonth,
          currentAdmissionMonthLabel,
          sources: ward.sources,
        },
        vacancyHistory,
        ...(vacancyHistory.length > 0
          ? {
              vacancyHistoryNote: `vacancyHistory の各項目は、現在の空き（wardData.currentAdmissionMonth = ${currentAdmissionMonth}、${currentAdmissionMonthLabel}）より前の入所月（admissionMonth）の空き人数です。vacancyAsOf（公表時点）とは別の軸なので、比べると入所月ごとの推移になり、食い違いではありません。`,
            }
          : {}),
        pageUrl,
        mapUrl,
        ...(origin && walking && batch
          ? {
              origin,
              walking: { ...walking, ...(batch.note ? { note: batch.note } : {}) },
              googleMapsDirectionsUrl: googleMapsDirectionsUrl(origin, facility),
            }
          : {}),
      },
    };
  },
});

const listWards = defineTool({
  name: 'list_wards',
  title: '大阪市の区の一覧',
  description:
    '大阪市24区の id・区名・空き情報の時点（vacancyAsOf・vacancyFor・入所日）・施設数・空きのある施設数・区ページの URL を返す。search_facilities の wards に使う id を調べるときに呼ぶ。',
  openWorld: false,
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  schema: v.strictObject({}),
  handler(_input, { dataset }) {
    const wards = dataset.wards.map((ward) => {
      const facilities = dataset.facilities.filter((f) => f.ward === ward.id);
      return {
        id: ward.id,
        name: ward.name,
        admissionDate: ward.admissionDate,
        vacancyAsOf: ward.vacancyAsOf,
        vacancyFor: ward.vacancyFor,
        kigyoVacancyAsOf: ward.kigyoVacancyAsOf,
        facilityCount: facilities.length,
        openFacilityCount: facilities.filter(hasVacancy).length,
        url: siteUrl(wardPath(ward)),
      };
    });
    return {
      text: wards
        .map(
          (w) =>
            `${w.name}（id: ${w.id}）施設${w.facilityCount}件・空きあり${w.openFacilityCount}件 ${w.vacancyFor}（${w.vacancyAsOf}） ${w.url}`,
        )
        .join('\n'),
      structuredContent: { wards },
    };
  },
});

const WORK_HOURS = BASE_SCORE_TIERS.map((tier) => tier.hours);
const ParentSchema = v.strictObject({ status: v.picklist(WORK_STATUSES), hours: v.picklist(WORK_HOURS) });
const PARENT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: WORK_STATUSES, description: 'working=就労、offered=就労内定' },
    hours: {
      type: 'string',
      enum: WORK_HOURS,
      description: BASE_SCORE_TIERS.map((tier) => `${tier.hours}=${tier.label}`).join('、'),
    },
  },
  required: ['status', 'hours'],
  additionalProperties: false,
};

const [SIBLINGS, TANSHIN_FUNIN, UNLICENSED_CARE, MULTIPLES] = ADJUSTMENT_GROUPS;
const choice = <const O extends readonly [{ readonly id: 'none' }, ...{ readonly id: string }[]]>(options: O) =>
  v.optional(v.picklist(options.map((o): O[number]['id'] => o.id)), 'none' as const);

const calculateOsakaScore = defineTool({
  name: 'calculate_osaka_score',
  title: '大阪市の利用調整点数を試算する',
  description:
    '大阪市「令和9年度 保育利用調整基準」の就労・就労内定の基本点数と主な調整指数から、世帯の合計点数を試算する。就労以外の事由（疾病・介護・求職など）や順位表は扱わない目安。',
  openWorld: false,
  inputSchema: {
    type: 'object',
    properties: {
      household: { type: 'string', enum: HOUSEHOLD_TYPES, description: 'two-parent=ふたり親、single-parent=ひとり親世帯等' },
      parent1: { ...PARENT_JSON_SCHEMA, description: '保護者1（ひとり親世帯等は本人）の就労状況' },
      parent2: { ...PARENT_JSON_SCHEMA, description: '保護者2の就労状況（two-parent のとき必須）' },
      transfer: { type: 'boolean', description: '転所希望（基本点数×0.5）。既定 false' },
      ...Object.fromEntries(
        ADJUSTMENT_GROUPS.map((group) => [
          group.id,
          {
            type: 'string',
            enum: group.options.map((o) => o.id),
            default: 'none',
            description: `${group.label}: ${group.options.map((o) => `${o.id}=${o.label}（${o.points}点）`).join('、')}`,
          },
        ]),
      ),
      ...Object.fromEntries(
        ADJUSTMENT_TOGGLES.map((toggle) => [
          toggle.id,
          { type: 'boolean', default: false, description: `${toggle.label}（${formatSignedPoints(toggle.points)}）` },
        ]),
      ),
    },
    required: ['household', 'parent1'],
    additionalProperties: false,
  },
  schema: v.strictObject({
    household: v.picklist(HOUSEHOLD_TYPES),
    parent1: ParentSchema,
    parent2: v.optional(ParentSchema),
    transfer: v.optional(v.boolean(), false),
    siblings: choice(SIBLINGS.options),
    tanshinFunin: choice(TANSHIN_FUNIN.options),
    unlicensedCare: choice(UNLICENSED_CARE.options),
    multiples: choice(MULTIPLES.options),
    communityGrad: v.optional(v.boolean(), false),
    cohabitingRelative: v.optional(v.boolean(), false),
    nearbyGrandparent: v.optional(v.boolean(), false),
    declinedOffer: v.optional(v.boolean(), false),
  }),
  handler(input) {
    const common = {
      parent1: input.parent1,
      transfer: input.transfer,
      choices: {
        siblings: input.siblings,
        tanshinFunin: input.tanshinFunin,
        unlicensedCare: input.unlicensedCare,
        multiples: input.multiples,
      },
      toggles: {
        communityGrad: input.communityGrad,
        cohabitingRelative: input.cohabitingRelative,
        nearbyGrandparent: input.nearbyGrandparent,
        declinedOffer: input.declinedOffer,
      },
    };
    let scoreInput: ScoreInput;
    if (input.household === 'two-parent') {
      if (!input.parent2) throw new ToolError('household が two-parent のときは parent2 が必要です。');
      scoreInput = { ...common, household: 'two-parent', parent2: input.parent2 };
    } else {
      scoreInput = { ...common, household: 'single-parent' };
    }
    const score = calculateScore(scoreInput);
    const baseDescription = describeBase(scoreInput, score);
    const guideUrl = `${GUIDE_URL}#scoring`;
    const disclaimer = `${OFFICIAL_LINKS.scoringPdfR9.label}の就労・就労内定の基本点数と主な調整指数だけを使った目安です。実際の点数は区の保健福祉センターが書類にもとづき判断します。`;
    const lines = [
      `合計 ${score.total}点`,
      `基本点数 ${score.baseTotal}点: ${baseDescription}`,
      ...score.appliedAdjustments.map((a) => `調整指数 ${a.label} ${formatSignedPoints(a.points)}`),
      disclaimer,
      `詳しい仕組み: ${guideUrl}`,
    ];
    return {
      text: lines.join('\n'),
      structuredContent: { ...score, baseDescription, guideUrl, disclaimer, officialSource: OFFICIAL_LINKS.scoringPdfR9 },
    };
  },
});

interface SectionSummary {
  lines: string[];
  content: Record<string, unknown>;
}

const GUIDE_SUMMARIES: Record<GuideContentSectionId, () => SectionSummary> = {
  flow: () => ({
    lines: [FLOW_INTRO, ...FLOW_STEPS.map((step, i) => `${i + 1}. ${step.title}: ${step.body.join('')}`), FLOW_DIRECT_NOTE],
    content: { intro: FLOW_INTRO, steps: FLOW_STEPS, directApplicationNote: FLOW_DIRECT_NOTE },
  }),
  schedule: () => ({
    lines: [
      APRIL_PRIMARY_CAPTION,
      ...APRIL_PRIMARY_SCHEDULE.map((row) => `- ${row.date}: ${row.event}`),
      APRIL_SECONDARY_CAPTION,
      ...APRIL_SECONDARY_SCHEDULE.map((row) => `- ${row.date}: ${row.event}`),
      APRIL_AFTER_NOTE,
      '年度途中の入所:',
      ...MIDYEAR_ITEMS.map((item) => `- ${item}`),
    ],
    content: {
      aprilPrimary: { caption: APRIL_PRIMARY_CAPTION, rows: APRIL_PRIMARY_SCHEDULE },
      aprilSecondary: { caption: APRIL_SECONDARY_CAPTION, rows: APRIL_SECONDARY_SCHEDULE },
      afterAdmission: APRIL_AFTER_NOTE,
      midYear: MIDYEAR_ITEMS,
    },
  }),
  types: () => ({
    lines: [
      ...FACILITY_TYPE_GUIDES.map(
        (g) => `- ${g.officialName}（${LICENSING_LABELS[g.licensing]}・${g.target}・${g.certification}）申込み先: ${g.applyTo}`,
      ),
      ...CERTIFICATIONS.map((c) => `- ${c.name}: ${c.age}、保育の必要性${c.need}、${c.facilities}`),
      `保育が必要な理由: ${NEED_REASONS.join('、')}`,
      ...CARE_HOURS.map((c) => `- ${c.name}（${c.hours}）: ${c.example}`),
      CARE_HOURS_NOTE,
    ],
    content: {
      facilityTypes: FACILITY_TYPE_GUIDES,
      certifications: CERTIFICATIONS,
      needReasons: NEED_REASONS,
      careHours: CARE_HOURS,
      careHoursNote: CARE_HOURS_NOTE,
    },
  }),
  scoring: () => ({
    lines: [
      SCORING_INTRO,
      ...BASE_SCORES.map((s) => `- ${s.hours}: 就労${s.working}点・就労内定${s.offered}点`),
      ...BASE_SCORE_RULES,
      ...ADJUSTMENTS.map((a) => `- ${a.kind} ${a.condition}: ${a.points}`),
      `同点の場合: ${TIE_BREAKERS.join(' → ')}`,
      PRIORITY_NOTE,
    ],
    content: {
      intro: SCORING_INTRO,
      baseScores: BASE_SCORES,
      baseScoreRules: BASE_SCORE_RULES,
      adjustments: ADJUSTMENTS,
      tieBreakers: TIE_BREAKERS,
      priorityNote: PRIORITY_NOTE,
    },
  }),
  fee: () => ({
    lines: FEES.map((fee) => `- ${fee.target}: ${fee.summary}（${fee.procedure}）`),
    content: { fees: FEES },
  }),
  faq: () => ({
    lines: GUIDE_FAQS.map((faq) => `Q. ${faq.question}\nA. ${faq.answer}`),
    content: { faqs: GUIDE_FAQS.map(({ question, answer }) => ({ question, answer })) },
  }),
};

const GUIDE_SECTION_IDS = ['flow', 'schedule', 'types', 'scoring', 'fee', 'faq'] as const satisfies GuideContentSectionId[];

const getApplicationGuide = defineTool({
  name: 'get_application_guide',
  title: '大阪市の保育施設 申込みガイド',
  description:
    '大阪市の公式資料をもとにした申込みガイドの要点を返す。section: flow=申込みの流れ、schedule=年間スケジュール、types=施設種別と認定区分、scoring=利用調整（点数）、fee=保育料と無償化、faq=よくある質問、all=すべて。',
  openWorld: false,
  inputSchema: {
    type: 'object',
    properties: { section: { type: 'string', enum: [...GUIDE_SECTION_IDS, 'all'], default: 'all' } },
    additionalProperties: false,
  },
  schema: v.strictObject({ section: v.optional(v.picklist([...GUIDE_SECTION_IDS, 'all']), 'all') }),
  handler({ section }) {
    const selected = GUIDE_CONTENT_SECTIONS.filter((s) => section === 'all' || s.id === section);
    const summaries = selected.map((s) => ({ section: s, summary: GUIDE_SUMMARIES[s.id]() }));
    const sections = summaries.map(({ section: s, summary }) => ({
      id: s.id,
      title: s.title,
      url: `${GUIDE_URL}#${s.id}`,
      content: summary.content,
      officialLinks: s.refs.map((key) => OFFICIAL_LINKS[key]),
    }));
    const text = [
      ...sections.flatMap((s, i) => [
        `## ${s.title}`,
        ...summaries[i].summary.lines,
        `公式資料: ${s.officialLinks.map((l) => `${l.label} ${l.url}`).join(' ／ ')}`,
        `詳しく: ${s.url}`,
        '',
      ]),
      GUIDE_SOURCE_NOTE,
    ].join('\n');
    return { text, structuredContent: { guideUrl: GUIDE_URL, sections, sourceNote: GUIDE_SOURCE_NOTE } };
  },
});

export const TOOLS: Record<string, ToolDef> = Object.fromEntries(
  [listWards, searchFacilities, getFacility, calculateOsakaScore, getApplicationGuide].map((tool) => [tool.name, tool]),
);
