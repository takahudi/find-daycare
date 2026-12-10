import type { Facility } from '../../src/schema.ts';
import type { WardConfig } from '../wards.ts';
import type { Reporter } from './types.ts';
import type { ListedFacility, WardInputs } from './inputs.ts';
import { addressKey, cell, comparableAddressKey, normName, normPhone, parseShared, vacancy } from './text.ts';

// 空き情報CSVで施設情報PDFのURLが空欄の施設（施設一覧ページ上のPDFと名称で対応付け）
const PDF_FALLBACK: Record<string, string> = {
  ブライトこども園大阪谷町: 'https://www.city.osaka.lg.jp/kodomo/cmsfiles/contents/0000012/12677/k5-3-buraitooosakatanimati.pdf',
  谷町中央こども園: 'https://www.city.osaka.lg.jp/kodomo/cmsfiles/contents/0000012/12677/h5-18-tanimachichuo.pdf',
  なにわのみやPreSchool: 'https://www.city.osaka.lg.jp/kodomo/cmsfiles/contents/0000012/12677/h5-23-naniwanomiya.pdf',
  // 認定こども園への移行でPDF名が変わった施設（CSVは移行前のPDF名のまま）
  明の守たまつ保育園: 'https://www.city.osaka.lg.jp/kodomo/cmsfiles/contents/0000012/12687/k14-2-akenomoritamatu.pdf',
  粉浜学園: 'https://www.city.osaka.lg.jp/kodomo/cmsfiles/contents/0000012/12693/k20-10-kohamagakuenn.pdf',
};
// 市は施設一覧のPDFの通し番号だけを振り直すことがあり（k5-5-arbanchilduemachi.pdf → k5-1-arbanchilduemachi.pdf）、
// CSVや PDF_FALLBACK は古い名前のまま残る。通し番号を除いた名前が1件だけ一致すれば同じ施設のPDFとみなす
const pdfSlug = (file: string) => file.replace(/^[a-z]+\d+-\d+-/, '');
function findListedPdf(url: string, listedPdfs: Set<string>) {
  const file = url.split('/').pop()!;
  if (listedPdfs.has(file)) return url;
  const same = [...listedPdfs].filter((l) => pdfSlug(l) === pdfSlug(file));
  return same.length === 1 ? url.replace(/[^/]+$/, same[0]) : undefined;
}
type LicensedFacilityType = Exclude<Facility['facilityType'], 'kigyo'>;
const FACILITY_TYPE: Record<string, LicensedFacilityType> = {
  保育所: 'nursery',
  認定こども園: 'kodomoen',
  地域型: 'community',
};

/** 施設一覧（list.xlsx）の施設種別のうち、空き情報CSVの各分類に当たるもの */
export const DETAIL_TYPES: Record<LicensedFacilityType, RegExp> = {
  // 保育所型認定こども園に移行した保育所は、CSVの分類が「保育所」のまま残る（西成区の玉出東保育園）
  nursery: /^保育所(?:\(分園\)|型認定こども園)?$/,
  kodomoen: /認定こども園/,
  community: /^(?:小規模保育|事業所内保育|家庭的保育|居宅訪問型保育)/,
};
/** 分園の名前は本園と対応付けない。一覧の施設種別だけが分園の行（名前に「分園」がない）はCSVの名前にも「分園」がない */
const branchConflict = (facilityName: string, l: ListedFacility) =>
  /分園/.test(facilityName) ? !/分園/.test(l.name + l.detailType) : /分園/.test(l.name);
const townName = (address: string, wardName: string) => comparableAddressKey(address, wardName)?.match(/^\D+/)?.[0];
const sameListing = (a: ListedFacility, b: ListedFacility) =>
  (['detailType', 'ownership', 'postalCode', 'address', 'operator'] as const).every((k) => a[k] === b[k]);

/**
 * 空き情報CSVの施設を施設一覧の行と対応付ける。法人の本園・分園・姉妹園は電話番号を共有していることがあり、
 * CSVの電話番号が姉妹園の番号のこともあるので、電話番号だけでは対応付けない。
 * 施設種別が合い、分園と本園を取り違えない行のうち、施設名の一致 > 所在地（町名・番地）の一致 > 電話番号の一致 の順に選ぶ。
 * 電話番号は施設名か所在地も近いときだけ使う（一覧の名前は「学校法人〇〇 …すみれ幼稚園」のように法人名付きのことがある）
 */
