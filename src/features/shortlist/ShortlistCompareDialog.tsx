import { useId, type Ref } from 'react';
import type { Facility } from '../../schema';
import { FACILITY_TYPE_LABELS, LICENSING_LABELS } from '../../lib/facility-labels';
import { formatDistance, walkMinutes } from '../../lib/geo';
import { AGE_LABELS } from '../../lib/vacancy';
import { VacancyExpiryBadge } from '../dataset/VacancyExpiry';
import { ShareUrlButton } from './ShareUrlButton';
import styles from './ShortlistCompareDialog.module.css';

interface Props {
  ref: Ref<HTMLDialogElement>;
  facilities: Facility[];
  shareIds: readonly string[];
  ages: number[];
  distanceOf: (facility: Facility) => number | null;
  vacancyExpiredOf: (facility: Facility) => boolean;
  onRemove: ((id: string) => void) | null;
  onSelect: (id: string) => void;
}

const ROWS = [
  { kind: 'type', label: '区・施設種別' },
  { kind: 'distance', label: '自宅からの距離' },
  { kind: 'vacancy', label: '年齢別の空き人数' },
  { kind: 'hours', label: '開園時間' },
  { kind: 'capacity', label: '定員' },
  { kind: 'services', label: '特別保育' },
] as const;

type RowKind = (typeof ROWS)[number]['kind'];

export function ShortlistCompareDialog({
  ref,
  facilities,
  shareIds,
  ages,
  distanceOf,
  vacancyExpiredOf,
  onRemove,
  onSelect,
}: Props) {
  const titleId = useId();
  const hasDistance = facilities.some((facility) => distanceOf(facility) !== null);
  const rows = ROWS.filter((row) => row.kind !== 'distance' || hasDistance);

  return (
    <dialog ref={ref} className={styles.dialog} aria-labelledby={titleId}>
      <header className={styles.header}>
        <h2 id={titleId} className={styles.title}>
          候補の比較（{facilities.length}件）
        </h2>
        <div className={styles.headerActions}>
          <ShareUrlButton ids={shareIds} ages={ages} className={styles.button} />
          <form method="dialog">
            <button type="submit" className={`${styles.button} ${styles.closeButton}`}>
              閉じる
            </button>
          </form>
        </div>
      </header>
      <div className={styles.scroller}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col" className={styles.corner}>
                <span className="visually-hidden">項目</span>
              </th>
              {facilities.map((f) => (
                <th key={f.id} scope="col">
                  <div className={styles.facilityHeadInner}>
                    <button type="button" className={styles.nameButton} onClick={() => onSelect(f.id)}>
                      {f.name}
                    </button>
                    {onRemove && (
                      <button
                        type="button"
                        className={styles.removeButton}
                        aria-label={`${f.name}を候補から外す`}
                        onClick={() => onRemove(f.id)}
                      >
                        <span aria-hidden="true">×</span>
                      </button>
                    )}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ kind, label }) => (
              <tr key={kind}>
                <th scope="row" className={styles.rowHead}>
                  {label}
                </th>
                {facilities.map((f) => (
                  <td key={f.id}>
                    <CompareCell
                      kind={kind}
                      facility={f}
                      ages={ages}
                      distance={distanceOf(f)}
                      vacancyExpired={vacancyExpiredOf(f)}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </dialog>
  );
}

function CompareCell({
  kind,
  facility: f,
  ages,
  distance,
  vacancyExpired,
}: {
  kind: RowKind;
  facility: Facility;
  ages: number[];
  distance: number | null;
  vacancyExpired: boolean;
}) {
  switch (kind) {
    case 'type':
      return (
        <>
          {f.wardName}
          <br />
          {FACILITY_TYPE_LABELS[f.facilityType].label}（{LICENSING_LABELS[f.licensing]}）
        </>
      );
    case 'distance':
      return distance === null ? (
        '—'
      ) : (
        <>
          <strong>{formatDistance(distance)}</strong>
          <br />
          <span className={styles.sub}>徒歩約{walkMinutes(distance)}分</span>
        </>
      );
    case 'vacancy':
      return <VacancyCells facility={f} ages={ages} expired={vacancyExpired} />;
    case 'hours':
      return f.hours ? (
        <dl className={styles.hours}>
          <dt>平日</dt>
          <dd>{f.hours.weekday}</dd>
          <dt>土曜</dt>
          <dd>{f.hours.saturday ?? '—'}</dd>
          <dt>日祝</dt>
          <dd>{f.hours.holiday ?? '—'}</dd>
        </dl>
      ) : (
        '—'
      );
    case 'capacity':
      return f.capacity ? `${f.capacity.total}人` : '—';
    default:
      return f.services.length > 0 ? (
        <ul className={styles.tags}>
          {f.services.map((service) => (
            <li key={service}>{service}</li>
          ))}
        </ul>
      ) : (
        '—'
      );
  }
}

function VacancyCells({ facility: f, ages, expired }: { facility: Facility; ages: number[]; expired: boolean }) {
  const shared = f.sharedVacancy;
  return (
    <>
      <ul className={styles.vacancies}>
        {f.vacancies.map((count, age) => {
          const group = shared?.ages.includes(age) ? shared.ages : [age];
          if (group[0] !== age) return null;
          const label = group.length > 1 ? `${group.join('・')}歳` : AGE_LABELS[age];
          const state = count === null ? styles.na : count > 0 ? styles.open : styles.full;
          const focused = group.some((groupAge) => ages.includes(groupAge));
          return (
            <li
              key={age}
              className={`${styles.vacancy} ${state}${focused ? ` ${styles.focused}` : ''}`}
              style={group.length > 1 ? { gridColumn: `span ${group.length}` } : undefined}
            >
              <span className={styles.vacancyAge}>{label}</span>
              <span className={styles.vacancyNum} aria-hidden="true">
                {count === null ? '—' : count > 0 ? count : '×'}
              </span>
              <span className="visually-hidden">
                {count === null ? '受入れ対象外' : `空き${count}人${group.length > 1 ? '（共有）' : ''}`}
              </span>
            </li>
          );
        })}
      </ul>
      {expired && <VacancyExpiryBadge />}
    </>
  );
}
