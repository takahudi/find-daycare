import type { FacilityType, Licensing } from '../../src/schema.ts';

interface OfficialLink {
  readonly label: string;
  readonly url: string;
}

export const OFFICIAL_LINKS = {
  guideR9: {
    label: '大阪市「令和9年度 保育施設・保育事業利用の案内について」',
    url: 'https://www.city.osaka.lg.jp/kodomo/page/0000682656.html',
  },
  guidePdfR9: {
    label: '大阪市「令和9年度 保育施設・保育事業利用の案内」（PDF）',
    url: 'https://www.city.osaka.lg.jp/kodomo/cmsfiles/contents/0000682/682656/riyouannnai20260908.pdf',
  },
  scoringPdfR9: {
    label: '大阪市「令和9年度 保育利用調整基準」（PDF）',
    url: 'https://www.city.osaka.lg.jp/kodomo/cmsfiles/contents/0000682/682656/15.tyouseikijyun.pdf',
  },
  scheduleR9: {
    label: '大阪市「令和9年度 保育施設・事業の利用申込書の配付・受付期間等について」',
    url: 'https://www.city.osaka.lg.jp/kodomo/page/0000683147.html',
  },
  formsR9: {
    label: '大阪市「令和9年度 保育施設・事業の利用申込みに係る各種証明様式について」',
    url: 'https://www.city.osaka.lg.jp/kodomo/page/0000682977.html',
  },
  applicationsR9: {
    label: '大阪市「令和9年度保育施設等利用申込み状況の公表について」',
    url: 'https://www.city.osaka.lg.jp/kodomo/page/0000689329.html',
  },
  vacancyInfo: {
    label: '大阪市「大阪市内保育施設等の空き情報について」',
    url: 'https://www.city.osaka.lg.jp/kodomo/page/0000293428.html',
  },
  facilityList: {
    label: '大阪市「保育施設等一覧（認定こども園・保育所・地域型保育事業）」',
    url: 'https://www.city.osaka.lg.jp/kodomo/page/0000002800.html',
  },
  serviceCategory: {
    label: '大阪市「大阪市内の保育所・保育サービス」',
    url: 'https://www.city.osaka.lg.jp/kodomo/category/3002-3-5-0-0-0-0-0-0-0.html',
  },
  kigyoAbout: {
    label: '大阪市「企業主導型保育事業について」',
    url: 'https://www.city.osaka.lg.jp/kodomo/page/0000405209.html',
  },
  unlicensedAbout: {
    label: '大阪市「認可外保育施設について（利用をお考えの方へ）」',
    url: 'https://www.city.osaka.lg.jp/kodomo/page/0000495917.html',
  },
  unlicensedList: {
    label: '大阪市「地域の児童が利用できる認可外保育施設一覧」',
    url: 'https://www.city.osaka.lg.jp/kodomo/page/0000585842.html',
  },
  freeLicensed02: {
    label: '大阪市「認可保育施設の0～2歳児の保育料無償化について」',
    url: 'https://www.city.osaka.lg.jp/kodomo/page/0000608688.html',
  },
  freeOverview: {
    label: '大阪市「幼児教育・保育の無償化」',
    url: 'https://www.city.osaka.lg.jp/kodomo/page/0000349320.html',
  },
  freeKigyo02: {
    label: '大阪市「企業主導型保育事業の0～2歳児の保育料無償化について」',
    url: 'https://www.city.osaka.lg.jp/kodomo/page/0000677986.html',
  },
  feeNoticeR8: {
    label: '大阪市「令和8年度 保育施設等の保育料のお知らせ」',
    url: 'https://www.city.osaka.lg.jp/kodomo/page/0000501253.html',
  },
  guideR8: {
    label: '大阪市「令和8年度 保育施設・保育事業利用の案内について」',
    url: 'https://www.city.osaka.lg.jp/kodomo/page/0000656530.html',
  },
  wardCenters: {
    label: '大阪市「各区役所・保健福祉センター一覧」',
    url: 'https://www.city.osaka.lg.jp/fukushi/page/0000371237.html',
  },
  onlineSystem: {
    label: '大阪市行政オンラインシステム',
    url: 'https://lgpos.task-asp.net/cu/271004/ea/residents/portal/home',
  },
} as const satisfies Record<string, OfficialLink>;

