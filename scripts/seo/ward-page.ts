import type { Dataset, Facility, FacilityType, Ward } from '../../src/schema.ts';
import { FACILITY_TYPES, FACILITY_TYPE_LABELS, LICENSING_LABELS } from '../../src/lib/facility-labels.ts';
import { AGES, vacancyCount } from '../../src/lib/vacancy.ts';
import { vacancyExpiryMessage } from '../../src/lib/vacancy-expiry.ts';
import { SITE_NAME, SITE_ORIGIN, escapeHtml, formatCount, hasVacancy, jsonLdScript } from './site.ts';

export const wardPath = (ward: Pick<Ward, 'id'>) => `/${ward.id}/`;

/** 地図アプリを、その区に絞った状態（ADR 0004 の URL 形式）で開く */
const appUrl = (ward: Ward, facility?: Facility) =>
  `/?ward=${encodeURIComponent(ward.id)}${facility ? `&facility=${encodeURIComponent(facility.id)}` : ''}`;

/** "2026-12-01" → "2026年12月入所" */
export function admissionLabel(ward: Pick<Ward, 'admissionDate'>): string {
  const [year, month] = ward.admissionDate.split('-').map(Number);
  return `${year}年${month}月入所`;
}

const jaCollator = new Intl.Collator('ja');

/** アプリの「空きが多い順」と同じ並び（空き人数の多い順、同数はふりがな順） */
export function sortByVacancy(facilities: readonly Facility[]): Facility[] {
  return facilities
    .map((f) => ({ f, count: vacancyCount(f, []) }))
    .sort((a, b) => b.count - a.count || jaCollator.compare(a.f.kana || a.f.name, b.f.kana || b.f.name))
    .map(({ f }) => f);
}

/** クラス年齢ごとの、空きが1人以上ある施設数 */
export function openCountsByAge(facilities: readonly Facility[]): number[] {
  return AGES.map((age) => facilities.filter((f) => (f.vacancies[age] ?? 0) > 0).length);
}

export function wardPageMeta(data: Dataset, ward: Ward) {
  const facilities = data.facilities.filter((f) => f.ward === ward.id);
  const byAge = openCountsByAge(facilities)
    .map((n, age) => `${age}歳${n}`)
    .join('・');
  const title = `大阪市${ward.name}の保育園 空き状況（${admissionLabel(ward)}）｜${formatCount(facilities.length)}施設`;
  const description =
    `大阪市${ward.name}の保育園・認定こども園・地域型保育・企業主導型保育${formatCount(facilities.length)}施設の0〜5歳クラス別空き人数。` +
    `空きのある施設数は${byAge}（${ward.vacancyAsOf}・${ward.vacancyFor}）。`;
  return { facilities, title, description, url: SITE_ORIGIN + wardPath(ward) };
}

export function renderWardPageHead(data: Dataset, ward: Ward): string {
  const { facilities, title, description, url } = wardPageMeta(data, ward);
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: '大阪市', item: `${SITE_ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: ward.name, item: url },
    ],
  };
  const itemList = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `大阪市${ward.name}の保育施設`,
    numberOfItems: facilities.length,
    itemListElement: sortByVacancy(facilities).map((f, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      item: {
        '@type': 'ChildCare',
        name: f.name,
        telephone: f.phone,
        address: {
          '@type': 'PostalAddress',
          ...(f.postalCode ? { postalCode: f.postalCode } : {}),
          addressRegion: '大阪府',
          streetAddress: f.address,
          addressCountry: 'JP',
        },
        geo: { '@type': 'GeoCoordinates', latitude: f.lat, longitude: f.lng },
        ...(f.website ? { sameAs: f.website } : {}),
      },
    })),
  };
  return [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<link rel="canonical" href="${escapeHtml(url)}" />`,
    '<meta property="og:type" content="website" />',
    `<meta property="og:site_name" content="${escapeHtml(SITE_NAME)}" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:url" content="${escapeHtml(url)}" />`,
    '<meta property="og:locale" content="ja_JP" />',
    '<meta name="twitter:card" content="summary" />',
    jsonLdScript(breadcrumb),
    jsonLdScript(itemList),
  ].join('\n    ');
}

