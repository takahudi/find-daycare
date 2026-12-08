import { startTransition, useEffect, useId, useState, type RefObject } from 'react';
import * as v from 'valibot';
import type { Facility } from '../../schema';
import { SORT_KEYS, type SortKey } from '../../lib/list-facilities';
import { scheduleTask } from '../../lib/schedule-task';
import { AGE_LABELS } from '../../lib/vacancy';
import { FacilityCard } from './FacilityCard';
import { CARD_CHUNK_SIZE, EAGER_CARD_COUNT, cardWindowLimit, nextCardLimit } from './card-window';
import styles from './FacilityList.module.css';

const SortKeySchema = v.picklist(SORT_KEYS);

interface Props {
  facilities: Facility[];
  distanceOf: (facility: Facility) => number | null;
  vacancyOf: (facility: Facility) => number;
  vacancyExpiredOf: (facility: Facility) => boolean;
  /** 施設の区の入所月（YYYY-MM） */
  currentMonthOf: (facility: Facility) => string;
  ages: number[];
  hasHome: boolean;
  sort: SortKey;
  onSortChange: (sort: SortKey) => void;
  showRank: boolean;
  selectedId: string | null;
  pinnedId?: string | null;
  pinnedRef?: RefObject<HTMLElement | null>;
  onSelect: (id: string) => void;
  onShowOnMap: (id: string) => void;
  isShortlisted: (id: string) => boolean;
  onToggleShortlist: (id: string) => void;
  onJumpToPinned?: (id: string) => void;
  onDismissPinned?: () => void;
}

export function FacilityList({
  facilities,
  distanceOf,
  vacancyOf,
  vacancyExpiredOf,
  currentMonthOf,
  ages,
  hasHome,
  sort,
  onSortChange,
  showRank,
  selectedId,
  pinnedId,
  pinnedRef,
  onSelect,
  onShowOnMap,
  isShortlisted,
  onToggleShortlist,
  onJumpToPinned,
  onDismissPinned,
}: Props) {
  const pinnedLabelId = useId();
  const [previousFacilities, setPreviousFacilities] = useState(facilities);
  const [renderedCount, setRenderedCount] = useState(() => cardWindowLimit(facilities.length));
  const selectedIndex = selectedId ? facilities.findIndex((facility) => facility.id === selectedId) : -1;
  const limit = cardWindowLimit(facilities.length, facilities !== previousFacilities ? undefined : renderedCount, selectedIndex);
  if (facilities !== previousFacilities) {
    setPreviousFacilities(facilities);
    setRenderedCount(limit);
  } else if (limit !== renderedCount) {
    setRenderedCount(limit);
  }
  useEffect(() => {
    if (limit >= facilities.length) return undefined;
    return scheduleTask(() => {
      startTransition(() => setRenderedCount((count) => nextCardLimit(count, facilities.length)));
    });
  }, [facilities.length, limit]);
  const openCount = facilities.filter((f) => vacancyOf(f) > 0).length;
  const pinnedIndex = pinnedId ? facilities.findIndex((f) => f.id === pinnedId) : -1;
  const pinnedFacility = pinnedIndex >= 0 ? facilities[pinnedIndex] : null;
  const deferredStarts: number[] = [];
  for (let start = EAGER_CARD_COUNT; start < limit; start += CARD_CHUNK_SIZE) {
    deferredStarts.push(start);
  }

  return (
    <>
      <div className={styles.listHeader}>
        <p className={styles.count}>
          {facilities.length}件中 <strong className={openCount === 0 ? styles.countZero : undefined}>{openCount}件</strong>
          に空きあり{ages.length > 0 && `（${ages.map((a) => AGE_LABELS[a]).join('・')}クラス）`}
        </p>
        <label className={styles.sort}>
          <span className="visually-hidden">並び順</span>
          <select
            value={sort}
            onChange={(e) => {
              const value = e.target.value;
              if (v.is(SortKeySchema, value)) onSortChange(value);
            }}
          >
            <option value="distance" disabled={!hasHome}>
              自宅から近い順{hasHome ? '' : '（住所を入力）'}
            </option>
            <option value="vacancy">空きが多い順</option>
            <option value="name">名前順</option>
          </select>
        </label>
      </div>
      {pinnedFacility && (
        <section ref={pinnedRef} className={styles.pinned} aria-labelledby={pinnedLabelId}>
          <div className={styles.pinnedHeader}>
            <p id={pinnedLabelId} className={styles.pinnedLabel}>
              地図で選択中の施設
            </p>
            <div className={styles.pinnedActions}>
              {pinnedIndex > 0 && onJumpToPinned && (
                <button type="button" className={styles.pinnedAction} onClick={() => onJumpToPinned(pinnedFacility.id)}>
                  一覧の位置へ移動
                </button>
              )}
              {onDismissPinned && (
                <button type="button" className={`${styles.pinnedAction} ${styles.pinnedDismiss}`} onClick={onDismissPinned}>
                  閉じる
                </button>
              )}
            </div>
          </div>
          <FacilityCard
            facility={pinnedFacility}
            vacancyExpired={vacancyExpiredOf(pinnedFacility)}
            ages={ages}
            currentMonth={currentMonthOf(pinnedFacility)}
            rank={showRank ? pinnedIndex + 1 : null}
            distance={distanceOf(pinnedFacility)}
            selected={pinnedFacility.id === selectedId}
            shortlisted={isShortlisted(pinnedFacility.id)}
            onSelect={onSelect}
            onShowOnMap={onShowOnMap}
            onToggleShortlist={onToggleShortlist}
          />
        </section>
      )}
      <div className={styles.cards}>
        {facilities.length === 0 ? (
          <p className={styles.empty}>条件に合う施設がありません。絞り込みを変更してください。</p>
        ) : (
          <>
            <div className={styles.cardGroup}>
              {facilities.slice(0, EAGER_CARD_COUNT).map((f, i) => {
                if (f.id === pinnedFacility?.id) return null;
                return (
                  <FacilityCard
                    key={f.id}
                    facility={f}
                    vacancyExpired={vacancyExpiredOf(f)}
                    ages={ages}
                    currentMonth={currentMonthOf(f)}
                    rank={showRank ? i + 1 : null}
                    distance={distanceOf(f)}
                    selected={f.id === selectedId}
                    shortlisted={isShortlisted(f.id)}
                    onSelect={onSelect}
                    onShowOnMap={onShowOnMap}
                    onToggleShortlist={onToggleShortlist}
                  />
                );
              })}
            </div>
            {deferredStarts.map((start) => (
              <div key={start} className={`${styles.cardGroup} ${styles.deferredGroup}`}>
                {facilities.slice(start, Math.min(start + CARD_CHUNK_SIZE, limit)).map((f, offset) => {
                  if (f.id === pinnedFacility?.id) return null;
                  return (
                    <FacilityCard
                      key={f.id}
                      facility={f}
                      vacancyExpired={vacancyExpiredOf(f)}
                      ages={ages}
                      currentMonth={currentMonthOf(f)}
                      rank={showRank ? start + offset + 1 : null}
                      distance={distanceOf(f)}
                      selected={f.id === selectedId}
                      shortlisted={isShortlisted(f.id)}
                      onSelect={onSelect}
                      onShowOnMap={onShowOnMap}
                      onToggleShortlist={onToggleShortlist}
                    />
                  );
                })}
              </div>
            ))}
          </>
        )}
      </div>
    </>
  );
}