export type OfficialLinkKey = keyof typeof OFFICIAL_LINKS;

export const GUIDE_LASTMOD = '2026-12-05';

export const GUIDE_SOURCE_NOTE =
  'このページは、大阪市の公式資料（「令和9年度 保育施設・保育事業利用の案内」「令和9年度 保育利用調整基準」など）を2026年12月に確認した内容をまとめたものです。制度・日程・点数は年度ごとに変わることがあるため、申込み前に必ず最新の公式資料と、お住まいの区の保健福祉センター（保育担当）でご確認ください。';

export type GuideContentSectionId = 'flow' | 'schedule' | 'types' | 'scoring' | 'fee' | 'faq';

interface GuideContentSection {
  readonly id: GuideContentSectionId;
  readonly title: string;
  readonly refs: readonly [OfficialLinkKey, ...OfficialLinkKey[]];
}

export const GUIDE_CONTENT_SECTIONS: readonly GuideContentSection[] = [
  {
    id: 'flow',
    title: '利用申込みの流れ',
    refs: ['guideR9', 'guidePdfR9', 'formsR9', 'scheduleR9', 'onlineSystem', 'wardCenters'],
  },
  {
    id: 'schedule',
    title: '年間スケジュール（4月入所・年度途中の入所）',
    refs: ['scheduleR9', 'guideR9', 'guideR8', 'guidePdfR9', 'applicationsR9', 'vacancyInfo'],
  },
  {
    id: 'types',
    title: '施設種別と認定区分',
    refs: ['guidePdfR9', 'serviceCategory', 'facilityList', 'kigyoAbout', 'unlicensedAbout', 'unlicensedList'],
  },
  { id: 'scoring', title: '利用調整（点数）の仕組み', refs: ['scoringPdfR9', 'guidePdfR9', 'guideR9'] },
  { id: 'fee', title: '保育料と無償化', refs: ['freeLicensed02', 'freeKigyo02', 'freeOverview', 'feeNoticeR8', 'guidePdfR9'] },
  {
    id: 'faq',
    title: 'よくある質問',
    refs: ['guideR9', 'guidePdfR9', 'vacancyInfo', 'freeOverview', 'kigyoAbout', 'unlicensedAbout'],
  },
];

export const SOURCES_SECTION = { id: 'sources', title: '公式資料一覧' } as const;

export const GUIDE_SECTIONS = [...GUIDE_CONTENT_SECTIONS, SOURCES_SECTION] as const;

interface FlowStep {
  readonly title: string;
  readonly body: readonly string[];
  readonly items?: readonly string[];
}

export const FLOW_INTRO =
  '保育所・認定こども園（2号・3号認定）・地域型保育事業の利用は、原則としてお住まいの区の保健福祉センター（保育担当）へ申し込みます。ほかの区の施設を希望する場合も、申込み先はお住まいの区です。';