/** 冒頭の種別内訳に使う短い名前（アプリの絞り込みラベルから年齢の補足を除いたもの） */
const TYPE_SHORT_LABELS: Record<FacilityType, string> = {
  nursery: '保育所',
  kodomoen: '認定こども園',
  community: '地域型保育',
  kigyo: '企業主導型',
};

/** 年齢別サマリーのバーの長さ。最も多い年齢を100として10%刻みのクラス名にする（CSP のためインライン style は使わない） */
export function barClass(count: number, max: number): string {
  if (count <= 0 || max <= 0) return 'bar-0';
  return `bar-${Math.max(10, Math.round((count / max) * 10) * 10)}`;
}

const hiddenText = (text: string) => `<span class="visually-hidden">${text}</span>`;

/** アプリの施設カードと同じ「年齢ラベル＋大きな数字」のタイル。表の意味は保ち、年齢見出しは読み上げ用に残す */
function vacancyCells(f: Facility): string {
  const shared = f.sharedVacancy;
  const cells: string[] = [];
  for (const age of AGES) {
    const group = shared?.ages.includes(age) ? shared.ages : [age];
    if (group[0] !== age) continue;
    const v = f.vacancies[age];
    const span = group.length > 1 ? ` colspan="${group.length}"` : '';
    const ageLabel = `<span class="vcell-age" aria-hidden="true">${group.join('・')}歳</span>`;
    if (v === null) {
      cells.push(
        `<td class="vcell na"${span}>${ageLabel}<span class="vcell-num" aria-hidden="true">—</span>${hiddenText('受入れ対象外')}</td>`,
      );
    } else if (v === 0) {
      cells.push(
        `<td class="vcell full"${span}>${ageLabel}<span class="vcell-num" aria-hidden="true">×</span>${hiddenText('空きなし')}</td>`,
      );
    } else if (group.length > 1) {
      cells.push(
        `<td class="vcell open"${span}>${ageLabel}<span class="vcell-num">${v}</span><span class="vcell-tag" aria-hidden="true">共有</span>${hiddenText(`人（${group.join('・')}歳で共有）`)}</td>`,
      );
    } else {
      cells.push(`<td class="vcell open"${span}>${ageLabel}<span class="vcell-num">${v}</span>${hiddenText('人')}</td>`);
    }
  }
  return cells.join('');
}

