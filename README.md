# 大阪市 保育施設 空き状況マップ

大阪市全24区の保育施設（保育所・認定こども園・地域型保育事業・企業主導型保育事業所）のクラス年齢別空き人数を、一覧と地図で確認できる Web アプリです。

https://osaka.hoiku-map.com/

## 開発

Node.js（`.node-version`）と pnpm（`package.json` の `packageManager`）を使用します。各コマンドは `package.json`、環境変数は `.env.example` を参照してください。

```bash
pnpm install
pnpm dev
pnpm check
pnpm test:e2e
```

## AI エージェント向け MCP サーバー

`https://osaka.hoiku-map.com/mcp` で、認証不要・読み取り専用の Remote MCP サーバー（Streamable HTTP、ステートレス）を公開しています。サイトの概要とツールの一覧は [`/llms.txt`](https://osaka.hoiku-map.com/llms.txt) にもあります。Meta Muse・Claude・ChatGPT などからの接続手順と質問例は [AI エージェント連携ガイド](https://osaka.hoiku-map.com/ai/) にまとめています。

| ツール | 内容 |
| --- | --- |
| `list_wards` | 24区の id・空き情報の時点・施設数・空きのある施設数 |
| `search_facilities` | 区・年齢・空き・開所時間・サービスで絞り込み。`origin`（駅・住所・座標）を渡すと実際の徒歩時間で並べ替え、`maxWalkingMinutes` で上限を指定 |
| `get_facility` | 施設の詳細・空き人数の推移。`origin` を渡すと徒歩時間と Google マップの徒歩ルート URL |
| `calculate_osaka_score` | 保育利用調整基準による点数の試算 |
| `get_application_guide` | 申込みガイドの要点と公式資料 |

徒歩時間は道路網に沿った徒歩ルートから求め、Cache API に7日間キャッシュします。

- Worker の secret `GOOGLE_MAPS_API_KEY` を設定すると Google Maps Routes API（`computeRouteMatrix`、`WALK`）を使います（`wrangler secret put GOOGLE_MAPS_API_KEY`）。
- 未設定なら OpenStreetMap の OSRM 徒歩ルート（`https://routing.openstreetmap.de/routed-foot`）を使います。OSRM 互換の別サーバーは `WALKING_ROUTER_URL` で指定できます。
- 経路を取得できなかった施設は、直線距離からの見積もり（80m/分）に切り替えて `walkingSource: "straight-line-estimate"` と `note` で知らせます。

## 出典・ライセンス

- 保育施設・空き情報: 大阪市および各区役所の公開情報（参照先は `scripts/wards.ts`）
- 住所検索: [国土地理院 住所検索API](https://msearch.gsi.go.jp/address-search/AddressSearch)
- 徒歩ルート（MCP サーバー）: [FOSSGIS の OSRM](https://routing.openstreetmap.de/) / [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)、または Google Maps Routes API
- 地図タイル: [Protomaps Basemap](https://docs.protomaps.com/basemaps/downloads) / [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)（[ODbL](https://opendatacommons.org/licenses/odbl/)）
- 地図フォント・アイコン: Noto Sans glyphs（[SIL Open Font License 1.1](public/map/assets/fonts/OFL.txt)）、[basemaps-assets](https://github.com/protomaps/basemaps-assets)（[MIT License](https://github.com/tangrams/icons/blob/master/LICENSE.md)）