export const FLOW_STEPS: readonly FlowStep[] = [
  {
    title: '希望する施設を見学する',
    body: [
      '大阪市の利用案内では、必ず希望する保育施設等を申込児童と一緒に実際に見学してから申し込むよう案内しています。',
      '感染症等の影響で見学できない場合も、保育方針・開所時間・保育料以外の実費（日用品・文房具等）を電話やホームページ等で確認します。',
    ],
  },
  {
    title: '必要書類をそろえる',
    body: ['主な書類は次のとおりです。証明様式は大阪市ホームページからダウンロードできます。'],
    items: [
      '全員：「子どものための教育・保育給付保育認定（変更）申請書兼保育施設・事業利用調整申込書・利用調整調査票（その1）」「利用調整調査票（その2）」「個人情報に係る同意書及び利用申込みに係る確認書」「個人番号記載用紙（マイナンバー）」と本人確認書類',
      '保育が必要な理由の証明（父母いずれも該当分）：就労証明書（証明様式①。自営業は確定申告書控等）、母子健康手帳の写し（妊娠・出産）、疾病・障がい・介護・看護状況申告書（証明様式②）、就学等証明書・求職活動状況申告書（証明様式③）など',
      '世帯の状況に応じて：認可外保育施設の利用にかかる証明書、保育理由証明及び申告書（20歳以上65歳未満の同居親族やおおむね1km圏内の65歳未満の別居祖父母等が保育できない場合）、優先利用申込書（保育士等用・大規模マンション居住者用）など',
    ],
  },
  {
    title: '受付日時をオンラインで予約する（4月入所の1次調整）',
    body: [
      '4月入所の1次調整は、全24区で「大阪市行政オンラインシステム」による受付日時の事前予約が必要です（新規利用者登録が必要。利用できない場合はお住まいの区の保健福祉センター保育担当へ問い合わせ）。',
      '2次調整以降の受付方法は区によって異なります。',
    ],
  },
  {
    title: '提出前に申込書類の控えを取る',
    body: [
      '提出した書類は原則として返却されません。利用保留となって育児休業給付金の延長手続きを行う場合は申込書類（全ページ）の写しが必要なため、提出前にコピーや写真データで控えておきます。',
    ],
  },
  {
    title: '区の保健福祉センターで受付・面接',
    body: [
      '受付とあわせて、区保健福祉センターの職員による面接があります。原則として申込児童と一緒に来庁します（出産・出生後おおむね2か月以内で難しい場合は、申込み先の区保健福祉センターへ相談）。',
    ],
  },
];

export const FLOW_DIRECT_NOTE =
  '企業主導型保育事業所とその他の認可外保育施設は、区役所の利用調整の対象外です。見学のうえ、施設と直接契約・直接申込みを行います。';

interface ScheduleRow {
  readonly date: string;
  readonly event: string;
}

export const APRIL_PRIMARY_CAPTION = '1次調整（令和9年4月1日利用開始の日程。年度により変わるため最新の利用案内をご確認ください）';

export const APRIL_PRIMARY_SCHEDULE: readonly ScheduleRow[] = [
  { date: '令和8年9月4日（金）〜', event: '申込書の配付開始（市ホームページからダウンロード可）' },
  { date: '令和8年9月9日（水）', event: '募集予定人数の公表・1次調整のオンライン予約開始（9時〜）' },
  { date: '令和8年10月1日（木）〜10月15日（木）', event: '1次調整の受付期間' },
  { date: '令和8年10月28日（水）', event: '1次調整の申込状況の公表' },
  { date: '令和8年11月16日（月）', event: '1次調整の希望施設変更・不足書類の追加提出期限' },
  { date: '令和9年1月25日（月）', event: '1次調整の結果通知の発送（27日以降順次到着）' },
];

export const APRIL_SECONDARY_CAPTION = '2次調整（1次調整の受付に間に合わなかった場合や利用保留となった場合）';

export const APRIL_SECONDARY_SCHEDULE: readonly ScheduleRow[] = [
  { date: '令和9年1月8日（金）〜2月5日（金）', event: '2次調整の受付期間（希望変更・不足書類の提出期限を含む）' },
  { date: '令和9年1月25日（月）', event: '2次調整の募集予定人数の公表' },
  { date: '令和9年2月26日（金）', event: '2次調整の結果通知の発送（3月2日以降順次到着）' },
];

export const APRIL_AFTER_NOTE =
  '育児休業中や就労内定で4月から利用を始めた場合は、原則として4月中に復職・就労を始め、5月末までに復職証明書または就労証明書を提出します。';

export const MIDYEAR_ITEMS: readonly string[] = [
  '申込み・希望施設の変更の期限は、利用開始を希望する月の前月5日（閉庁日の場合は翌開庁日）までです。',
  '空き情報は毎月1日に大阪市ホームページ・各区ホームページ等で公表されます（予定人数のため、利用調整の時点で変わる場合があります）。',
  '利用保留となった場合は、取下げがない限り同じ年度内（3月利用開始分まで）引き続き利用調整の対象となり、同じ年度内の再申込みは不要です（前月から引き続き保留の場合、結果通知は再発送されません）。年度をまたぐ場合は、新年度の申込みが別に必要です。',
];

