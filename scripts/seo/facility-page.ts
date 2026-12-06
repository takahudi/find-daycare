import type { Dataset, Facility, VacancyHistoryEntry, Ward } from '../../src/schema.ts';
import { FACILITY_TYPE_LABELS, facilityTypeBadges, LICENSING_LABELS } from '../../src/lib/facility-labels.ts';
import { distanceMeters, formatDistance, walkMinutes } from '../../src/lib/geo.ts';
import { AGES, vacancyCount } from '../../src/lib/vacancy.ts';
import { vacancyExpiryMessage } from '../../src/lib/vacancy-expiry.ts';
import { formatMonthFull, formatVacancyChangeBadge, vacancyChange } from '../../src/lib/vacancy-history.ts';
import {
  LEGEND,
  admissionLabel,
  appUrl,
  facilityPath,
  formatHours,
  hiddenText,
  renderBadges,
  renderSourcesFooter,
  vacancyCells,
  wardPath,
} from './shared.ts';
import type { OgImageMeta } from './og-image.ts';
import { SITE_NAME, SITE_ORIGIN, escapeHtml, hasVacancy, jsonLdScript, renderSocialMeta } from './site.ts';

const NEARBY_LIMIT = 6;
const jaCollator = new Intl.Collator('ja');

export interface NearbyFacility {
  facility: Facility;
  distance: number;
}

/** 対象施設の近くにある、空き人数が1人以上の別施設を距離順で返す（区をまたいで探す） */
export function nearbyOpenFacilities(target: Facility, facilities: readonly Facility[], limit = NEARBY_LIMIT): NearbyFacility[] {
  return facilities
    .filter((other) => other.id !== target.id && hasVacancy(other))
    .map((facility) => ({ facility, distance: distanceMeters(target, facility) }))
    .sort(
      (a, b) =>
        a.distance - b.distance || jaCollator.compare(a.facility.kana || a.facility.name, b.facility.kana || b.facility.name),
    )
    .slice(0, limit);
}

/** 空きがあるクラス年齢の短い要約（例: "0歳 2人・1・2歳共有 1人"） */
export function openAgeSummary(f: Facility): string {
  const shared = f.sharedVacancy;
  const parts: string[] = [];
  for (const age of AGES) {
    const group = shared?.ages.includes(age) ? shared.ages : [age];
    if (group[0] !== age) continue;
    const v = f.vacancies[age];
    if (v && v > 0) {
      parts.push(group.length > 1 ? `${group.join('・')}歳共有 ${v}人` : `${age}歳 ${v}人`);
    }
  }
  return parts.join('・');
}

export function facilityPageMeta(facility: Facility, ward: Ward) {
  const total = vacancyCount(facility, []);
  const typeLabel = FACILITY_TYPE_LABELS[facility.facilityType].label;
  const isKigyo = facility.facilityType === 'kigyo';
  const asOf = isKigyo ? (ward.kigyoVacancyAsOf ?? ward.vacancyAsOf) : `${ward.vacancyAsOf}・${ward.vacancyFor}`;
  const status = total > 0 ? `空きあり 計${total}人` : '現在空きなし';
  const title = isKigyo
    ? `${facility.name}（大阪市${ward.name}）の空き状況｜${SITE_NAME}`
    : `${facility.name}（大阪市${ward.name}）の空き状況（${admissionLabel(ward)}）｜${SITE_NAME}`;
  const description =
    `大阪市${ward.name}の${typeLabel}「${facility.name}」の0〜5歳クラス別空き人数（${status}、${asOf}）。` +
    '定員・開園時間・住所・電話や近くの空きがある施設も掲載。';
  return { total, title, description, url: SITE_ORIGIN + facilityPath(facility) };
}

