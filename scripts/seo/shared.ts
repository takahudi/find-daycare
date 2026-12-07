import type { Facility, Source, Ward } from '../../src/schema.ts';
import { facilityTypeBadges, LICENSING_LABELS } from '../../src/lib/facility-labels.ts';
import { AGES } from '../../src/lib/vacancy.ts';
import { escapeHtml } from './site.ts';

export const wardPath = (ward: Pick<Ward, 'id'>) => `/${ward.id}/`;

export const GUIDE_PATH = '/guide/';

export const AI_GUIDE_PATH = '/ai/';

export const facilityPath = (facility: Pick<Facility, 'id'>) => `/facility/${encodeURIComponent(facility.id)}/`;

export const appUrl = (ward: Pick<Ward, 'id'>, facility?: Pick<Facility, 'id'>) =>
  `/?ward=${encodeURIComponent(ward.id)}${facility ? `&facility=${encodeURIComponent(facility.id)}` : ''}`;

/** "2026-12-01" → "2026年12月入所" */
export function admissionLabel(ward: Pick<Ward, 'admissionDate'>): string {
  const [year, month] = ward.admissionDate.split('-').map(Number);
  return `${year}年${month}月入所`;
}

export const hiddenText = (text: string) => `<span class="visually-hidden">${text}</span>`;

export function formatHours(hours: NonNullable<Facility['hours']>): string {
  return [`平日 ${hours.weekday}`, hours.saturday && `土 ${hours.saturday}`, hours.holiday && `日祝 ${hours.holiday}`]
    .filter(Boolean)
    .join(' ／ ');
}

export function renderBadges(f: Facility, options?: { includeWard?: boolean }): string {
  const { primaryLabel, detailLabel } = facilityTypeBadges(f.facilityType, f.detailType);
  const badges = [
    options?.includeWard && `<li class="badge badge-ward">${escapeHtml(f.wardName)}</li>`,
    `<li class="badge badge-${f.facilityType}">${escapeHtml(primaryLabel)}</li>`,
    f.licensing === 'unlicensed' && `<li class="badge badge-unlicensed">${LICENSING_LABELS[f.licensing]}</li>`,
    f.ownership && `<li class="badge badge-plain">${escapeHtml(f.ownership)}</li>`,
    detailLabel && `<li class="badge badge-plain">${escapeHtml(detailLabel)}</li>`,
  ].filter(Boolean);
  return `<ul class="badges" aria-label="分類">${badges.join('')}</ul>`;
}

/** アプリの施設カードと同じ「年齢ラベル＋大きな数字」のタイル。表の意味は保ち、年齢見出しは読み上げ用に残す */
export function vacancyCells(f: Facility): string {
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

export const LEGEND = `<ul class="legend" aria-label="空き人数の見方">
            <li><span class="legend-chip open" aria-hidden="true">3</span>空き人数</li>
            <li><span class="legend-chip full" aria-hidden="true">×</span>空きなし</li>
            <li><span class="legend-chip na" aria-hidden="true">—</span>受入れ対象外</li>
            <li><span class="legend-chip open legend-chip-shared" aria-hidden="true">共有</span>複数の年齢で共有</li>
          </ul>`;

export function renderSourcesFooter(ward: Ward, commonSources: readonly Source[]): string {
  const name = escapeHtml(ward.name);
  const sources = [...ward.sources, ...commonSources];
  return `<footer class="sources">
          <p>空き人数は${escapeHtml(ward.vacancyAsOf)}（${escapeHtml(ward.vacancyFor)}）の情報です。日々変動するため、利用申込みの前に必ず${name}役所（保健福祉センター）または各施設へご確認ください。</p>
          <p>企業主導型保育事業所は認可外保育施設です。利用は施設と保護者の直接契約で、区役所の利用調整の対象外です。利用料・対象年齢・利用条件は施設ごとに異なるため、見学のうえ施設へ直接お問い合わせください（空き人数は地域枠の数）。</p>
          <ul>
            ${sources.map((s) => `<li><a href="${escapeHtml(s.url)}" rel="noreferrer">${escapeHtml(s.label)}</a></li>`).join('\n            ')}
          </ul>
          <p class="guide-link"><a href="${GUIDE_PATH}">申込みの流れ・日程・利用調整の点数を確認する（申込みガイド）</a></p>
          <p class="guide-link"><a href="${AI_GUIDE_PATH}">AI エージェント（Meta Muse 等）から探す</a></p>
        </footer>`;
}
