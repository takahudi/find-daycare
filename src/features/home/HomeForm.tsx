import { useEffect, useId, useRef, useState, type MouseEvent } from 'react';
import type { Home } from '../../schema';
import { usePopoverDismiss } from '../filters/usePopoverDismiss';
import { formatHomeLabel } from './home-label';
import { StationPicker } from './StationPicker';
import type { StationPreset } from './stations';
import { useHomeSearch, type HomeChoice } from './useHome';
import styles from './HomeForm.module.css';

type HomePanelMode = 'closed' | 'address' | 'stations';

interface Props {
  home: Home | null;
  wardNames: string[];
  setHome: (home: Home | null) => void;
  clearHome: () => void;
  onHomeChosen: (source: HomeChoice) => void;
}

export function HomeForm({ home, wardNames, setHome, clearHome, onHomeChosen }: Props) {
  const { address, setAddress, searching, error, search, selectStation, locateMe } = useHomeSearch(wardNames, setHome);
  const [mode, setMode] = useState<HomePanelMode>('closed');
  const inputRef = useRef<HTMLInputElement>(null);
  const stationPanelId = useId();
  const { containerRef, triggerRef } = usePopoverDismiss(mode === 'stations', () => setMode('closed'));

  useEffect(() => {
    if (mode === 'address') inputRef.current?.focus();
  }, [mode]);

  const handleHomeChosen = (source: HomeChoice) => {
    setMode('closed');
    onHomeChosen(source);
  };

  const handleClearHome = () => {
    setMode('closed');
    clearHome();
  };

  const toggleStations = (event: MouseEvent<HTMLButtonElement>) => {
    triggerRef.current = event.currentTarget;
    setMode((current) => (current === 'stations' ? 'closed' : 'stations'));
  };

  const stationsButton = (className: string) => (
    <button
      type="button"
      className={className}
      aria-expanded={mode === 'stations'}
      aria-controls={stationPanelId}
      onClick={toggleStations}
    >
      駅から
    </button>
  );

  const stationPanel = mode === 'stations' && (
    <StationPicker id={stationPanelId} onSelect={(station: StationPreset) => selectStation(station, handleHomeChosen)} />
  );

  const displayLabel = home ? formatHomeLabel(home.label) : '';

  if (home && mode !== 'address') {
    return (
      <div ref={containerRef} className={styles.root}>
        <div className={styles.homeBar}>
          <output className={styles.status}>
            <span aria-hidden="true">🏠</span>{' '}
            <strong className={styles.homeLabel} title={home.label}>
              {displayLabel}
            </strong>
            <span className={styles.statusSuffix}> からの直線距離</span>
          </output>
          <div className={styles.homeActions}>
            {stationsButton('link-button')}
            <button type="button" className="link-button" onClick={() => setMode('address')}>
              変更
            </button>
            <button type="button" className="link-button" onClick={handleClearHome}>
              解除
            </button>
          </div>
        </div>
        {stationPanel}
      </div>
    );
  }

  const collapsed = !home && mode !== 'address';

  return (
    <div ref={containerRef} className={styles.root}>
      {collapsed && (
        <div className={styles.compactBar}>
          <button type="button" className={styles.expandTrigger} onClick={() => setMode('address')}>
            <span aria-hidden="true">🏠</span>
            <span className={styles.expandText}>自宅を設定して距離順に表示</span>
          </button>
          {stationsButton(styles.ghost)}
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
          placeholder="住所・駅名（例：中之島1-3、梅田）"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          onFocus={() => {
            if (mode === 'stations') setMode('address');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && mode === 'address') setMode('closed');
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
        {!home && stationsButton(`${styles.ghost} ${styles.formStationsTrigger}`)}
        <button type="button" className={styles.ghost} onClick={() => locateMe(handleHomeChosen)}>
          現在地
        </button>
      </form>
      {stationPanel}
      {(error || mode === 'address') && (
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
          {mode === 'address' && (
            <button type="button" className={`link-button ${styles.cancel}`} onClick={() => setMode('closed')}>
              キャンセル
            </button>
          )}
        </div>
      )}
    </div>
  );
}