export function renderFacilityPageHead(facility: Facility, ward: Ward, ogImage: OgImageMeta): string {
  const { title, description, url } = facilityPageMeta(facility, ward);
  const wardUrl = SITE_ORIGIN + wardPath(ward);
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: '大阪市', item: `${SITE_ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: ward.name, item: wardUrl },
      { '@type': 'ListItem', position: 3, name: facility.name, item: url },
    ],
  };
  const childCare = {
    '@context': 'https://schema.org',
    '@type': 'ChildCare',
    name: facility.name,
    url,
    telephone: facility.phone,
    address: {
      '@type': 'PostalAddress',
      ...(facility.postalCode ? { postalCode: facility.postalCode } : {}),
      addressRegion: '大阪府',
      addressLocality: '大阪市',
      streetAddress: facility.address,
      addressCountry: 'JP',
    },
    geo: { '@type': 'GeoCoordinates', latitude: facility.lat, longitude: facility.lng },
    ...(facility.website ? { sameAs: facility.website } : {}),
  };
  return [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<link rel="canonical" href="${escapeHtml(url)}" />`,
    ...renderSocialMeta({ title, description, url, ogImage }),
    jsonLdScript(breadcrumb),
    jsonLdScript(childCare),
  ].join('\n    ');
}

function renderCapacityByAge(byAge: readonly number[]): string {
  if (byAge.length === 0) return '';
  return `<div class="detail-subsection">
            <h3>クラス年齢別の定員内訳</h3>
            <table class="capacity-table">
              <thead><tr>${byAge.map((_, age) => `<th scope="col">${age}歳</th>`).join('')}</tr></thead>
              <tbody><tr>${byAge.map((n) => `<td>${n}<span class="capacity-unit">人</span></td>`).join('')}</tr></tbody>
            </table>
          </div>`;
}

function historyCells({ vacancies, sharedVacancy: shared }: Pick<VacancyHistoryEntry, 'vacancies' | 'sharedVacancy'>): string {
  const cells: string[] = [];
  for (const age of AGES) {
    const group = shared?.ages.includes(age) ? shared.ages : [age];
    if (group[0] !== age) continue;
    const v = vacancies[age];
    if (v === null) {
      cells.push(`<td class="history-na"><span aria-hidden="true">—</span>${hiddenText('受入れ対象外')}</td>`);
    } else if (group.length > 1) {
      cells.push(
        `<td colspan="${group.length}"${v > 0 ? ' class="history-open"' : ''}>${v}<span class="history-shared" aria-hidden="true">共有</span>${hiddenText(`人（${group.join('・')}歳で共有）`)}</td>`,
      );
    } else {
      cells.push(`<td${v > 0 ? ' class="history-open"' : ''}>${v}</td>`);
    }
  }
  return cells.join('');
}

/** 前月以前の記録と今回の空き人数を、古い月から1行ずつ並べた表 */
function renderVacancyHistory(facility: Facility, ward: Ward): string {
  if (facility.vacancyHistory.length === 0) return '';
  const currentMonth = ward.admissionDate.slice(0, 7);
  const rows = [
    ...facility.vacancyHistory,
    { month: currentMonth, vacancies: facility.vacancies, sharedVacancy: facility.sharedVacancy },
  ];
  return `<div class="detail-subsection">
            <h3 id="history-heading">空き人数の推移</h3>
            <div class="history-scroll">
              <table class="history-table" aria-labelledby="history-heading">
                <thead class="history-head"><tr><th scope="col">月</th>${AGES.map((a) => `<th scope="col">${a}歳</th>`).join('')}<th scope="col">合計</th></tr></thead>
                <tbody>
                  ${rows
                    .map(
                      (row) =>
                        `<tr${row.month === currentMonth ? ' class="history-current"' : ''}><th scope="row" class="history-month">${formatMonthFull(row.month)}</th>${historyCells(row)}<td class="history-total">${vacancyCount(row, [])}</td></tr>`,
                    )
                    .join('\n                  ')}
                </tbody>
              </table>
            </div>
          </div>`;
}