export function matchListedFacility(
  list: readonly ListedFacility[],
  facility: { wardName: string; name: string; address: string; phone: string; facilityType: LicensedFacilityType },
): ListedFacility | undefined {
  const name = normName(facility.name);
  const address = addressKey(facility.address, facility.wardName);
  const sameAddress = (l: ListedFacility) => {
    const k = addressKey(l.address, facility.wardName);
    return !!address && !!k && (k === address || k.startsWith(`${address}-`) || address.startsWith(`${k}-`));
  };
  const scored = list
    .filter((l) => DETAIL_TYPES[facility.facilityType].test(l.detailType) && !branchConflict(facility.name, l))
    .map((l) => {
      const listedName = normName(l.name);
      const exactName = listedName === name;
      const nearName = listedName.includes(name) || name.includes(listedName);
      const phone = normPhone(l.phone) === normPhone(facility.phone);
      const addr = sameAddress(l);
      const eligible = exactName || addr || (phone && nearName);
      return { l, score: eligible ? (exactName ? 4 : 0) + (addr ? 2 : 0) + (phone ? 1 : 0) : 0 };
    })
    .filter(({ score }) => score > 0);
  const best = Math.max(0, ...scored.map(({ score }) => score));
  const top = scored.filter(({ score }) => score === best).map(({ l }) => l);
  // 同じ所在地の「第1分園」「第2分園」のように、区別できなくても使う値が同じなら1件目でよい
  return top.length && top.every((l) => sameListing(l, top[0])) ? top[0] : undefined;
}

