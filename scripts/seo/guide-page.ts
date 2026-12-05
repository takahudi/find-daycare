import type { Dataset } from '../../src/schema.ts';
import { FACILITY_TYPE_LABELS, LICENSING_LABELS } from '../../src/lib/facility-labels.ts';
import {
  ADJUSTMENT_GROUPS,
  ADJUSTMENT_TOGGLES,
  BASE_SCORE_TIERS,
  DEFAULT_SCORE_INPUT,
  HOUSEHOLD_LABELS,
  SINGLE_PARENT_BONUS,
  WORK_STATUSES,
  WORK_STATUS_LABELS,
  calculateScore,
  describeBase,
  formatPoints,
  formatSignedPoints,
  parentBaseScore,
} from '../../src/lib/scoring.ts';
import {
  ADJUSTMENTS,
  APRIL_AFTER_NOTE,
  APRIL_PRIMARY_CAPTION,
  APRIL_PRIMARY_SCHEDULE,
  APRIL_SECONDARY_CAPTION,
  APRIL_SECONDARY_SCHEDULE,
  BASE_SCORES,
  BASE_SCORE_RULES,
  CARE_HOURS,
  CARE_HOURS_NOTE,
  CERTIFICATIONS,
  FACILITY_TYPE_GUIDES,
  FEES,
  FLOW_DIRECT_NOTE,
  FLOW_INTRO,
  FLOW_STEPS,
  GUIDE_CONTENT_SECTIONS,
  GUIDE_FAQS,
  GUIDE_LASTMOD,
  GUIDE_SECTIONS,
  GUIDE_SOURCE_NOTE,
  MIDYEAR_ITEMS,
  NEED_REASONS,
  OFFICIAL_LINKS,
  PRIORITY_NOTE,
  SCORING_INTRO,
  SOURCES_REMINDER,
  SOURCES_SECTION,
  TIE_BREAKERS,
  type GuideContentSectionId,
  type OfficialLinkKey,
} from './guide-content.ts';
import type { OgImageMeta } from './og-image.ts';
import { GUIDE_PATH, wardPath } from './shared.ts';
import { SITE_NAME, SITE_ORIGIN, escapeHtml, jsonLdScript, renderSocialMeta } from './site.ts';

const BREADCRUMB_NAME = '申込み・保活ガイド';

export function guidePageMeta() {
  return {
    title: '大阪市の保育園 申込み・保活ガイド｜流れ・スケジュール・点数・施設種別',
    description:
      '大阪市の保育園（保育所・認定こども園・地域型保育事業・企業主導型保育事業所）の申込みの流れ、4月入所と年度途中入所の日程、利用調整の点数、保育料の無償化を、大阪市の公式資料にもとづいてまとめています。',
    url: SITE_ORIGIN + GUIDE_PATH,
  };
}

export function renderGuidePageHead(ogImage: OgImageMeta): string {
  const { title, description, url } = guidePageMeta();
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: '大阪市', item: `${SITE_ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: BREADCRUMB_NAME, item: url },
    ],
  };
  const publisher = { '@type': 'Organization', name: SITE_NAME, url: `${SITE_ORIGIN}/` };
  const article = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: title,
    description,
    inLanguage: 'ja',
    url,
    mainEntityOfPage: url,
    image: ogImage.url,
    dateModified: GUIDE_LASTMOD,
    author: publisher,
    publisher,
    citation: Object.values(OFFICIAL_LINKS).map((link) => ({ '@type': 'CreativeWork', name: link.label, url: link.url })),
  };
  const faqPage = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: GUIDE_FAQS.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: { '@type': 'Answer', text: faq.answer },
    })),
  };
  return [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<link rel="canonical" href="${escapeHtml(url)}" />`,
    ...renderSocialMeta({ title, description, url, ogImage }),
    jsonLdScript(breadcrumb),
    jsonLdScript(article),
    jsonLdScript(faqPage),
  ].join('\n    ');
}

const contentSection = (id: GuideContentSectionId) => GUIDE_CONTENT_SECTIONS.find((s) => s.id === id)!;

const officialLink = (key: OfficialLinkKey) => externalLink(OFFICIAL_LINKS[key]);