function renderNearbySection(ward: Ward, nearby: readonly NearbyFacility[]): string {
  if (nearby.length === 0) return '';
  const items = nearby.map(({ facility: f, distance }) => {
    const total = vacancyCount(f, []);
    const summary = openAgeSummary(f);
    const typeLabel = FACILITY_TYPE_LABELS[f.facilityType].label;
    return `<li>
            <article class="nearby-card facility-${f.facilityType}">
              <div class="facility-head">
                <ul class="badges" aria-label="分類">
                  <li class="badge badge-ward">${escapeHtml(f.wardName)}</li>
                  <li class="badge badge-${f.facilityType}">${escapeHtml(typeLabel)}</li>
                </ul>
                <p class="status status-open">空き 計${total}人</p>
              </div>
              <h3><a class="facility-title-link" href="${escapeHtml(facilityPath(f))}">${escapeHtml(f.name)}</a></h3>
              <p class="nearby-meta">直線 約${escapeHtml(formatDistance(distance))}（徒歩約${walkMinutes(distance)}分）</p>
              ${summary ? `<p class="nearby-ages">${escapeHtml(summary)}</p>` : ''}
            </article>
          </li>`;
  });
  return `<section aria-labelledby="nearby-heading">
          <h2 id="nearby-heading">近くの空きがある施設</h2>
          <p class="section-note">この施設から直線距離で近い、現在空きのある保育施設です（区外を含みます）。</p>
          <ul class="nearby-list">
          ${items.join('\n          ')}
          </ul>
          <p class="nearby-more"><a href="${escapeHtml(wardPath(ward))}">${escapeHtml(ward.name)}の空き状況一覧を見る</a></p>
        </section>`;
}

