import { memo, useId, useState } from 'react';
import type { Facility, FacilityType } from '../../schema';
import { formatDistance, walkMinutes } from '../../lib/geo';
import { AGE_LABELS, vacancyCount } from '../../lib/vacancy';
import { formatMonthFull, formatMonthShort, vacancyChange, vacancyTrend } from '../../lib/vacancy-history';
import { facilityTypeBadges, LICENSING_LABELS } from '../../lib/facility-labels';
import { VacancyExpiryBadge } from '../dataset/VacancyExpiry';
import { ShortlistToggle } from '../shortlist/ShortlistToggle';
import { FACILITY_ID_ATTRIBUTE } from './scroll-to-facility';
import { VacancyChangeBadge } from './VacancyChangeBadge';
import styles from './FacilityCard.module.css';

const badgeByFacilityType: Record<FacilityType, string> = {
  nursery: styles.badgeNursery,
  kodomoen: styles.badgeKodomoen,
  community: styles.badgeCommunity,
  kigyo: styles.badgeKigyo,
};

const cellByVacancyState: Record<'open' | 'full' | 'na', string> = {
  open: styles.cellOpen,
  full: styles.cellFull,
  na: styles.cellNa,
};

interface Props {
  facility: Facility;
  vacancyExpired: boolean;
  /** 前月比と推移を数える年齢クラス（未選択なら全年齢） */
  ages: readonly number[];
  /** 区の入所月（YYYY-MM） */
  currentMonth: string;
  rank: number | null;
  distance: number | null;
  selected: boolean;
  shortlisted: boolean;
  onSelect: (id: string) => void;
  onShowOnMap: (id: string) => void;
  onToggleShortlist: (id: string) => void;
}