function externalLink({ label, url }: { label: string; url: string }): string {
  return `<a href="${escapeHtml(url)}" rel="noreferrer">${escapeHtml(label)}<span aria-hidden="true"> ↗</span></a>`;
}

function renderRefs(labelId: string, keys: readonly OfficialLinkKey[]): string {
  return `<div class="guide-refs">
            <p class="guide-refs-title" id="${labelId}">公式資料</p>
            <ul aria-labelledby="${labelId}">
              ${keys.map((key) => `<li>${officialLink(key)}</li>`).join('\n              ')}
            </ul>
          </div>`;
}

function renderSection(id: GuideContentSectionId, body: string): string {
  const { title, refs } = contentSection(id);
  return `<section class="guide-section" id="${id}" aria-labelledby="${id}-heading">
          <h2 id="${id}-heading">${escapeHtml(title)}</h2>
          ${body}
          ${renderRefs(`${id}-refs`, refs)}
        </section>`;
}

const paragraphs = (texts: readonly string[]) => texts.map((t) => `<p>${escapeHtml(t)}</p>`).join('\n          ');

const list = (items: readonly string[], tag: 'ul' | 'ol' = 'ul', className = 'guide-list') =>
  `<${tag} class="${className}">${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</${tag}>`;

function table(caption: string, head: readonly string[], rows: readonly (readonly string[])[]): string {
  return `<div class="guide-table-wrap">
            <table class="guide-table">
              <caption>${escapeHtml(caption)}</caption>
              <thead><tr>${head.map((h) => `<th scope="col">${escapeHtml(h)}</th>`).join('')}</tr></thead>
              <tbody>
                ${rows
                  .map(
                    ([first, ...rest]) =>
                      `<tr><th scope="row">${escapeHtml(first)}</th>${rest.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`,
                  )
                  .join('\n                ')}
              </tbody>
            </table>
          </div>`;
}

function renderFlow(): string {
  const steps = FLOW_STEPS.map(
    (step, i) => `<li class="guide-step">
              <h3><span class="guide-step-num" aria-hidden="true">${i + 1}</span>${escapeHtml(step.title)}</h3>
              ${paragraphs(step.body)}
              ${step.items ? list(step.items) : ''}
            </li>`,
  );
  return `<p>${escapeHtml(FLOW_INTRO)}</p>
          <ol class="guide-steps">
            ${steps.join('\n            ')}
          </ol>
          <p class="guide-note">${escapeHtml(FLOW_DIRECT_NOTE)}</p>`;
}

function renderSchedule(): string {
  return `<h3>4月入所（一斉入所）</h3>
          ${table(
            APRIL_PRIMARY_CAPTION,
            ['日程', '内容'],
            APRIL_PRIMARY_SCHEDULE.map((r) => [r.date, r.event]),
          )}
          ${table(
            APRIL_SECONDARY_CAPTION,
            ['日程', '内容'],
            APRIL_SECONDARY_SCHEDULE.map((r) => [r.date, r.event]),
          )}
          <p>${escapeHtml(APRIL_AFTER_NOTE)}</p>
          <h3>年度途中（5月〜翌年3月）の入所</h3>
          ${list(MIDYEAR_ITEMS)}`;
}

function renderTypes(): string {
  const cards = FACILITY_TYPE_GUIDES.map((g) => {
    const facts: [string, string][] = [
      ['対象', g.target],
      ['認定・利用調整', g.certification],
      ['申込み先', g.applyTo],
    ];
    return `<li>
              <article class="guide-type-card facility-${g.type}" aria-labelledby="type-${g.type}-heading">
                <ul class="badges" aria-label="分類">
                  <li class="badge badge-${g.type}">${escapeHtml(FACILITY_TYPE_LABELS[g.type].label)}</li>
                  <li class="badge ${g.licensing === 'unlicensed' ? 'badge-unlicensed' : 'badge-plain'}">${LICENSING_LABELS[g.licensing]}</li>
                </ul>
                <h4 id="type-${g.type}-heading">${escapeHtml(g.officialName)}</h4>
                <p>${escapeHtml(g.description)}</p>
                <dl>
                  ${facts.map(([k, v]) => `<dt>${k}</dt><dd>${escapeHtml(v)}</dd>`).join('\n                  ')}
                </dl>
              </article>
            </li>`;
  });
  return `<h3>施設種別の違い</h3>
          <ul class="guide-type-grid">
            ${cards.join('\n            ')}
          </ul>
          <h3>教育・保育給付認定（1号・2号・3号）</h3>
          ${table(
            '認定区分と利用できる施設',
            ['認定区分', '年齢', '保育の必要性', '利用できる施設'],
            CERTIFICATIONS.map((c) => [c.name, c.age, c.need, c.facilities]),
          )}
          <h3>保育の必要性の主な事由</h3>
          <p>保護者のいずれもが、次のような事由に該当する必要があります。</p>
          ${list(NEED_REASONS)}
          <h3>保育必要量（保育標準時間・保育短時間）</h3>
          ${table(
            '保育必要量の区分',
            ['区分', '利用できる時間', '主な例'],
            CARE_HOURS.map((c) => [c.name, c.hours, c.example]),
          )}
          <p>${escapeHtml(CARE_HOURS_NOTE)}</p>`;
}

function pill(
  type: 'radio' | 'checkbox',
  name: string,
  value: string,
  label: string,
  points: string | null,
  checked: boolean,
): string {
  const hint = points === null ? '' : ` <span class="score-pill-points">${escapeHtml(points)}</span>`;
  return `<label class="score-pill"><input type="${type}" name="${name}" value="${escapeHtml(value)}"${checked ? ' checked' : ''} /><span class="score-pill-face"><span>${escapeHtml(label)}</span>${hint}</span></label>`;
}

function scoreGroup(legend: string, pills: readonly string[], note = ''): string {
  return `<fieldset class="score-group">
                <legend>${legend}</legend>
                ${note}<div class="score-options">${pills.join('')}</div>
              </fieldset>`;
}

const radioGroup = (name: string, legend: string, options: readonly [value: string, label: string][], selected: string) =>
  scoreGroup(
    escapeHtml(legend),
    options.map(([value, label]) => pill('radio', name, value, label, null, value === selected)),
  );

function parentFields(slot: 'parent1' | 'parent2', legend: string): string {
  const parent = DEFAULT_SCORE_INPUT[slot];
  const household = DEFAULT_SCORE_INPUT.household;
  const statuses = WORK_STATUSES.map((status): [string, string] => [status, WORK_STATUS_LABELS[status]]);
  const hours = BASE_SCORE_TIERS.map((tier) =>
    pill(
      'radio',
      `${slot}-hours`,
      tier.hours,
      tier.label,
      formatPoints(parentBaseScore(household, { status: parent.status, hours: tier.hours })),
      tier.hours === parent.hours,
    ),
  );
  return `<fieldset class="score-group score-parent" data-score-${slot}>
                <legend>${escapeHtml(legend)}</legend>
                ${radioGroup(`${slot}-status`, '区分', statuses, parent.status)}
                ${scoreGroup('月間就労時間（休憩時間を含む）', hours)}
              </fieldset>`;
}

function togglePills(toggles: readonly (typeof ADJUSTMENT_TOGGLES)[number][]): string[] {
  return toggles.map((toggle) =>
    pill('checkbox', toggle.id, 'on', toggle.label, formatSignedPoints(toggle.points), DEFAULT_SCORE_INPUT.toggles[toggle.id]),
  );
}

function renderScoreCalculator(): string {
  const input = DEFAULT_SCORE_INPUT;
  const score = calculateScore(input);
  const choiceGroups = ADJUSTMENT_GROUPS.map((group) => {
    const options: readonly { id: string; label: string; points: number }[] = group.options;
    const pills = options.map((option) =>
      pill(
        'radio',
        group.id,
        option.id,
        option.label,
        option.points === 0 ? null : formatSignedPoints(option.points),
        option.id === input.choices[group.id],
      ),
    );
    return scoreGroup(
      escapeHtml(group.label),
      pills,
      'note' in group ? `<p class="score-group-note">${escapeHtml(group.note)}</p>` : '',
    );
  });
  const bonusToggles = ADJUSTMENT_TOGGLES.filter((toggle) => toggle.points > 0);
  const penaltyToggles = ADJUSTMENT_TOGGLES.filter((toggle) => toggle.points < 0);
  return `<form class="score-calc" id="score-calculator" data-score-calculator aria-labelledby="score-calc-heading">
            <h3 id="score-calc-heading">点数シミュレーター</h3>
            <p>就労・就労内定の世帯について、当てはまる条件を選ぶと基本点数と調整指数の合計（目安）を計算します。育児休業中や育児短時間勤務中も、労働契約上の本来の就労時間で選びます。</p>
            <div class="score-calc-body">
              <div class="score-calc-result">
                <div class="score-calc-summary" aria-live="polite" aria-atomic="true">
                  <p class="score-calc-total"><span>合計点数（目安）</span><strong data-score="total">${formatPoints(score.total)}</strong></p>
                  <dl class="score-calc-breakdown">
                    <div><dt>基本点数</dt><dd><span data-score="base">${formatPoints(score.baseTotal)}</span><span class="score-calc-detail" data-score="base-detail">${escapeHtml(describeBase(input, score))}</span></dd></div>
                    <div><dt>調整指数</dt><dd><span data-score="adjustment">${formatSignedPoints(score.adjustmentTotal)}</span></dd></div>
                  </dl>
                </div>
                <p class="score-calc-applied-title" id="score-calc-applied-heading">選んでいる調整指数</p>
                <ul class="score-calc-applied" aria-labelledby="score-calc-applied-heading" data-score="applied"><li class="score-applied-none">なし</li></ul>
                <button type="button" class="score-calc-reset" data-score-reset>条件をリセット</button>
              </div>
              <div class="score-calc-fields">
                ${radioGroup('household', '世帯区分', Object.entries(HOUSEHOLD_LABELS), input.household)}
                ${parentFields('parent1', '保護者1（ひとり親世帯等は本人）の状況')}
                ${parentFields('parent2', '保護者2の状況')}
                <p class="score-calc-single-note" data-score-single-note hidden>ひとり親世帯等は＋${SINGLE_PARENT_BONUS}点が自動で加算されます。</p>
                ${radioGroup(
                  'transfer',
                  '申込み区分',
                  [
                    ['new', '新規申込み'],
                    ['transfer', '転所希望（基本点数 ×0.5）'],
                  ],
                  input.transfer ? 'transfer' : 'new',
                )}
                <fieldset class="score-group score-adjustments">
                  <legend>調整指数（加点）</legend>
                  ${choiceGroups.join('\n                  ')}
                  <div class="score-options">${togglePills(bonusToggles).join('')}</div>
                </fieldset>
                <fieldset class="score-group score-adjustments">
                  <legend>調整指数（減点）</legend>
                  <p class="score-group-note">当てはまるものをすべて選びます。</p>
                  <div class="score-options">${togglePills(penaltyToggles).join('')}</div>
                </fieldset>
              </div>
            </div>
            <p class="guide-note">この計算は目安です。就労・就労内定以外の事由（妊娠・出産、疾病・障がい、介護・看護、就学、求職活動など）やその他の調整指数、経過措置は、${officialLink('scoringPdfR9')}でご確認ください。</p>
          </form>`;
}

function renderScoring(): string {
  return `<p>${escapeHtml(SCORING_INTRO)}</p>
          ${renderScoreCalculator()}
          <h3>基本点数（通常の就労・就労内定）</h3>
          ${table(
            '休憩時間を含む月間就労時間ごとの基本点数（通常の就労・就労内定、父母それぞれ）',
            ['月間就労時間', '就労', '就労内定'],
            BASE_SCORES.map((s) => [s.hours, `${s.working}点`, `${s.offered}点`]),
          )}
          ${list(BASE_SCORE_RULES)}
          <h3>調整指数（主な加点・減点の例）</h3>
          ${table(
            '調整指数の主な例（すべての項目は保育利用調整基準を参照）',
            ['区分', '内容', '点数'],
            ADJUSTMENTS.map((a) => [a.kind, a.condition, a.points]),
          )}
          <h3>同点の場合の順位表</h3>
          <p>合計点数が同じ場合は、次の1〜6の順に比べて優先順位を決めます。</p>
          ${list(TIE_BREAKERS, 'ol', 'guide-list guide-ordered')}
          <p>${escapeHtml(PRIORITY_NOTE)}</p>`;
}

function renderFee(): string {
  const rows = FEES.map(
    (f) => `<li class="guide-fee">
              <h3>${escapeHtml(f.target)}</h3>
              <p>${escapeHtml(f.summary)}</p>
              <p class="guide-fee-procedure">${escapeHtml(f.procedure)}</p>
            </li>`,
  );
  return `<ul class="guide-fees">
            ${rows.join('\n            ')}
          </ul>`;
}

function renderFaq(): string {
  const items = GUIDE_FAQS.map(
    (faq) => `<div class="guide-faq-item" id="${faq.id}">
              <h3>${escapeHtml(faq.question)}</h3>
              <p>${escapeHtml(faq.answer)}</p>
              <ul class="guide-faq-refs" aria-label="根拠となる公式資料">${faq.refs.map((key) => `<li>${officialLink(key)}</li>`).join('')}</ul>
            </div>`,
  );
  return `<div class="guide-faq">
            ${items.join('\n            ')}
          </div>`;
}

export function renderGuidePageBody(data: Dataset): string {
  const toc = GUIDE_SECTIONS.map((s) => `<li><a href="#${s.id}">${escapeHtml(s.title)}</a></li>`);
  return `<div class="ward-page">
      <header class="ward-topbar">
        <p class="ward-site"><a href="/">大阪市の保育園 <span>空き状況マップ</span></a></p>
        <nav aria-label="パンくずリスト">
          <ol class="breadcrumb">
            <li><a href="/">大阪市</a></li>
            <li><a href="${GUIDE_PATH}" aria-current="page">${BREADCRUMB_NAME}</a></li>
          </ol>
        </nav>
      </header>
      <main class="ward-main guide-main">
        <section class="ward-hero" aria-labelledby="guide-heading">
          <h1 id="guide-heading">大阪市の保育園 申込み・保活ガイド</h1>
          <p class="guide-lead">大阪市の保育施設の申込みの流れ・日程・利用調整の点数・保育料を、大阪市の公式資料にもとづいてまとめました。</p>
          <p class="guide-note">${escapeHtml(GUIDE_SOURCE_NOTE)}</p>
          <div class="hero-cta">
            <a class="cta" href="/"><span aria-hidden="true">📍</span>地図で空きのある施設を探す</a>
            <span class="cta-sub">0〜5歳のクラス年齢別の空き人数・自宅から近い順</span>
          </div>
          <nav class="guide-toc" aria-labelledby="guide-toc-heading">
            <h2 id="guide-toc-heading">目次</h2>
            <ol>
              ${toc.join('\n              ')}
            </ol>
          </nav>
        </section>

        ${renderSection('flow', renderFlow())}
        ${renderSection('schedule', renderSchedule())}
        ${renderSection('types', renderTypes())}
        ${renderSection('scoring', renderScoring())}
        ${renderSection('fee', renderFee())}
        ${renderSection('faq', renderFaq())}

        <nav aria-labelledby="guide-wards-heading">
          <h2 id="guide-wards-heading">区別の空き状況</h2>
          <ul class="wards">
            ${data.wards.map((w) => `<li><a href="${wardPath(w)}">${escapeHtml(w.name)}</a></li>`).join('\n            ')}
          </ul>
          <p class="guide-map-link"><a href="/">地図アプリで全区の空き状況を見る</a></p>
        </nav>

        <section class="guide-section guide-sources" id="${SOURCES_SECTION.id}" aria-labelledby="sources-heading">
          <h2 id="sources-heading">${escapeHtml(SOURCES_SECTION.title)}</h2>
          <ul class="guide-source-list">
            ${Object.values(OFFICIAL_LINKS)
              .map((link) => `<li>${externalLink(link)}</li>`)
              .join('\n            ')}
          </ul>
          <p>${escapeHtml(SOURCES_REMINDER)}</p>
        </section>
      </main>
    </div>`;
}