function renderFacility(ward: Ward, f: Facility): string {
  const headingId = `facility-${escapeHtml(f.id)}`;
  const typeLabel = FACILITY_TYPE_LABELS[f.facilityType].label;
  const badges = [
    `<li class="badge badge-${f.facilityType}">${escapeHtml(typeLabel)}</li>`,
    f.licensing === 'unlicensed' && `<li class="badge badge-unlicensed">${LICENSING_LABELS[f.licensing]}</li>`,
    f.ownership && `<li class="badge badge-plain">${escapeHtml(f.ownership)}</li>`,
    f.detailType && f.detailType !== typeLabel && `<li class="badge badge-plain">${escapeHtml(f.detailType)}</li>`,
  ].filter(Boolean);
  const total = vacancyCount(f, []);
  const facts: [string, string][] = [];
  if (f.capacity) facts.push(['定員', `${f.capacity.total}人`]);
  if (f.hours) {
    facts.push([
      '開園',
      [`平日 ${f.hours.weekday}`, f.hours.saturday && `土 ${f.hours.saturday}`, f.hours.holiday && `日祝 ${f.hours.holiday}`]
        .filter(Boolean)
        .join(' ／ '),
    ]);
  }
  facts.push(['住所', `${f.postalCode ? `〒${f.postalCode} ` : ''}${f.address}`]);
  if (f.operator) facts.push(['運営', f.operator]);
  const links = [
    `<a class="map-link" href="${escapeHtml(appUrl(ward, f))}"><span aria-hidden="true">📍</span>地図で見る</a>`,
    f.website && `<a href="${escapeHtml(f.website)}" rel="noreferrer">公式サイト<span aria-hidden="true"> ↗</span></a>`,
    f.infoPdfUrl &&
      f.infoPdfLabel &&
      `<a href="${escapeHtml(f.infoPdfUrl)}" rel="noreferrer">${escapeHtml(f.infoPdfLabel)}<span aria-hidden="true"> ↗</span></a>`,
  ].filter(Boolean);
  return `<li>
          <article class="facility facility-${f.facilityType}${total > 0 ? '' : ' facility-empty'}" aria-labelledby="${headingId}">
            <div class="facility-head">
              <ul class="badges" aria-label="分類">${badges.join('')}</ul>
              <p class="status status-${total > 0 ? 'open' : 'full'}">${total > 0 ? `空き 計${total}人` : '空きなし'}</p>
            </div>
            <h3 id="${headingId}">${escapeHtml(f.name)}</h3>
            ${
              f.licensing === 'unlicensed'
                ? `<p class="caution">区役所ではなく施設と直接契約${f.facilityType === 'kigyo' ? '（空きは地域枠）' : ''}</p>`
                : ''
            }
            <table class="vacancy">
              <caption class="visually-hidden">年齢別の空き人数</caption>
              <thead class="visually-hidden"><tr>${AGES.map((a) => `<th scope="col">${a}歳</th>`).join('')}</tr></thead>
              <tbody><tr>${vacancyCells(f)}</tr></tbody>
            </table>
            <dl>
              ${facts.map(([k, v]) => `<dt>${k}</dt><dd>${escapeHtml(v)}</dd>`).join('\n              ')}
              <dt>電話</dt><dd><a href="tel:${escapeHtml(f.phone)}">${escapeHtml(f.phone)}</a></dd>
            </dl>
            ${f.services.length ? `<ul class="services" aria-label="特別保育など">${f.services.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>` : ''}
            ${f.note ? `<p class="note">${escapeHtml(f.note)}</p>` : ''}
            <p class="links">${links.join('\n              ')}</p>
          </article>
        </li>`;
}

const LEGEND = `<ul class="legend" aria-label="空き人数の見方">
            <li><span class="legend-chip open" aria-hidden="true">3</span>空き人数</li>
            <li><span class="legend-chip full" aria-hidden="true">×</span>空きなし</li>
            <li><span class="legend-chip na" aria-hidden="true">—</span>受入れ対象外</li>
            <li><span class="legend-chip open legend-chip-shared" aria-hidden="true">共有</span>複数の年齢で共有</li>
          </ul>`;

function renderGroup(ward: Ward, id: string, title: string, facilities: readonly Facility[]): string {
  if (facilities.length === 0) return '';
  return `<section class="facility-group" aria-labelledby="${id}">
          <h2 id="${id}" class="group-heading">${title}<span class="count">${formatCount(facilities.length)}施設</span></h2>
          <ul class="facilities">
        ${facilities.map((f) => renderFacility(ward, f)).join('\n        ')}
          </ul>
        </section>`;
}

export function renderWardPageBody(data: Dataset, ward: Ward): string {
  const { facilities } = wardPageMeta(data, ward);
  const byAge = openCountsByAge(facilities);
  const maxByAge = Math.max(...byAge);
  const sorted = sortByVacancy(facilities);
  const open = sorted.filter(hasVacancy);
  const full = sorted.filter((f) => !hasVacancy(f));
  const name = escapeHtml(ward.name);
  const expiry = vacancyExpiryMessage([ward], 1);
  const sources = [...ward.sources, ...data.commonSources];
  const typeCounts = FACILITY_TYPES.map((t) => [t, facilities.filter((f) => f.facilityType === t).length] as const).filter(
    ([, n]) => n > 0,
  );
  const kigyoAsOf =
    ward.kigyoVacancyAsOf && ward.kigyoVacancyAsOf !== ward.vacancyAsOf
      ? `<li class="chip">企業主導型 ${escapeHtml(ward.kigyoVacancyAsOf)}</li>`
      : '';
  return `<div class="ward-page">
      <header class="ward-topbar">
        <p class="ward-site"><a href="/">大阪市の保育園 <span>空き状況マップ</span></a></p>
        <nav aria-label="パンくずリスト">
          <ol class="breadcrumb">
            <li><a href="/">大阪市</a></li>
            <li><a href="${wardPath(ward)}" aria-current="page">${name}</a></li>
          </ol>
        </nav>
      </header>
      <main class="ward-main">
        <section class="ward-hero" aria-labelledby="ward-heading">
          <h1 id="ward-heading">大阪市${name}の保育園 空き状況</h1>
          <ul class="chips" aria-label="概要">
            <li class="chip chip-strong">${escapeHtml(ward.vacancyFor)}<span>${escapeHtml(ward.vacancyAsOf)}</span></li>
            ${kigyoAsOf}
            <li class="chip">${formatCount(facilities.length)}施設</li>
            <li class="chip chip-open">空きあり ${formatCount(open.length)}施設</li>
          </ul>
          <ul class="type-counts" aria-label="施設種別の内訳">
            ${typeCounts
              .map(
                ([t, n]) =>
                  `<li><span class="type-dot type-dot-${t}" aria-hidden="true"></span>${TYPE_SHORT_LABELS[t]} ${n}</li>`,
              )
              .join('\n            ')}
          </ul>
          ${expiry ? `<p class="expiry" role="note" data-admission-date="${ward.admissionDate}" hidden>${escapeHtml(expiry)}</p>` : ''}
          <div class="hero-cta">
            <a class="cta" href="${escapeHtml(appUrl(ward))}"><span aria-hidden="true">📍</span>地図で${name}の施設を探す</a>
            <span class="cta-sub">自宅から近い順・年齢で絞り込み</span>
          </div>
          <p class="hero-note">空き人数は月1回の公表値です。申込み前に${name}役所または各施設へご確認ください。</p>
        </section>

        <section aria-labelledby="summary-heading">
          <h2 id="summary-heading">年齢別 空きのある施設数</h2>
          <table class="summary">
            <thead><tr>${AGES.map((a) => `<th scope="col">${a}歳</th>`).join('')}</tr></thead>
            <tbody><tr>${byAge
              .map(
                (n) =>
                  `<td class="${n > 0 ? 'has-open' : 'none-open'}"><span class="summary-num">${n}</span>${hiddenText('施設')}<span class="summary-track" aria-hidden="true"><span class="summary-fill ${barClass(n, maxByAge)}"></span></span></td>`,
              )
              .join('')}</tr></tbody>
          </table>
        </section>

        <div class="list-head">
          ${LEGEND}
        </div>
        ${renderGroup(ward, 'open-heading', '空きのある施設', open)}
        ${renderGroup(ward, 'full-heading', '現在空きのない施設', full)}

        <nav aria-labelledby="wards-heading">
          <h2 id="wards-heading">ほかの区の保育園 空き状況</h2>
          <ul class="wards">
            ${data.wards
              .filter((w) => w.id !== ward.id)
              .map((w) => `<li><a href="${wardPath(w)}">${escapeHtml(w.name)}</a></li>`)
              .join('\n            ')}
          </ul>
        </nav>

        <footer class="sources">
          <p>空き人数は${escapeHtml(ward.vacancyAsOf)}（${escapeHtml(ward.vacancyFor)}）の情報です。日々変動するため、利用申込みの前に必ず${name}役所（保健福祉センター）または各施設へご確認ください。</p>
          <p>企業主導型保育事業所は認可外保育施設です。利用は施設と保護者の直接契約で、区役所の利用調整の対象外です。利用料・対象年齢・利用条件は施設ごとに異なるため、見学のうえ施設へ直接お問い合わせください（空き人数は地域枠の数）。</p>
          <ul>
            ${sources.map((s) => `<li><a href="${escapeHtml(s.url)}" rel="noreferrer">${escapeHtml(s.label)}</a></li>`).join('\n            ')}
          </ul>
        </footer>
      </main>
    </div>`;
}
