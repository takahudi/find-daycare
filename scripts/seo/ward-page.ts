import type { Dataset, Facility, Ward } from '../../src/schema.ts';
import { FACILITY_TYPE_LABELS, LICENSING_LABELS } from '../../src/lib/facility-labels.ts';
import { AGES, vacancyCount } from '../../src/lib/vacancy.ts';
import { vacancyExpiryMessage } from '../../src/lib/vacancy-expiry.ts';
import { SITE_NAME, SITE_ORIGIN, escapeHtml, formatCount, jsonLdScript } from './site.ts';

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

function vacancyCells(f: Facility): string {
  const shared = f.sharedVacancy;
  const cells: string[] = [];
  for (const age of AGES) {
    const group = shared?.ages.includes(age) ? shared.ages : [age];
    if (group[0] !== age) continue;
    const v = f.vacancies[age];
    const span = group.length > 1 ? ` colspan="${group.length}"` : '';
    if (v === null) {
      cells.push(`<td class="na"${span}><span aria-hidden="true">—</span><span class="visually-hidden">受入れ対象外</span></td>`);
    } else if (v === 0) {
      cells.push(`<td class="full"${span}><span aria-hidden="true">×</span><span class="visually-hidden">空きなし</span></td>`);
    } else {
      const note = group.length > 1 ? `<span class="shared">（${group.join('・')}歳で共有）</span>` : '';
      cells.push(`<td class="open"${span}>${v}人${note}</td>`);
    }
  }
  return cells.join('');
}

function renderFacility(ward: Ward, f: Facility): string {
  const headingId = `facility-${escapeHtml(f.id)}`;
  const typeLabel = FACILITY_TYPE_LABELS[f.facilityType].label;
  const badges = [
    typeLabel,
    LICENSING_LABELS[f.licensing],
    f.ownership,
    f.detailType && f.detailType !== typeLabel ? f.detailType : null,
  ].filter((b): b is string => !!b);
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
    `<a href="${escapeHtml(appUrl(ward, f))}">地図で見る</a>`,
    f.website && `<a href="${escapeHtml(f.website)}" rel="noreferrer">公式サイト</a>`,
    f.infoPdfUrl && f.infoPdfLabel && `<a href="${escapeHtml(f.infoPdfUrl)}" rel="noreferrer">${escapeHtml(f.infoPdfLabel)}</a>`,
  ].filter(Boolean);
  return `<li>
          <article class="facility" aria-labelledby="${headingId}">
            <h3 id="${headingId}">${escapeHtml(f.name)}</h3>
            <p class="badges">${badges.map(escapeHtml).join('・')}</p>
            ${
              f.licensing === 'unlicensed'
                ? `<p class="caution">認可外保育施設です。申込みは区役所ではなく施設との直接契約です${f.facilityType === 'kigyo' ? '（空き人数は地域枠）' : ''}。</p>`
                : ''
            }
            <table class="vacancy">
              <caption>年齢別の空き人数（${total > 0 ? `空きあり 計${total}人` : '現在空きなし'}）</caption>
              <thead><tr>${AGES.map((a) => `<th scope="col">${a}歳</th>`).join('')}</tr></thead>
              <tbody><tr>${vacancyCells(f)}</tr></tbody>
            </table>
            <dl>
              ${facts.map(([k, v]) => `<dt>${k}</dt><dd>${escapeHtml(v)}</dd>`).join('\n              ')}
              <dt>電話</dt><dd><a href="tel:${escapeHtml(f.phone)}">${escapeHtml(f.phone)}</a></dd>
            </dl>
            ${f.services.length ? `<p class="services">${f.services.map(escapeHtml).join('・')}</p>` : ''}
            ${f.note ? `<p class="note">${escapeHtml(f.note)}</p>` : ''}
            <p class="links">${links.join('\n              ')}</p>
          </article>
        </li>`;
}

export function renderWardPageBody(data: Dataset, ward: Ward): string {
  const { facilities } = wardPageMeta(data, ward);
  const byAge = openCountsByAge(facilities);
  const name = escapeHtml(ward.name);
  const expiry = vacancyExpiryMessage([ward], 1);
  const sources = [...ward.sources, ...data.commonSources];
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
        <h1>大阪市${name}の保育園 空き状況</h1>
        <p class="asof">
          空き情報：<strong>${escapeHtml(ward.vacancyAsOf)}（${escapeHtml(ward.vacancyFor)}）</strong>${
            ward.kigyoVacancyAsOf ? ` ／ 企業主導型（地域枠）：${escapeHtml(ward.kigyoVacancyAsOf)}` : ''
          }
        </p>
        ${expiry ? `<p class="expiry" role="note" data-admission-date="${ward.admissionDate}" hidden>${escapeHtml(expiry)}</p>` : ''}
        <p>
          ${name}の保育施設（保育所・認定こども園・地域型保育事業・企業主導型保育事業所）${formatCount(facilities.length)}施設の、0〜5歳クラス別の空き人数です。空き人数は月1回の公表値で日々変動します。利用申込みの前に必ず${name}役所（保健福祉センター）または各施設へご確認ください。
        </p>
        <p><a class="cta" href="${escapeHtml(appUrl(ward))}">地図で${name}の施設を探す（自宅から近い順にも並べ替えできます）</a></p>

        <section aria-labelledby="summary-heading">
          <h2 id="summary-heading">クラス年齢別の空きのある施設数</h2>
          <table class="summary">
            <thead><tr><th scope="col">年齢</th>${AGES.map((a) => `<th scope="col">${a}歳</th>`).join('')}</tr></thead>
            <tbody><tr><th scope="row">施設数</th>${byAge.map((n) => `<td>${n}</td>`).join('')}</tr></tbody>
          </table>
        </section>

        <section aria-labelledby="facilities-heading">
          <h2 id="facilities-heading">${name}の施設一覧（空きが多い順・${formatCount(facilities.length)}施設）</h2>
          <ul class="facilities">
        ${sortByVacancy(facilities)
          .map((f) => renderFacility(ward, f))
          .join('\n        ')}
          </ul>
        </section>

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