interface FacilityTypeGuide {
  readonly type: FacilityType;
  readonly officialName: string;
  readonly licensing: Licensing;
  readonly target: string;
  readonly certification: string;
  readonly applyTo: string;
  readonly description: string;
}

export const FACILITY_TYPE_GUIDES: readonly FacilityTypeGuide[] = [
  {
    type: 'nursery',
    officialName: '保育所',
    licensing: 'licensed',
    target: '0歳（原則生後6か月以上）〜小学校就学前',
    certification: '2号・3号認定',
    applyTo: 'お住まいの区の保健福祉センター',
    description: '保護者の就労等の理由で家庭で保育できない児童を保育する児童福祉施設です。',
  },
  {
    type: 'kodomoen',
    officialName: '認定こども園',
    licensing: 'licensed',
    target: '0〜5歳',
    certification: '1号・2号・3号認定',
    applyTo: '2号・3号認定はお住まいの区の保健福祉センター、1号認定は各認定こども園',
    description:
      '幼稚園と保育所の機能をあわせ持ち、教育と保育を一体的に行う施設です。就労状況が変わっても同じ認定こども園を継続して利用しやすい施設です。',
  },
  {
    type: 'community',
    officialName: '地域型保育事業',
    licensing: 'licensed',
    target: '0〜2歳',
    certification: '3号認定',
    applyTo: 'お住まいの区の保健福祉センター',
    description:
      '保育所より少人数で保育する事業です。小規模保育事業（定員6〜19人）、家庭的保育事業（定員5人以下）、事業所内保育事業（従業員の子どもと地域の子どもを保育）があります（居宅訪問型保育事業は令和8年9月時点で大阪市内の認可事業なし）。2歳児クラスの卒園後は連携施設等への転園が必要です。',
  },
  {
    type: 'kigyo',
    officialName: '企業主導型保育事業所',
    licensing: 'unlicensed',
    target: '施設ごとに異なる',
    certification: '区役所の利用調整の対象外',
    applyTo: '施設へ直接（保護者との直接契約）',
    description:
      '国の助成を受けて企業が設置する認可外保育施設です。職員配置基準や設備基準は認可の小規模保育事業等に準じます。従業員枠のほか、市民が利用できる「地域枠」を設ける施設があります。利用条件・対象年齢等は施設ごとに異なるため、見学のうえ確認します。',
  },
];

interface CertificationRow {
  readonly name: string;
  readonly age: string;
  readonly need: string;
  readonly facilities: string;
}

export const CERTIFICATIONS: readonly CertificationRow[] = [
  { name: '1号認定', age: '満3歳以上の小学校就学前', need: 'なし', facilities: '幼稚園・認定こども園' },
  { name: '2号認定', age: '満3歳以上の小学校就学前', need: 'あり', facilities: '保育所・認定こども園' },
  { name: '3号認定', age: '満3歳未満', need: 'あり', facilities: '保育所・認定こども園・地域型保育事業' },
];

export const NEED_REASONS: readonly string[] = [
  '就労（月48時間以上を常態）',
  '妊娠・出産（産前産後8週間、多胎は産前14週間）',
  '疾病・障がい',
  '同居親族等の介護・看護',
  '災害復旧',
  '求職活動（認定開始から90日を経過する日の月末まで）',
  '就学',
];

interface CareHoursRow {
  readonly name: string;
  readonly hours: string;
  readonly example: string;
}

export const CARE_HOURS: readonly CareHoursRow[] = [
  {
    name: '保育標準時間',
    hours: '1日最大11時間',
    example: '両親とも月120時間以上就労、ひとり親で月120時間以上就労 など',
  },
  {
    name: '保育短時間',
    hours: '1日最大8時間',
    example: '両親の両方またはいずれかが月48時間以上120時間未満就労、1人が求職中 など',
  },
];

export const CARE_HOURS_NOTE = '認定された利用時間帯や最大時間を超えて利用する場合は延長保育となり、別に延長保育料が必要です。';

export const SCORING_INTRO =
  '申込数が受入可能人数を上回る場合、「保育利用調整基準」にもとづき「基本点数」と「調整指数（加点・減点）」の合計が高い世帯から順に利用調整を行います。同点の場合は「順位表」で優先順位を決めます。';

