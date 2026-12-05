import * as v from 'valibot';

export const TextSchema = v.pipe(
  v.string('文字列が必要です'),
  v.check((s) => s.trim().length > 0, '空でない文字列が必要です'),
);
export const CountSchema = v.pipe(
  v.number('人数は数値が必要です'),
  v.integer('人数は整数が必要です'),
  v.minValue(0, '人数は0以上が必要です'),
);
export const HttpUrlSchema = v.pipe(
  TextSchema,
  v.url('有効なURLが必要です'),
  v.regex(/^https?:\/\//i, 'URLはhttpまたはhttpsが必要です'),
);
const LatitudeSchema = v.pipe(
  v.number('緯度は数値が必要です'),
  v.minValue(-90, '緯度は-90以上が必要です'),
  v.maxValue(90, '緯度は90以下が必要です'),
);
const LongitudeSchema = v.pipe(
  v.number('経度は数値が必要です'),
  v.minValue(-180, '経度は-180以上が必要です'),
  v.maxValue(180, '経度は180以下が必要です'),
);
export const FacilityTypeSchema = v.picklist(['nursery', 'kodomoen', 'community', 'kigyo'], '施設種別が不正です');

const LicensingSchema = v.picklist(['licensed', 'unlicensed'], '認可区分が不正です');

export type FacilityType = v.InferOutput<typeof FacilityTypeSchema>;
export type Licensing = v.InferOutput<typeof LicensingSchema>;

export const LICENSING_BY_FACILITY_TYPE: Record<FacilityType, Licensing> = {
  nursery: 'licensed',
  kodomoen: 'licensed',
  community: 'licensed',
  kigyo: 'unlicensed',
};

export const CapacitySchema = v.pipe(
  v.strictObject({
    total: CountSchema,
    // 対象年齢だけの内訳や内訳なしの資料もあるため、6件固定にはしない。
    byAge: v.pipe(v.array(CountSchema), v.maxLength(6, '定員内訳は0〜5歳の最大6件です')),
  }),
  v.check(
    (c) => c.byAge.length === 0 || c.byAge.reduce((sum, n) => sum + n, 0) === c.total,
    '定員内訳の合計が総定員と一致しません',
  ),
);

export const inOsakaCity = ({ lat, lng }: { lat: number; lng: number }) =>
  lat > 34.55 && lat < 34.8 && lng > 135.35 && lng < 135.6;

const facilityIssue = (f: { wardName: string; ward: string; id: string }, message: string) =>
  `${f.wardName} (${f.ward}) 施設 ${f.id}: ${message}`;

export const GsiHitSchema = v.object({
  properties: v.object({ title: TextSchema }),
  geometry: v.object({ coordinates: v.tuple([LongitudeSchema, LatitudeSchema]) }),
});

const SharedVacancySchema = v.object({ ages: v.array(v.number()), count: CountSchema });

interface VacancyState {
  vacancies: (number | null)[];
  sharedVacancy: v.InferOutput<typeof SharedVacancySchema> | null;
}

/** 年齢別の空き人数と共有枠の整合性の問題を返す（施設の現在値と過去月の両方で使う） */
function vacancyStateIssues({ vacancies, sharedVacancy: shared }: VacancyState): string[] {
  const issues: string[] = [];
  if (vacancies.length !== 6) issues.push('空き人数は0〜5歳の6件が必要です');
  if (shared) {
    if (
      shared.ages.length < 2 ||
      new Set(shared.ages).size !== shared.ages.length ||
      shared.ages.some((a) => !Number.isInteger(a) || a < 0 || a > 5)
    ) {
      issues.push('共有枠の年齢は0〜5歳の異なる2件以上が必要です');
    }
    if (shared.ages.some((a) => vacancies[a] !== shared.count)) issues.push('共有枠の人数が該当年齢の空き人数と一致しません');
  }
  return issues;
}

const vacancyStateFields = {
  vacancies: v.array(v.nullable(CountSchema)),
  sharedVacancy: v.nullable(SharedVacancySchema),
};

function checkVacancyState<T extends VacancyState>() {
  return v.rawCheck<T>(({ dataset, addIssue }) => {
    if (dataset.typed) for (const message of vacancyStateIssues(dataset.value)) addIssue({ message });
  });
}

/** 1か月分の年齢別空き人数（月ごとの記録ファイルの1施設分） */
export const VacancyStateSchema = v.pipe(v.object(vacancyStateFields), checkVacancyState());

export const VacancyMonthSchema = v.pipe(
  v.string('月は文字列が必要です'),
  v.regex(/^\d{4}-(0[1-9]|1[0-2])$/, '月はYYYY-MM形式が必要です'),
);

const VacancyHistoryEntrySchema = v.pipe(v.object({ month: VacancyMonthSchema, ...vacancyStateFields }), checkVacancyState());

export const FacilitySchema = v.pipe(
  v.object({
    id: TextSchema,
    /** 区の id（scripts/wards.ts） */
    ward: TextSchema,
    wardName: TextSchema,
    name: TextSchema,
    kana: v.string('ふりがなは文字列が必要です'),
    /** 施設種別。保育所・認定こども園・地域型保育事業・企業主導型保育事業所 */
    facilityType: FacilityTypeSchema,
    /** 認可区分。認可または認可外 */
    licensing: LicensingSchema,
    detailType: v.nullable(TextSchema),
    ownership: v.nullable(TextSchema),
    operator: v.nullable(TextSchema),
    postalCode: v.nullable(TextSchema),
    address: TextSchema,
    phone: TextSchema,
    lat: LatitudeSchema,
    lng: LongitudeSchema,
    /** 0〜5歳クラスの空き人数。null はその年齢の受入れなし、0 は空きなし */
    vacancies: v.array(v.nullable(CountSchema)),
    /** 複数年齢で共有する空き人数（例: 1・2歳あわせて1人）。vacancies の該当年齢にも同じ数が入っている */
    sharedVacancy: v.nullable(SharedVacancySchema),
    capacity: v.nullable(CapacitySchema),
    hours: v.nullable(v.object({ weekday: TextSchema, saturday: v.nullable(TextSchema), holiday: v.nullable(TextSchema) })),
    services: v.array(TextSchema),
    approvedOn: v.nullable(TextSchema),
    note: v.nullable(TextSchema),
    website: v.nullable(HttpUrlSchema),
    websiteLabel: v.nullable(TextSchema),
    infoPdfUrl: v.nullable(HttpUrlSchema),
    infoPdfLabel: v.nullable(TextSchema),
    /** 前月以前の空き人数。古い月から順に並ぶ */
    vacancyHistory: v.optional(v.array(VacancyHistoryEntrySchema), []),
  }),
  v.rawCheck(({ dataset, addIssue }) => {
    if (!dataset.typed) return;
    const f = dataset.value;
    const issue = (message: string) => addIssue({ message: facilityIssue(f, message) });
    vacancyStateIssues(f).forEach(issue);
    if (!inOsakaCity(f)) issue('座標が大阪市内の範囲外です');
    if (f.licensing !== LICENSING_BY_FACILITY_TYPE[f.facilityType]) issue('施設種別に対応する認可区分と一致しません');
  }),
);

const SourceSchema = v.object({ label: TextSchema, url: HttpUrlSchema });
const isRealDate = (date: string) => {
  const timestamp = Date.parse(date);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === date;
};

export const SnapshotDateSchema = v.pipe(
  v.string(),
  v.isoDate('取得日はYYYY-MM-DD形式が必要です'),
  v.check(isRealDate, '実在する取得日が必要です'),
);

const AdmissionDateSchema = v.pipe(
  v.string(),
  v.isoDate('入所日はYYYY-MM-DD形式が必要です'),
  v.check((date) => date.endsWith('-01') && isRealDate(date), '入所日は実在する月初日が必要です'),
);

export const WardSchema = v.pipe(
  v.object({
    id: TextSchema,
    name: TextSchema,
    snapshot: SnapshotDateSchema,
    vacancyAsOf: TextSchema,
    vacancyFor: TextSchema,
    admissionDate: AdmissionDateSchema,
    kigyoVacancyAsOf: v.nullable(TextSchema),
    sources: v.pipe(v.array(SourceSchema), v.minLength(1, '区の出典が必要です')),
  }),
  v.check(
    (ward) => Number(ward.vacancyFor.match(/^(\d{1,2})月1日入所用$/)?.[1]) === Number(ward.admissionDate.slice(5, 7)),
    '入所月の表示と入所日が一致しません',
  ),
);

export const DatasetSchema = v.pipe(
  v.object({
    generatedAt: v.pipe(TextSchema, v.isoTimestamp('生成日時はISO形式が必要です')),
    citySnapshot: SnapshotDateSchema,
    wards: v.pipe(v.array(WardSchema), v.minLength(1, '区が必要です')),
    commonSources: v.pipe(v.array(SourceSchema), v.minLength(1, '共通の出典が必要です')),
    facilities: v.array(FacilitySchema),
  }),
  v.rawCheck(({ dataset, addIssue }) => {
    if (!dataset.typed) return;
    const data = dataset.value;
    const wards = new Map<string, string>();
    const admissionMonths = new Map(data.wards.map((w) => [w.id, w.admissionDate.slice(0, 7)]));
    for (const w of data.wards) {
      if (wards.has(w.id)) addIssue({ message: `${w.name} (${w.id}): 区IDが重複しています` });
      wards.set(w.id, w.name);
      const monthIndex = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));
      const monthDifference = monthIndex(w.admissionDate) - monthIndex(w.snapshot);
      if (monthDifference < -1 || monthDifference > 3)
        addIssue({ message: w.name + ' (' + w.id + '): 入所日は取得月の1か月前から3か月後の範囲が必要です' });
      if (!data.facilities.some((f) => f.ward === w.id)) addIssue({ message: `${w.name} (${w.id}): 施設が1件もありません` });
    }
    const ids = new Set<string>();
    for (const f of data.facilities) {
      const issue = (message: string) => addIssue({ message: facilityIssue(f, message) });
      if (ids.has(f.id)) issue('施設IDが重複しています');
      ids.add(f.id);
      if (!wards.has(f.ward)) issue('区がwardsに存在しません');
      else if (wards.get(f.ward) !== f.wardName) issue('区名がwardsと一致しません');
      const currentMonth = admissionMonths.get(f.ward);
      f.vacancyHistory.forEach((entry, i) => {
        const previous = f.vacancyHistory[i - 1];
        if (previous && previous.month >= entry.month)
          issue(`空き人数の推移は古い月から重複なく並べる必要があります（${entry.month}）`);
        if (currentMonth && entry.month >= currentMonth) issue(`空き人数の推移に入所月以降の月があります（${entry.month}）`);
      });
    }
  }),
);

export const HomeSchema = v.object({ lat: LatitudeSchema, lng: LongitudeSchema, label: TextSchema });

export type Facility = v.InferOutput<typeof FacilitySchema>;
export type VacancyHistoryEntry = v.InferOutput<typeof VacancyHistoryEntrySchema>;
export type Source = v.InferOutput<typeof SourceSchema>;
export type Ward = v.InferOutput<typeof WardSchema>;
export type Dataset = v.InferOutput<typeof DatasetSchema>;
export type Home = v.InferOutput<typeof HomeSchema>;
