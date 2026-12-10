// 一次情報（大阪市・各区役所の公開データ）から、アプリが読む src/data/facilities.json を生成する。
// 対象の区と取得元は scripts/wards.ts を参照。
//
// 入力（一次情報は sources/、手で整えた JSON と抽出結果は data/）
//   sources/city/sukusukudata.csv           大阪市「保育施設等 空き情報マップ」のデータ（全市。緯度経度・年齢別空き人数）
//   sources/<区>/list.xlsx             大阪市「保育施設等一覧（区別）」（施設種別・設置運営・郵便番号・運営法人）
//   sources/<区>/vacancy.xlsx|xls|pdf  区役所の空き情報（xlsx・xls の区は CSV と自動照合する）
//   sources/<区>/kigyo_page.html       区役所「企業主導型保育事業所の空き情報」ページ
//   data/<区>/pdf-details.json         各施設「基本情報」PDFからの抽出結果（extract-pdf-details.ts）
//   data/<区>/manual-details.json      自動抽出できない様式のPDFを目視転記したもの
//   data/<区>/ward-details.json        区の資料からの補完・ふりがな補正
//   data/<区>/websites.json            各施設の公式ホームページURL
//   data/<区>/kigyo-details.json       認可外保育施設一覧（詳細）PDFからの抽出結果（extract-kigyo-details.ts）
//   data/<区>/geocode-cache.json       住所検索結果（国土地理院）。座標が公開されていない企業主導型の位置と、所在地と座標の照合に使う
//   data/vacancy-history/YYYY-MM.json   入所月ごとの空き人数の記録（このスクリプトが書き足し、前月以前の推移として読む）
//
// 出力
//   src/data/facilities.json           アプリが読む公開データ
//   data/vacancy-history/YYYY-MM.json  今回の入所月の空き人数（同じ月なら上書き）
//   data/build-warnings.txt            人が判断する警告（1行1件、「[区] [コード] 内容」）。前回コミット分との差分を表示する
//
// 書き出す前に scripts/build-data/audit.ts で検査し、error が1件でもあれば何も書き出さずに終了コード1で終える。
// 通常の処理の記録（info）は build-warnings.txt に書かず、件数を標準出力に出す。
//
// 所在地と座標の照合は、新しい施設と前回から所在地か位置が変わった施設だけ住所検索する（変わらなければ通信しない）。
//
// Usage: node scripts/build-data.ts [--strict-warnings] [--verify-coords]
//   --strict-warnings  前回の build-warnings.txt になかった警告が出たら終了コード1にする（書き出しはする）
//   --verify-coords    全施設の所在地を住所検索して座標と照合する（キャッシュにない住所は国土地理院に問い合わせる）
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { parseJson, writeJson } from './json.ts';
import type { Dataset, Facility, Ward } from '../src/schema.ts';
import { CITY_SOURCES, WARDS } from './wards.ts';
import { parseCsv } from './build-data/csv.ts';
import { SRC, loadWardInputs, saveGeocodeCache } from './build-data/inputs.ts';
import { geocode, geocodeQuery } from './build-data/geocode.ts';
import { buildLicensed } from './build-data/licensed.ts';
import { reconcileVacancies } from './build-data/reconcile.ts';
import { buildKigyo } from './build-data/kigyo.ts';
import { readManifest, SNAPSHOT_IDS } from './snapshots.ts';
import { finishWard } from './build-data/ward.ts';
import { readWarnings, replaceWarnings } from './build-data/warnings.ts';
import { attachVacancyHistory, loadVacancySnapshots, writeVacancySnapshots } from './build-data/vacancy-history.ts';
import {
  auditCoordinateAddressMatches,
  auditDatasetDiff,
  auditDatasetInvariants,
  failedGeocodeFacilityIds,
  formatAuditFinding,
  selectFacilitiesForGeocodeCheck,
  type AuditFinding,
} from './build-data/audit.ts';
import type { InfoCode, Reporter } from './build-data/types.ts';
import type { WardDataFiles } from './data-schema.ts';

const { values: args } = parseArgs({
  options: {
    'strict-warnings': { type: 'boolean', default: false },
    'verify-coords': { type: 'boolean', default: false },
  },
});
const OUT = path.resolve('src/data/facilities.json');
const WARNINGS = path.resolve('data/build-warnings.txt');
const VACANCY_HISTORY = path.resolve('data/vacancy-history');
const snapshots = Object.fromEntries(await Promise.all(SNAPSHOT_IDS.map(async (id) => [id, await readManifest(id)] as const)));
const csv = parseCsv((await readFile(path.join(SRC, 'city', 'sukusukudata.csv'), 'utf8')).replace(/^﻿/, ''));
const [, ...csvRows] = csv;
const now = new Date();
const findings: AuditFinding[] = [];
const infoCounts = new Map<InfoCode, number>();
const facilities: Facility[] = [];
const wards: Ward[] = [];
const geocodeCaches = new Map<string, WardDataFiles['geocode-cache.json']>();