interface BaseScoreRow {
  readonly hours: string;
  readonly working: number;
  readonly offered: number;
}

export const BASE_SCORES: readonly BaseScoreRow[] = [
  { hours: '月160時間以上', working: 100, offered: 90 },
  { hours: '月120時間以上', working: 90, offered: 80 },
  { hours: '月96時間以上', working: 80, offered: 70 },
  { hours: '月64時間以上', working: 70, offered: 60 },
  { hours: '月48時間以上', working: 60, offered: 50 },
];

export const BASE_SCORE_RULES: readonly string[] = [
  '父母それぞれの基本点数（各100点満点）を合計します。ひとり親世帯等は本人の基本点数＋100点となり、就労は月64時間以上で100点・月48時間以上で90点（就労内定は月160時間以上で100点・月64時間以上で90点・月48時間以上で80点）など、上の表とは別の区分が適用されます。',
  '育児休業中や育児短時間勤務制度を利用中でも、労働契約上の本来の就労時間で判断されます。',
  '必要書類に不足・未補正がある場合は、各事由の最低点数となります。',
  '転所希望は、やむを得ないと認められる場合を除き、算出した基本点数に0.5を掛けた点数が適用されます（令和8年3月31日までに利用を始めた児童には経過措置あり）。',
];

interface AdjustmentRow {
  readonly kind: '加点' | '減点';
  readonly condition: string;
  readonly points: string;
}

export const ADJUSTMENTS: readonly AdjustmentRow[] = [
  {
    kind: '加点',
    condition: '利用中のきょうだいと同じ施設を希望',
    points: '+7点（きょうだい2人以上が利用中なら+10点）',
  },
  { kind: '加点', condition: '地域型保育事業等の卒園児で、連携施設の優先内定がない', points: '+6点' },
  { kind: '加点', condition: '単身赴任', points: '国内+6点・国外+8点' },
  {
    kind: '加点',
    condition: '認可外保育施設等（企業主導型を除く。所定の経過特例あり）を週3日以上有償で利用',
    points: '+5点（6か月以上は+7点）',
  },
  { kind: '加点', condition: '双子以上の同時申込み', points: '+3点（三つ子以上は1人増えるごとに+1点）' },
  { kind: '減点', condition: '20歳以上65歳未満の同居親族に預けられる', points: '-7点' },
  {
    kind: '減点',
    condition: 'おおむね1km圏内の65歳未満の別居祖父母等に預けられる（保育できない理由がある場合は証明書類を提出）',
    points: '-3点',
  },
  { kind: '減点', condition: '正当な理由なく同じ年度内の内定を辞退した', points: '-5点' },
];

export const TIE_BREAKERS: readonly string[] = [
  '要件間の優先順位（①災害 ②就労 ③就労内定 ④ひとり親・生活保護世帯の求職 ⑤疾病 ⑥障がい ⑦介護・看護 ⑧就学 ⑨出産 ⑩求職中 ⑪市外在住）',
  '祖父母等または20歳以上のおじ・おば・きょうだい（介護・看護の対象外）と同居していないこと',
  '当該施設の希望順位が高いこと',
  '養育している小学生以下の児童の人数が多い世帯',
  '前年度10月までの申込みで一度も内定を受けていない児童（所定の出生・居住要件あり）',
  '経済的状況（合計所得金額の低い世帯を優先）',
];

export const PRIORITY_NOTE =
  'このほか、大阪市内の認可保育施設等で月120時間以上勤務（予定を含む）する保育士等の優先利用と、対象の大規模マンション内の保育施設の優先利用（開設後5年間）があります。';

interface FeeRow {
  readonly target: string;
  readonly summary: string;
  readonly procedure: string;
}