export const FacilityCard = memo(function FacilityCard({
  facility: f,
  vacancyExpired,
  ages,
  currentMonth,
  rank,
  distance,
  selected,
  shortlisted,
  onSelect,
  onShowOnMap,
  onToggleShortlist,
}: Props) {
  const nameId = useId();
  const detailsId = useId();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const total = vacancyCount(f, []);
  const shared = f.sharedVacancy;
  const { primaryLabel, detailLabel } = facilityTypeBadges(f.facilityType, f.detailType);
  const trend = vacancyTrend(f, ages, currentMonth);
  const trendAges = ages.length > 0 ? `（${ages.map((a) => AGE_LABELS[a]).join('・')}）` : '';

  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- カード背景のクリックは補助操作とし、キーボードでは施設名のボタンから同じ選択を行う。
    <article
      className={`${styles.card}${selected ? ` ${styles.cardSelected}` : ''}`}
      aria-labelledby={nameId}
      {...{ [FACILITY_ID_ATTRIBUTE]: f.id }}
      aria-current={selected || undefined}
      onClick={() => onSelect(f.id)}
    >
      <header className={styles.cardHead}>
        <div className={styles.cardTopRow}>
          {/* oxlint-disable-next-line jsx-a11y/no-redundant-roles -- list-style を消したリストも Safari の読み上げでリストとして扱う。 */}
          <ul className={styles.cardBadges} role="list" aria-label="分類">
            <li className={`${styles.badge} ${styles.badgeWard}`}>{f.wardName}</li>
            <li className={`${styles.badge} ${badgeByFacilityType[f.facilityType]}`}>{primaryLabel}</li>
            {f.licensing === 'unlicensed' && (
              <li className={`${styles.badge} ${styles.badgeUnlicensed}`}>{LICENSING_LABELS[f.licensing]}</li>
            )}
            {f.ownership && <li className={`${styles.badge} ${styles.badgePlain}`}>{f.ownership}</li>}
            {detailLabel && <li className={`${styles.badge} ${styles.badgePlain}`}>{detailLabel}</li>}
          </ul>
          <ShortlistToggle name={f.name} shortlisted={shortlisted} onToggle={() => onToggleShortlist(f.id)} />
        </div>
        <h2 id={nameId} className={styles.cardTitle}>
          {rank !== null && <span className={styles.cardRank}>{rank}</span>}
          <button
            type="button"
            className={styles.cardSelectBtn}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(f.id);
            }}
          >
            {f.name}
          </button>
        </h2>
        {f.kana && <p className={styles.cardKana}>{f.kana}</p>}
        {f.licensing === 'unlicensed' && (
          <p className={styles.cardCaution}>
            認可外保育施設です。申込みは区役所ではなく施設との直接契約です
            {f.facilityType === 'kigyo' && '（空き人数は地域枠）'}。
          </p>
        )}
        {distance !== null && (
          <p className={styles.cardDistance}>
            🏠 自宅から <strong>{formatDistance(distance)}</strong>
            <span className={styles.walkTime}>（直線・徒歩約{walkMinutes(distance)}分）</span>
          </p>
        )}
      </header>

      <div role="table" aria-label="年齢別の空き人数">
        <div role="row" className={styles.vacancyRow}>
          {f.vacancies.map((v, age) => {
            // 共有枠（例: 1・2歳あわせて1人）は1つのセルにまとめて表示する
            const group = shared?.ages.includes(age) ? shared.ages : [age];
            if (group[0] !== age) return null;
            const label = group.length > 1 ? `${group.join('・')}歳` : AGE_LABELS[age];
            const state = v === null ? 'na' : v > 0 ? 'open' : 'full';
            return (
              <div
                key={age}
                role="cell"
                data-ages={group.join(' ')}
                className={`${styles.vacancyCell} ${cellByVacancyState[state]}`}
                style={group.length > 1 ? { gridColumn: `span ${group.length}` } : undefined}
                title={v === null ? `${label}: 受入れ対象外` : `${label}: 空き${v}人${group.length > 1 ? '（共有）' : ''}`}
              >
                <span className={styles.vacancyAge}>{label}</span>
                <span className={styles.vacancyNum}>{v === null ? '—' : v > 0 ? v : '×'}</span>
              </div>
            );
          })}
        </div>
        <p className={styles.vacancySummary}>
          {total > 0 ? (
            <span className={styles.summaryOpen}>空きあり 計{total}人</span>
          ) : (
            <span className={styles.summaryFull}>現在空きなし</span>
          )}
          <VacancyChangeBadge className={styles.changeBadge} change={vacancyChange(f, ages)} ages={ages} />
          {vacancyExpired && <VacancyExpiryBadge />}
          {trend.length > 0 && (
            <span className={styles.vacancyTrend}>
              <span className="visually-hidden">
                空き人数の推移{trendAges}: {trend.map((p) => `${formatMonthFull(p.month)} ${p.count}人`).join('、')}
              </span>
              <span aria-hidden="true">
                推移{trendAges} {trend.map((p) => `${formatMonthShort(p.month)} ${p.count}人`).join(' → ')}
              </span>
            </span>
          )}
        </p>
      </div>

      {f.hours && (
        <p className={styles.cardHours}>
          <span className={styles.cardHoursLabel}>開園</span>
          平日 {f.hours.weekday}
          {f.hours.saturday && <> ／ 土 {f.hours.saturday}</>}
          {f.hours.holiday && <> ／ 日祝 {f.hours.holiday}</>}
        </p>
      )}

      <footer className={styles.cardLinks}>
        <button
          type="button"
          className={styles.cardMapBtn}
          onClick={(e) => {
            e.stopPropagation();
            onShowOnMap(f.id);
          }}
        >
          📍 地図で見る
        </button>
        <button
          type="button"
          className={styles.cardDetailsBtn}
          aria-expanded={detailsOpen}
          aria-controls={detailsOpen ? detailsId : undefined}
          onClick={(e) => {
            e.stopPropagation();
            setDetailsOpen((open) => !open);
          }}
        >
          {detailsOpen ? '詳細を閉じる' : '詳細を見る'}
          <span className={styles.cardDetailsChevron} aria-hidden="true" />
        </button>
      </footer>

      {detailsOpen && (
        <div id={detailsId} className={styles.cardDetails}>
          <dl className={styles.cardFacts}>
            {f.capacity && (
              <>
                <dt>定員</dt>
                <dd>{f.capacity.total}人</dd>
              </>
            )}
            <dt>住所</dt>
            <dd>
              {f.postalCode && <>〒{f.postalCode} </>}
              {f.address}
            </dd>
            <dt>電話</dt>
            <dd>
              <a href={`tel:${f.phone}`} onClick={(e) => e.stopPropagation()}>
                {f.phone}
              </a>
            </dd>
            {f.operator && (
              <>
                <dt>運営</dt>
                <dd>{f.operator}</dd>
              </>
            )}
          </dl>

          {f.services.length > 0 && (
            <ul className={styles.cardTags}>
              {f.services.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          )}
          {f.note && <p className={styles.cardNote}>{f.note}</p>}

          <div className={styles.cardExternalLinks}>
            {f.website && (
              <a
                href={f.website}
                target="_blank"
                rel="noreferrer"
                title={f.websiteLabel ?? undefined}
                onClick={(e) => e.stopPropagation()}
              >
                公式サイト ↗
              </a>
            )}
            {f.infoPdfUrl && (
              <a href={f.infoPdfUrl} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                {f.infoPdfLabel} ↗
              </a>
            )}
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${f.name} ${f.address}`)}`}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
            >
              Googleマップ ↗
            </a>
          </div>
        </div>
      )}
    </article>
  );
});