export function renderFacilityPageBody(
  data: Dataset,
  facility: Facility,
  ward: Ward,
  openFacilities?: readonly Facility[],
): string {
  const { total } = facilityPageMeta(facility, ward);
  const isKigyo = facility.facilityType === 'kigyo';
  const name = escapeHtml(facility.name);
  const wardName = escapeHtml(ward.name);
  // 企業主導型保育事業所には入所月がないため、区の入所日による期限切れ警告は出さない
  const expiry = isKigyo ? null : vacancyExpiryMessage([ward], 1);
  const { primaryLabel, detailLabel } = facilityTypeBadges(facility.facilityType, facility.detailType);
  const typeText = detailLabel ? `${primaryLabel}（${detailLabel}）` : primaryLabel;
  const licensingText = facility.ownership
    ? `${LICENSING_LABELS[facility.licensing]}・${facility.ownership}`
    : LICENSING_LABELS[facility.licensing];
  const facts: [string, string][] = [
    ['施設種別', typeText],
    ['認可区分', licensingText],
  ];
  if (facility.capacity) facts.push(['定員', `${facility.capacity.total}人`]);
  if (facility.hours) facts.push(['開園時間', formatHours(facility.hours)]);
  facts.push(['住所', `${facility.postalCode ? `〒${facility.postalCode} ` : ''}${facility.address}`]);
  if (facility.operator) facts.push(['運営', facility.operator]);
  if (facility.approvedOn) facts.push(['認可日', facility.approvedOn]);

  const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${facility.name} ${facility.address}`)}`;
  const externalLinks = [
    facility.website &&
      `<a href="${escapeHtml(facility.website)}" rel="noreferrer"${facility.websiteLabel ? ` title="${escapeHtml(facility.websiteLabel)}"` : ''}>公式サイト<span aria-hidden="true"> ↗</span></a>`,
    facility.infoPdfUrl &&
      facility.infoPdfLabel &&
      `<a href="${escapeHtml(facility.infoPdfUrl)}" rel="noreferrer">${escapeHtml(facility.infoPdfLabel)}<span aria-hidden="true"> ↗</span></a>`,
    `<a href="${escapeHtml(googleMapsUrl)}" rel="noreferrer">Googleマップ<span aria-hidden="true"> ↗</span></a>`,
  ].filter(Boolean);

  const nearby = nearbyOpenFacilities(facility, openFacilities ?? data.facilities);
  const change = vacancyChange(facility, []);
  const changeLabel = formatVacancyChangeBadge(change);

  return `<div class="ward-page">
      <header class="ward-topbar">
        <p class="ward-site"><a href="/">大阪市の保育園 <span>空き状況マップ</span></a></p>
        <nav aria-label="パンくずリスト">
          <ol class="breadcrumb">
            <li><a href="/">大阪市</a></li>
            <li><a href="${escapeHtml(wardPath(ward))}">${wardName}</a></li>
            <li><a href="${escapeHtml(facilityPath(facility))}" aria-current="page">${name}</a></li>
          </ol>
        </nav>
      </header>
      <main class="ward-main">
        <section class="ward-hero facility-hero facility-${facility.facilityType}" aria-labelledby="facility-heading">
          ${renderBadges(facility, { includeWard: true })}
          <h1 id="facility-heading">${name}の空き状況</h1>
          ${facility.kana ? `<p class="facility-kana">${escapeHtml(facility.kana)}</p>` : ''}
          <ul class="chips" aria-label="概要">
            ${
              isKigyo
                ? `<li class="chip chip-strong">地域枠<span>${escapeHtml(ward.kigyoVacancyAsOf ?? ward.vacancyAsOf)}</span></li>`
                : `<li class="chip chip-strong">${escapeHtml(ward.vacancyFor)}<span>${escapeHtml(ward.vacancyAsOf)}</span></li>`
            }
            <li class="chip${total > 0 ? ' chip-open' : ''}">${total > 0 ? `空きあり 計${total}人` : '現在空きなし'}</li>
            ${changeLabel ? `<li class="chip chip-${change.kind}">${changeLabel}</li>` : ''}
            ${facility.capacity ? `<li class="chip">定員 ${facility.capacity.total}人</li>` : ''}
          </ul>
          ${
            facility.licensing === 'unlicensed'
              ? `<p class="caution">認可外保育施設です。申込みは区役所ではなく施設との直接契約です${isKigyo ? '（空き人数は地域枠）' : ''}。</p>`
              : ''
          }
          ${expiry ? `<p class="expiry" role="note" data-admission-date="${ward.admissionDate}" hidden>${escapeHtml(expiry)}</p>` : ''}
          <div class="hero-cta">
            <a class="cta" href="${escapeHtml(appUrl(ward, facility))}"><span aria-hidden="true">📍</span>地図でこの施設を見る</a>
            <a class="cta-secondary" href="${escapeHtml(wardPath(ward))}">${wardName}の一覧へ戻る</a>
          </div>
          <p class="hero-note">空き人数は月1回の公表値です。申込み前に${isKigyo ? '施設' : `${wardName}役所または施設`}へご確認ください。</p>
        </section>

        <section aria-labelledby="vacancy-heading">
          <h2 id="vacancy-heading">クラス年齢別の空き人数</h2>
          <div class="detail-card">
            <table class="vacancy">
              <caption class="visually-hidden">${name}のクラス年齢別空き人数</caption>
              <thead class="visually-hidden"><tr>${AGES.map((a) => `<th scope="col">${a}歳</th>`).join('')}</tr></thead>
              <tbody><tr>${vacancyCells(facility)}</tr></tbody>
            </table>
            ${LEGEND}
            ${renderVacancyHistory(facility, ward)}
          </div>
        </section>

        <section aria-labelledby="details-heading">
          <h2 id="details-heading">施設の基本情報</h2>
          <div class="detail-card">
            <dl class="detail-list">
              ${facts.map(([k, v]) => `<dt>${k}</dt><dd>${escapeHtml(v)}</dd>`).join('\n              ')}
              <dt>電話番号</dt><dd><a href="tel:${escapeHtml(facility.phone)}">${escapeHtml(facility.phone)}</a></dd>
            </dl>
            ${facility.capacity ? renderCapacityByAge(facility.capacity.byAge) : ''}
            ${
              facility.services.length > 0
                ? `<div class="detail-subsection">
            <h3>特別保育など</h3>
            <ul class="services" aria-label="特別保育など">${facility.services.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
          </div>`
                : ''
            }
            ${facility.note ? `<p class="detail-note">${escapeHtml(facility.note)}</p>` : ''}
            <p class="detail-links">
              ${externalLinks.join('\n              ')}
            </p>
          </div>
        </section>

        ${renderNearbySection(ward, nearby)}

        ${renderSourcesFooter(ward, data.commonSources)}
      </main>
    </div>`;
}

export { facilityPath };