export const FEES: readonly FeeRow[] = [
  {
    target: '認可保育施設（保育所・認定こども園の2号・3号認定・地域型保育事業）',
    summary:
      '国の制度（3〜5歳児と住民税非課税世帯の0〜2歳児）に加え、大阪市独自に令和6年9月から第2子を無償化し、令和8年9月から第1子まで拡充しました。大阪市在住で認可保育施設を利用するすべての子どもの月額保育料が無償です（延長保育料や実費は対象外）。',
    procedure: '申請手続きは不要',
  },
  {
    target: '企業主導型保育事業所',
    summary:
      '国の制度に加え、令和8年9月から住民税課税世帯の0〜2歳児も大阪市独自に無償化の対象です（国の基準額が上限：0歳児月額37,100円、1・2歳児月額37,000円）。',
    procedure: '事前の申請手続きが必要',
  },
  {
    target: 'その他の認可外保育施設',
    summary:
      '国の制度（保育の必要性の認定が必要。3〜5歳児は月額37,000円、住民税非課税世帯の0〜2歳児は月額42,000円が上限）や、大阪市独自の制度（3〜5歳児）があります。',
    procedure: '事前の手続きが必要',
  },
];

export interface GuideFaqItem {
  readonly id: string;
  readonly question: string;
  readonly answer: string;
  readonly refs: readonly OfficialLinkKey[];
}

export const GUIDE_FAQS: readonly GuideFaqItem[] = [
  {
    id: 'faq-class-age',
    question: 'クラス年齢（0〜5歳児）はいつの時点の年齢ですか？',
    answer: '当該年度の4月1日時点の満年齢です。年度の途中で誕生日を迎えても、クラス年齢は変わりません。',
    refs: ['vacancyInfo', 'freeOverview'],
  },
  {
    id: 'faq-other-ward',
    question: '住んでいる区とは別の区の保育施設にも申し込めますか？',
    answer:
      '大阪市内であれば、どの区の保育施設にも申し込めます。利用調整でも、大阪市内在住であれば居住区による区別はありません。申込み窓口はお住まいの区の保健福祉センターです（空き情報の詳細は施設がある区の保健福祉センターへ問い合わせます）。',
    refs: ['guidePdfR9', 'vacancyInfo'],
  },
  {
    id: 'faq-moving-in',
    question: 'いまは大阪市外に住んでいますが、転入予定で申し込めますか？',
    answer:
      '申込み時点で大阪市外に住んでいる場合は、原則として現在住んでいる市町村を通じて申し込みます。利用開始希望日までに大阪市内へ転入することが分かる書類（賃貸借契約書や不動産売買契約書の写しなど）を提出すれば、市内居住者とみなして利用調整が行われます（書類がない場合は市外在住として調整）。',
    refs: ['guidePdfR9', 'guideR9'],
  },
  {
    id: 'faq-return-to-work',
    question: '育児休業中に申し込んだ場合、いつまでに復職が必要ですか？育休延長の注意点は？',
    answer:
      '利用が決まった場合、原則として利用開始月中に復職し、翌月末までに「復職（予定）証明書」を提出します（未提出や期限超過の場合は決定取消し・退所となることがあります）。利用保留となってハローワークで育児休業給付金の延長手続きを行う場合は申込書類（全ページ）の写しが必要なため、提出前にコピーや写真データで控えておきます。',
    refs: ['guideR9', 'guidePdfR9'],
  },
  {
    id: 'faq-vacancy',
    question: '空きがある施設に申し込めば必ず利用できますか？',
    answer:
      '必ず利用できるとは限りません。公表される空き人数は各区の掲載時点の予定人数で、申込数が受入可能人数を上回る場合は保育利用調整基準にもとづき優先度の高い世帯から順に決まります。',
    refs: ['vacancyInfo', 'guidePdfR9'],
  },
  {
    id: 'faq-kigyo',
    question: '企業主導型保育事業所も区役所に申し込むのですか？',
    answer:
      'いいえ。企業主導型保育事業所は認可外保育施設で、区役所の利用調整の対象外です。見学のうえ施設へ直接申し込みます（直接契約）。ただし、保護者の状況や0〜2歳児の保育料無償化を利用する場合には、区役所等での認定・申請手続きが必要です。',
    refs: ['kigyoAbout', 'unlicensedAbout', 'guidePdfR9'],
  },
];

export const SOURCES_REMINDER =
  '制度や日程は年度ごとに変わります。申込み前に、上の公式資料とお住まいの区の保健福祉センター（保育担当）で最新の内容をご確認ください。';
