import type { Dataset } from '../../src/schema.ts';
import { AI_GUIDE_PATH, GUIDE_PATH, wardPath } from './shared.ts';
import { SITE_NAME, SITE_ORIGIN, areaLabel, hasVacancy } from './site.ts';

const MCP_TOOLS: readonly { name: string; summary: string }[] = [
  { name: 'list_wards', summary: '24区の id・区名・空き情報の時点・施設数・空きのある施設数・区ページの URL' },
  {
    name: 'search_facilities',
    summary:
      '区・クラス年齢・空き・施設種別・開所時間・サービスで保育施設を絞り込む。origin（駅名・住所・緯度経度）を渡すと、直線距離ではなく実際の道路網での徒歩時間と道のり（Google Maps Routes API または OpenStreetMap の徒歩ルート）で並べ、maxWalkingMinutes で徒歩時間の上限を指定できる',
  },
  {
    name: 'get_facility',
    summary:
      '施設 id から住所・年齢別の空き人数とその推移・定員・開所時間・サービス・データの時点。origin を渡すと徒歩時間と Google マップの徒歩ルート URL',
  },
  {
    name: 'calculate_osaka_score',
    summary: '大阪市の保育利用調整基準（就労・就労内定の基本点数と主な調整指数）による点数の試算',
  },
  {
    name: 'get_application_guide',
    summary: '申込みの流れ・年間スケジュール・施設種別・点数・保育料・よくある質問の要点と公式資料の URL',
  },
];

/** AI エージェント向けの案内（https://llmstxt.org/）。サイトの内容と Remote MCP サーバーの使い方を示す */
export function renderLlmsTxt(data: Dataset): string {
  const lines = [
    `# ${SITE_NAME}`,
    '',
    `> 大阪市${areaLabel(data)}の保育施設（保育所・認定こども園・地域型保育事業・企業主導型保育事業所）${data.facilities.length.toLocaleString('ja-JP')}件について、各区が公表するクラス年齢別の空き人数を一覧と地図で確認できるサイトです。空き人数は公表時点の予定人数で、申込みは区の保健福祉センターや施設で確認します。`,
    '',
    '## Remote MCP サーバー',
    '',
    `- エンドポイント: ${SITE_ORIGIN}/mcp （Streamable HTTP、認証不要、読み取り専用）`,
    '- 徒歩時間は直線距離ではなく、道路網に沿った徒歩ルートから求めます。経路を取得できなかった施設は直線距離からの見積もり（80m/分）で返し、その旨を note に記します。',
    '',
    ...MCP_TOOLS.map((tool) => `- \`${tool.name}\`: ${tool.summary}`),
    '',
    '## 主なページ',
    '',
    `- [空き状況マップ](${SITE_ORIGIN}/): 区・年齢・空きで絞り込み、地図と一覧で比べる`,
    `- [申込みガイド](${SITE_ORIGIN}${GUIDE_PATH}): 申込みの流れ・スケジュール・利用調整の点数・保育料を公式資料にもとづいてまとめたページ`,
    `- [AI エージェント連携ガイド](${SITE_ORIGIN}${AI_GUIDE_PATH}): Meta Muse や各種 AI エージェントからの接続手順とプロンプト例`,
    '',
    '## 区ごとのページ',
    '',
    ...data.wards.map((ward) => {
      const facilities = data.facilities.filter((f) => f.ward === ward.id);
      return `- [${ward.name}](${SITE_ORIGIN}${wardPath(ward)}): ${facilities.length}施設、空きあり${facilities.filter(hasVacancy).length}施設（${ward.vacancyFor}、${ward.vacancyAsOf}）`;
    }),
    '',
  ];
  return lines.join('\n');
}