for (const ward of WARDS) {
  const report: Reporter = {
    warn: (code, message) => findings.push({ severity: 'warn', code, wardName: ward.name, message }),
    error: (code, message) => findings.push({ severity: 'error', code, wardName: ward.name, message }),
    info: (code) => infoCounts.set(code, (infoCounts.get(code) ?? 0) + 1),
  };
  const wardRows = csvRows.filter((r) => r[6] === ward.name);
  if (!wardRows.length) throw new Error(`${ward.name}: 空き情報CSVに該当行がない`);
  const input = await loadWardInputs(ward);
  const licensed = buildLicensed(ward, wardRows, input, report);
  await reconcileVacancies(ward, licensed, report);
  const { facilities: kigyo, asOf: kigyoAsOf } = await buildKigyo(ward, input, report);
  if (Object.keys(input.geocodeCache).length) {
    await saveGeocodeCache(ward.id, input.geocodeCache);
  }
  geocodeCaches.set(ward.id, input.geocodeCache);
  const wardFacilities = [...licensed, ...kigyo];
  wards.push(finishWard(ward, wardRows, wardFacilities, input, kigyoAsOf, report, snapshots[ward.id].fetchedOn));
  facilities.push(...wardFacilities);
}

// 前月以前の推移だけを添えるので、今回の入所月の記録を書き出す前に読んでも同じ結果になる
const facilitiesWithHistory = attachVacancyHistory(wards, facilities, await loadVacancySnapshots(VACANCY_HISTORY));

const data: Dataset = {
  generatedAt: now.toISOString(),
  citySnapshot: snapshots.city.fetchedOn,
  wards,
  commonSources: [
    { label: '大阪市「保育施設等 空き情報マップ」（位置情報・空き人数データ）', url: CITY_SOURCES.vacancyMap },
    {
      label: '大阪市「地域の児童が利用できる認可外保育施設一覧」（企業主導型の開所時間・定員・設置者）',
      url: CITY_SOURCES.ninkagaiPage,
    },
  ],
  facilities: facilitiesWithHistory,
};

const previous = await readFile(OUT, 'utf8').then(
  (text) => parseJson(text, 'facilities.json'),
  (error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  },
);
findings.push(...auditDatasetInvariants(data), ...(previous ? auditDatasetDiff(previous, data) : []));

// 所在地と座標の照合。対象の施設でキャッシュにない住所だけ住所検索する（前回失敗した施設も再試行する）
const retryGeocodeIds = failedGeocodeFacilityIds(await readWarnings(WARNINGS));
const geocodedWards = new Set<string>();
for (const f of selectFacilitiesForGeocodeCheck(previous, data, args['verify-coords'], retryGeocodeIds)) {
  const cache = geocodeCaches.get(f.ward);
  if (!cache) throw new Error(`${f.wardName}: 住所検索のキャッシュがない`);
  if (cache[geocodeQuery(f.address)]) continue;
  try {
    await geocode(f.address, cache);
    geocodedWards.add(f.ward);
  } catch (error) {
    // 照合のためだけの検索なので、失敗してもビルドは止めない（位置を住所検索で決める施設は buildKigyo で検索済み）
    findings.push({
      severity: 'warn',
      code: 'GEOCODE_CROSSCHECK_FAILED',
      wardName: f.wardName,
      facilityId: f.id,
      message: `${f.name}（${f.id}）の所在地を照合のために住所検索できなかった: ${error instanceof Error ? error.message : String(error)}`,
    });
  }
}
for (const [wardId, cache] of geocodeCaches) if (geocodedWards.has(wardId)) await saveGeocodeCache(wardId, cache);
findings.push(...auditCoordinateAddressMatches(data.facilities, geocodeCaches));
console.log(`情報 ${[...infoCounts].map(([code, n]) => `${code} ${n}`).join(', ') || 'なし'}`);

const errors = findings.filter((f) => f.severity === 'error');
if (errors.length) {
  console.error(`エラー ${errors.length} 件のため、facilities.json・空き人数の記録・build-warnings.txt を書き出さない`);
  for (const f of errors) console.error(`  ${formatAuditFinding(f)}`);
  process.exitCode = 1;
} else {
  await writeVacancySnapshots(VACANCY_HISTORY, wards, facilities);
  await mkdir(path.dirname(OUT), { recursive: true });
  await writeJson('facilities.json', OUT, data);
  console.log(
    `wrote ${facilities.length} facilities -> ${path.relative(process.cwd(), OUT)}  (${wards
      .map((w) => `${w.name} ${facilities.filter((f) => f.ward === w.id).length}`)
      .join(', ')})`,
  );
  const wardOrder = WARDS.map((w) => w.name);
  const warnings = findings
    .toSorted((a, b) => wardOrder.indexOf(a.wardName) - wardOrder.indexOf(b.wardName))
    .map(formatAuditFinding);
  const { added, resolved } = await replaceWarnings(WARNINGS, warnings);
  console.warn(
    `警告 ${warnings.length} 件 -> ${path.relative(process.cwd(), WARNINGS)}  (前回から新規 ${added.length} 件・解消 ${resolved.length} 件)`,
  );
  for (const w of added) console.warn(`  + ${w}`);
  for (const w of resolved) console.warn(`  - ${w}`);
  if (args['strict-warnings'] && added.length) {
    console.error(`--strict-warnings: 新しい警告が ${added.length} 件あるため失敗とする`);
    process.exitCode = 1;
  }
}
