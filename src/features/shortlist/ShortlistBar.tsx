import { useEffect, useId, useRef, useState } from 'react';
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
  const clearRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const restoreClearFocus = useRef(false);
  const confirmLabelId = useId();
  const [confirmingClear, setConfirmingClear] = useState(false);
  const { mode, isShortlistView, limitNotice } = shortlist;
  if (confirmingClear && (!isShortlistView || mode.kind !== 'local')) setConfirmingClear(false);

  useEffect(() => {
    if (confirmingClear) {
      cancelRef.current?.focus();
    } else if (restoreClearFocus.current) {
      restoreClearFocus.current = false;
      clearRef.current?.focus();
    }
  }, [confirmingClear]);

  const openCompare = () => dialogRef.current?.showModal();
  const cancelClear = () => {
    restoreClearFocus.current = true;
    setConfirmingClear(false);
  };
  const confirmClear = () => {
    setConfirmingClear(false);
    shortlist.clear();
  };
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
          <div className={styles.header}>
            <p className={styles.title}>
              {mode.kind === 'shared'
                ? `共有された候補リスト（${mode.ids.length}件）を表示中`
                : `候補リスト（${mode.ids.length} / ${MAX_SHORTLIST}件）`}
            </p>
            {confirmingClear ? (
              <div className={styles.headerActions} role="group" aria-labelledby={confirmLabelId}>
                <span id={confirmLabelId} className={styles.confirmPrompt}>
                  すべて解除しますか？
                </span>
                <button type="button" className={`${styles.textAction} ${styles.danger}`} onClick={confirmClear}>
                  解除する
                </button>
                <button ref={cancelRef} type="button" className={styles.textAction} onClick={cancelClear}>
                  キャンセル
                </button>
              </div>
            ) : (
              <div className={styles.headerActions}>
                {mode.kind === 'shared' ? (
                  <button type="button" className={styles.textAction} onClick={shortlist.exitShared}>
                    すべての施設を見る
                  </button>
                ) : (
                  <>
                    <button
                      ref={clearRef}
                      type="button"
                      className={`${styles.textAction} ${styles.dangerHover}`}
                      onClick={() => setConfirmingClear(true)}
                    >
                      すべて解除
                    </button>
                    <button type="button" className={styles.textAction} onClick={() => shortlist.setActive(false)}>
                      全施設に戻る
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
          <div className={styles.actions}>
            <button type="button" className={`${styles.action} ${styles.primary}`} onClick={openCompare}>
              比較表で見る
            </button>
            {mode.kind === 'shared' ? (
              <button type="button" className={styles.action} onClick={shortlist.importShared}>
                自分の候補に保存
              </button>
            ) : (
              <ShareUrlButton ids={mode.ids} ages={ages} className={styles.action} />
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
