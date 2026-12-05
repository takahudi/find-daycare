import { useRef } from 'react';
import type { Facility } from '../../schema';
import { MAX_SHORTLIST } from './shortlist';
import type { Shortlist } from './useShortlist';
import { ShareUrlButton } from './ShareUrlButton';
import { ShortlistCompareDialog } from './ShortlistCompareDialog';
import styles from './ShortlistBar.module.css';

interface Props {
  shortlist: Shortlist;
  facilities: Facility[];
  ages: number[];
  distanceOf: (facility: Facility) => number | null;
  vacancyExpiredOf: (facility: Facility) => boolean;
  onSelect: (id: string) => void;
}

export function ShortlistBar({ shortlist, facilities, ages, distanceOf, vacancyExpiredOf, onSelect }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { mode, isShortlistView, limitNotice } = shortlist;
  const openCompare = () => dialogRef.current?.showModal();
  if (!isShortlistView && !limitNotice) return null;

  return (
    <>
      {limitNotice && (
        <p className={styles.notice} role="status">
          候補リストは最大{MAX_SHORTLIST}件まで登録できます。
        </p>
      )}
      {isShortlistView && (
        <section className={styles.bar} aria-label="候補リスト">
          <p className={styles.title}>
            {mode.kind === 'shared'
              ? `共有された候補リスト（${mode.ids.length}件）を表示中`
              : `候補リスト（${mode.ids.length} / ${MAX_SHORTLIST}件）`}
          </p>
          <div className={styles.actions}>
            <button type="button" className={`${styles.action} ${styles.primary}`} onClick={openCompare}>
              比較表で見る
            </button>
            {mode.kind === 'shared' ? (
              <>
                <button type="button" className={styles.action} onClick={shortlist.importShared}>
                  自分の候補に保存
                </button>
                <button type="button" className={styles.action} onClick={shortlist.exitShared}>
                  すべての施設を見る
                </button>
              </>
            ) : (
              <>
                <ShareUrlButton ids={mode.ids} ages={ages} className={styles.action} />
                <button type="button" className={styles.action} onClick={shortlist.clear}>
                  すべて解除
                </button>
                <button type="button" className={styles.action} onClick={() => shortlist.setActive(false)}>
                  全施設に戻る
                </button>
              </>
            )}
          </div>
          <ShortlistCompareDialog
            ref={dialogRef}
            facilities={facilities}
            shareIds={mode.ids}
            ages={ages}
            distanceOf={distanceOf}
            vacancyExpiredOf={vacancyExpiredOf}
            onRemove={mode.kind === 'local' ? shortlist.remove : null}
            onSelect={(id) => {
              dialogRef.current?.close();
              onSelect(id);
            }}
          />
        </section>
      )}
    </>
  );
}
