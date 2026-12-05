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

## 出典・ライセンス

- 保育施設・空き情報: 大阪市および各区役所の公開情報（参照先は `scripts/wards.ts`）
- 住所検索: [国土地理院 住所検索API](https://msearch.gsi.go.jp/address-search/AddressSearch)
- 地図タイル: [Protomaps Basemap](https://docs.protomaps.com/basemaps/downloads) / [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)（[ODbL](https://opendatacommons.org/licenses/odbl/)）
- 地図フォント・アイコン: Noto Sans glyphs（[SIL Open Font License 1.1](public/map/assets/fonts/OFL.txt)）、[basemaps-assets](https://github.com/protomaps/basemaps-assets)（[MIT License](https://github.com/tangrams/icons/blob/master/LICENSE.md)）
