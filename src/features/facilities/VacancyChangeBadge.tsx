import { AGE_LABELS } from '../../lib/vacancy';
import { formatMonthShort, formatVacancyChangeBadge, type VacancyChange } from '../../lib/vacancy-history';
import styles from './VacancyChangeBadge.module.css';

type ShownChange = Extract<VacancyChange, { kind: 'newly-open' | 'increased' | 'decreased' }>;

const classByKind: Record<ShownChange['kind'], string> = {
  'newly-open': styles.newlyOpen,
  increased: styles.increased,
  decreased: styles.decreased,
};

/** 前月比の増減。年齢クラスを選んでいるときは、その年齢での比較だと分かるよう年齢を添える */
export function VacancyChangeBadge({
  change,
  ages,
  className,
}: {
  change: VacancyChange;
  ages: readonly number[];
  className?: string;
}) {
  const label = formatVacancyChangeBadge(change);
  if (!label || change.kind === 'none' || change.kind === 'unchanged') return null;
  const ageLabel = ages.length > 0 ? ages.map((a) => AGE_LABELS[a]).join('・') : null;
  return (
    <span
      className={`${styles.badge} ${classByKind[change.kind]}${className ? ` ${className}` : ''}`}
      title={`${ageLabel ? `${ageLabel}クラス: ` : ''}${formatMonthShort(change.previousMonth)}の${change.previous}人から${change.current}人`}
    >
      {ageLabel && <span className={styles.ages}>{ageLabel}</span>}
      {label}
    </span>
  );
}
