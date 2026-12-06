import { useState } from 'react';
import type { Ward } from '../../schema';
import { AGE_LABELS, AGES } from '../../lib/vacancy';
import type { Shortlist } from '../shortlist/useShortlist';
import type { useFilters } from './useFilters';
import { DetailFilter } from './DetailFilter';
import { FacilityTypeFilter } from './FacilityTypeFilter';
import { WardFilter } from './WardFilter';
import styles from './Filters.module.css';

interface Props {
  wards: Ward[];
  state: ReturnType<typeof useFilters>;
  shortlist: Shortlist;
  /** 前月の記録がある施設があるときだけ「新規空きのみ」を出す */
  hasVacancyHistory: boolean;
}

export function Filters({ wards, state, shortlist, hasVacancyHistory }: Props) {
  const {
    ages,
    wardIds,
    facilityTypes,
    onlyOpen,
    onlyNewlyOpen,
    toggleWard,
    selectAllWards,
    clearWards,
    toggleAge,
    toggleFacilityType,
    selectAllFacilityTypes,
    clearFacilityTypes,
    setOnlyOpen,
    setOnlyNewlyOpen,
    query,
    closeTime,
    hoursFlags,
    services,
    setQueryText,
    setCloseTime,
    toggleHoursFlag,
    toggleService,
    clearDetailFilters,
  } = state;
  const [openPanel, setOpenPanel] = useState<'ward' | 'type' | 'detail' | null>(null);

  return (
    <section className={styles.filters} aria-label="絞り込み">
      <div className={styles.primaryRow}>
        <div className={styles.search}>
          <input
            type="search"
            className={styles.searchInput}
            aria-label="施設名で検索"
            placeholder="施設名で検索"
            value={query}
            onChange={(e) => setQueryText(e.target.value)}
          />
          {query && (
            <button
              type="button"
              className={styles.searchClear}
              aria-label="施設名の検索をクリア"
              onClick={() => setQueryText('')}
            >
              <span aria-hidden="true">×</span>
            </button>
          )}
        </div>
        {wards.length > 1 && (
          <WardFilter
            wards={wards}
            wardIds={wardIds}
            open={openPanel === 'ward'}
            onToggleOpen={() => setOpenPanel((current) => (current === 'ward' ? null : 'ward'))}
            onClose={() => setOpenPanel((current) => (current === 'ward' ? null : current))}
            onToggle={toggleWard}
            onSelectAll={selectAllWards}
            onClearAll={clearWards}
          />
        )}
        <FacilityTypeFilter
          facilityTypes={facilityTypes}
          open={openPanel === 'type'}
          onToggleOpen={() => setOpenPanel((current) => (current === 'type' ? null : 'type'))}
          onClose={() => setOpenPanel((current) => (current === 'type' ? null : current))}
          onToggle={toggleFacilityType}
          onSelectAll={selectAllFacilityTypes}
          onClearAll={clearFacilityTypes}
        />
        <DetailFilter
          closeTime={closeTime}
          hoursFlags={hoursFlags}
          services={services}
          open={openPanel === 'detail'}
          onToggleOpen={() => setOpenPanel((current) => (current === 'detail' ? null : 'detail'))}
          onClose={() => setOpenPanel((current) => (current === 'detail' ? null : current))}
          onSelectCloseTime={setCloseTime}
          onToggleHoursFlag={toggleHoursFlag}
          onToggleService={toggleService}
          onClearAll={clearDetailFilters}
        />
        <label className={`${styles.chip} ${styles.toggleChip}${onlyOpen ? ` ${styles.on}` : ''}`}>
          <input
            type="checkbox"
            className={styles.toggleInput}
            checked={onlyOpen}
            onChange={(e) => setOnlyOpen(e.target.checked)}
          />
          {onlyOpen && <CheckIcon />}
          空きありのみ
        </label>
        {hasVacancyHistory && (
          <label className={`${styles.chip} ${styles.toggleChip}${onlyNewlyOpen ? ` ${styles.on}` : ''}`}>
            <input
              type="checkbox"
              className={styles.toggleInput}
              checked={onlyNewlyOpen}
              onChange={(e) => setOnlyNewlyOpen(e.target.checked)}
            />
            {onlyNewlyOpen && <CheckIcon />}
            新規空きのみ
          </label>
        )}
        <ShortlistChip shortlist={shortlist} />
      </div>
      <div className={styles.group} role="group" aria-labelledby="filter-age">
        <span id="filter-age" className={styles.label}>
          年齢
        </span>
        {AGES.map((a) => (
          <button
            key={a}
            type="button"
            className={`${styles.chip}${ages.includes(a) ? ` ${styles.on}` : ''}`}
            aria-pressed={ages.includes(a)}
            onClick={() => toggleAge(a)}
          >
            {AGE_LABELS[a]}
          </button>
        ))}
      </div>
    </section>
  );
}

function CheckIcon() {
  return (
    <svg
      className={styles.checkIcon}
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2.5 6.5l2.5 2.5 4.5-5.5" />
    </svg>
  );
}

function ShortlistChip({ shortlist: { mode, setActive, exitShared } }: { shortlist: Shortlist }) {
  const checked = mode.kind === 'shared' || mode.active;
  const disabled = mode.kind === 'local' && mode.ids.length === 0;
  return (
    <label
      className={`${styles.chip} ${styles.toggleChip}${checked ? ` ${styles.on}` : ''}${disabled ? ` ${styles.disabled}` : ''}`}
    >
      <input
        type="checkbox"
        className={styles.toggleInput}
        checked={checked}
        disabled={disabled}
        onChange={(e) => (mode.kind === 'shared' ? exitShared() : setActive(e.target.checked))}
      />
      {mode.kind === 'shared' ? `共有候補 (${mode.ids.length})` : `★ 候補のみ (${mode.ids.length})`}
    </label>
  );
}
