import { useEffect, useRef, useState } from 'react';
import type { Home } from '../../schema';
import { formatHomeLabel } from './home-label';
import { useHomeSearch, type HomeChoice } from './useHome';
import styles from './HomeForm.module.css';

interface Props {
  home: Home | null;
  wardNames: string[];
  setHome: (home: Home | null) => void;
  clearHome: () => void;
  onHomeChosen: (source: HomeChoice) => void;
}

export function HomeForm({ home, wardNames, setHome, clearHome, onHomeChosen }: Props) {
  const { address, setAddress, searching, error, search, locateMe } = useHomeSearch(wardNames, setHome);
  const [formOpen, setFormOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (formOpen) inputRef.current?.focus();
  }, [formOpen]);

  const handleHomeChosen = (source: HomeChoice) => {
    setFormOpen(false);
    onHomeChosen(source);
  };

  const handleClearHome = () => {
    setFormOpen(false);
    clearHome();
  };

  const displayLabel = home ? formatHomeLabel(home.label) : '';

  if (home && !formOpen) {
    return (
      <div className={styles.root}>
        <div className={styles.homeBar}>
          <output className={styles.status}>
            <span aria-hidden="true">🏠</span>{' '}
            <strong className={styles.homeLabel} title={home.label}>
              {displayLabel}
            </strong>
            <span className={styles.statusSuffix}> からの直線距離</span>
          </output>
          <div className={styles.homeActions}>
            <button type="button" className="link-button" onClick={() => setFormOpen(true)}>
              変更
            </button>
            <button type="button" className="link-button" onClick={handleClearHome}>
              解除
            </button>
          </div>
        </div>
      </div>
    );
  }

  const collapsed = !home && !formOpen;

  return (
    <div className={styles.root}>
      {collapsed && (
        <div className={styles.compactBar}>
          <button type="button" className={styles.expandTrigger} onClick={() => setFormOpen(true)}>
            <span aria-hidden="true">🏠</span>
            <span className={styles.expandText}>自宅を設定して距離順に表示</span>
          </button>
          <button type="button" className={styles.ghost} onClick={() => locateMe(handleHomeChosen)}>
            現在地
          </button>
        </div>
      )}
      <form
        className={collapsed ? `${styles.search} ${styles.searchCollapsedMobile}` : styles.search}
        onSubmit={(e) => {
          e.preventDefault();
          search(handleHomeChosen);
        }}
      >
        <label htmlFor="address" className="visually-hidden">
          自宅の住所
        </label>
        <input
          ref={inputRef}
          id="address"
          type="search"
          placeholder="自宅の住所（例：中之島1-3）"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && formOpen) setFormOpen(false);
          }}
          autoComplete="street-address"
        />
        <button type="submit" className={styles.submit} disabled={searching} title={searching ? '検索中…' : '近い順に並べる'}>
          <svg
            className={styles.submitIcon}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <span className={styles.submitText}>{searching ? '検索中…' : '近い順に並べる'}</span>
        </button>
        <button type="button" className={styles.ghost} onClick={() => locateMe(handleHomeChosen)}>
          現在地
        </button>
      </form>
      {(error || formOpen) && (
        <div className={styles.editMeta}>
          {error ? (
            <output className={`${styles.status} ${styles.error}`}>{error}</output>
          ) : (
            home && (
              <output className={styles.status}>
                <span aria-hidden="true">🏠</span>{' '}
                <strong className={styles.homeLabel} title={home.label}>
                  {displayLabel}
                </strong>
                <span className={styles.statusSuffix}> からの直線距離</span>
              </output>
            )
          )}
          {formOpen && (
            <button type="button" className={`link-button ${styles.cancel}`} onClick={() => setFormOpen(false)}>
              キャンセル
            </button>
          )}
        </div>
      )}
    </div>
  );
}