export function buildLicensed(ward: WardConfig, wardRows: string[][], input: WardInputs, report: Reporter): Facility[] {
  const { list, pdfDetails, manualDetails, wardDetails, websites, listedPdfs } = input;
  const wardFacilities: Facility[] = [];
  const limitedRows: { id: string; name: string; vacancies: Facility['vacancies'] }[] = [];

  for (const r of wardRows) {
    const [lat, lng, rawName, kana, address, , , phone, csvInfoUrl, category, v0, v1, v2, v3, v4, v5, , , , sortKey] = r;
    const name = cell(rawName);
    const key = normName(rawName);
    // 「３歳～5歳で２名」（最初の年齢の欄に書き、残りは空欄）は、該当年齢で共有する空きとして扱う
    const raw = [v0, v1, v2, v3, v4, v5];
    const sharedVacancy = raw.map(parseShared).find(Boolean) ?? null;
    // 「調整中」（東住吉区）は受入れ可否が未定の年齢。空き人数は出さず注記に残す
    const pendingAges = raw.flatMap((v, age) => (cell(v ?? '') === '調整中' ? [age] : []));
    const vacancies = raw.map((v, age) =>
      sharedVacancy?.ages.includes(age) ? sharedVacancy.count : pendingAges.includes(age) ? null : vacancy(v),
    );
    // 「〇〇【期間限定】」「〇〇【期間限定保育】」（西淀川区）は同じ施設の期間限定保育の枠（別行）。施設カードの注記にまとめる
    if (/【期間限定(?:保育)?】/.test(name)) {
      limitedRows.push({ id: `${ward.id}-${sortKey}`, name, vacancies });
      continue;
    }
    // 分園などで空き人数が本園に含まれる行（全年齢「-」で施設情報もない）は除外する
    if (vacancies.every((v) => v === null) && !csvInfoUrl) {
      report.info('VACANCY_ALL_DASH_EXCLUDED', `空き人数が全年齢「-」のため除外: ${name}`);
      continue;
    }
    if (!FACILITY_TYPE[category]) throw new Error(`unknown category: ${category}`);
    const listed = matchListedFacility(list, {
      wardName: ward.name,
      name,
      address: cell(address),
      phone: cell(phone),
      facilityType: FACILITY_TYPE[category],
    });
    if (!listed) report.warn('LIST_UNMATCHED', `施設一覧に見つからない: ${name}`);
    const [csvTown, listedTown] = [cell(address), listed?.address ?? ''].map((a) => townName(a, ward.name));
    if (csvTown && listedTown && csvTown !== listedTown)
      report.warn(
        'LICENSED_ADDRESS_MISMATCH',
        `CSVと施設一覧で所在地の町名が違う: ${name} CSV=${cell(address)} 一覧=${listed?.address}`,
      );

    // CSVのPDFのURLが施設一覧ページにない（リンク切れ）ものは載せない
    const infoUrl = [csvInfoUrl, PDF_FALLBACK[key]].map((u) => u && findListedPdf(u, listedPdfs)).find(Boolean);
    if (csvInfoUrl && !infoUrl)
      report.warn('PDF_LINK_MISSING', `CSVの施設情報PDFが施設一覧ページにないため非掲載: ${name} ${csvInfoUrl}`);
    if (csvInfoUrl && infoUrl && infoUrl !== csvInfoUrl)
      report.info(
        'PDF_RENAMED',
        `CSVの施設情報PDFが施設一覧ページで改名されているため、改名後のPDFを使用: ${name} ${infoUrl.split('/').pop()}`,
      );
    const pdfFile = infoUrl?.split('/').pop();
    const auto = pdfFile ? pdfDetails[pdfFile] : undefined;
    const manual = pdfFile ? manualDetails[pdfFile] : undefined;
    const extra = wardDetails[key];
    const detail =
      auto || manual || extra?.weekday || extra?.note
        ? { ...extra, ...auto, ...manual, note: manual?.note ?? extra?.note ?? auto?.note ?? null }
        : null;
    // 施設基本情報PDFがあるのに読めなかったものは公開データの検査（PDF_WITHOUT_HOURS）で出す
    if (!detail?.weekday && !infoUrl) report.warn('DETAIL_HOURS_MISSING', `施設の詳細情報（開所時間）なし: ${name}`);
    // ふりがな: 手動補正 > 基本情報PDF > 空き情報CSV（CSVは仮称・旧名称のままのものがある）
    const reading = (
      extra?.kana ??
      auto?.kana?.replace(/^(?:ようほれんけいがた|ようちえんがた|ほいくしょがた)?にんていこどもえん/, '') ??
      kana
    ).replace(/[\s　]+/g, '');
    const site = websites[key];
    // CSVの施設番号が別の施設と重なっていることがある（鶴見区のポピンズナーサリースクール鶴見緑地と茨田東こども園）。後の行は基本情報PDFの名前を足して区別する
    // IDは共有URLに入るため、施設一覧ページ側でPDFが改名されても変わらないようCSVのPDF名を使う
    const baseId = `${ward.id}-${sortKey}`;
    const idPdf = csvInfoUrl ? csvInfoUrl.split('/').pop() : pdfFile;
    const id = wardFacilities.some((x) => x.id === baseId) ? `${baseId}-${(idPdf ?? key).replace(/\.pdf$/, '')}` : baseId;
    if (id !== baseId) report.warn('CSV_ID_DUPLICATE', `CSVの施設番号 ${sortKey} が重複しているため、IDを ${id} にした: ${name}`);

    wardFacilities.push({
      id,
      ward: ward.id,
      wardName: ward.name,
      // CSVの施設名の誤記（旭区「AIAI NIMI 太子橋今市」）は ward-details.json の name で直す
      name: extra?.name ?? name,
      kana: reading,
      facilityType: FACILITY_TYPE[category],
      // 市の認可施設の一覧から作るので認可。施設種別との対応はスキーマで確かめる
      licensing: 'licensed',
      detailType: listed?.detailType ?? null,
      ownership: listed?.ownership ?? null,
      operator: listed?.operator ?? null,
      postalCode: listed?.postalCode ?? null,
      // CSVの住所は区名から始まる。区名が抜けている行（本園・分園の併記など）は施設一覧の住所を使う
      // 仮園舎が他区にある施設（都島区の毛馬保育所は旭区赤川）は、その区名のまま使う
      address: `大阪市${/^\S+?区/.test(cell(address)) ? cell(address) : (listed?.address ?? `${ward.name}${cell(address)}`)}`,
      phone: cell(phone),
      lat: Number(lat),
      lng: Number(lng),
      vacancies,
      sharedVacancy,
      // 昼間と夜間で共有するPDFの定員は昼間の分なので、夜間保育所の行には出さない
      capacity: /夜間/.test(name) && detail?.nightHours ? null : (detail?.capacity ?? null),
      // 昼間と夜間で1つのPDFを共有する施設は、夜間保育所の行に夜間の開所時間（月〜土）を使う
      hours:
        /夜間/.test(name) && detail?.nightHours
          ? { weekday: detail.nightHours, saturday: detail.nightHours, holiday: null }
          : detail?.weekday
            ? { weekday: detail.weekday, saturday: detail.saturday ?? null, holiday: null }
            : null,
      services: detail?.services ?? [],
      approvedOn: detail?.approvedOn ?? null,
      note:
        [
          detail?.note,
          sharedVacancy && `${sharedVacancy.ages.join('・')}歳クラスの空きはあわせて${sharedVacancy.count}人です。`,
          pendingAges.length && `${pendingAges.join('・')}歳クラスの空きは区の空き情報で「調整中」です。`,
          /夜間/.test(name) &&
            detail?.nightHours &&
            '開所時間は市の施設基本情報PDF（昼間の保育所と共通）の夜間の欄より。PDFに夜間の定員の記載がないため、定員は掲載していません。',
        ]
          .filter(Boolean)
          .join('') || null,
      // websites.json に url: null で載っている施設は、リンク切れ等のため意図的に非掲載
      website: site ? site.url : (detail?.url ?? null),
      websiteLabel: site?.url ? site.label : !site && detail?.url ? '施設URL（市の施設基本情報より）' : null,
      infoPdfUrl: infoUrl ?? null,
      infoPdfLabel: infoUrl ? '市の施設基本情報(PDF)' : null,
      vacancyHistory: [],
    });
  }

  for (const l of limitedRows) {
    // 本体と同じ施設番号の区（天王寺区）と、別の番号の区（西淀川区）があるので、番号がなければ名前で探す
    const base = normName(l.name.replace(/\s*【期間限定(?:保育)?】/, ''));
    const f = wardFacilities.find((x) => x.id === l.id) ?? wardFacilities.find((x) => normName(x.name) === base);
    if (!f) throw new Error(`${ward.name}: 期間限定枠の本体の施設がない: ${l.name}`);
    // 空きのある年齢があればその年齢だけを書く（区の表では枠のない年齢は空欄）
    const ages = l.vacancies.some((v) => v !== null && v > 0)
      ? l.vacancies.map((v) => v !== null && v > 0)
      : l.vacancies.map((v) => v !== null);
    const open = l.vacancies.map((v, age) => (ages[age] ? `${age}歳児${v}人` : null)).filter(Boolean);
    f.note = `${f.note || ''}期間限定保育の枠もあります（空き: ${open.join('・')}）。`;
  }

  return wardFacilities;
}
