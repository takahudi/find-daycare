import { useEffect, useId, useRef, useState } from 'react';
import { FEATURED_STATIONS, filterStations, type StationPreset } from './stations';
import styles from './HomeForm.module.css';

interface Props {
  id: string;
  onSelect: (station: StationPreset) => void;
}

export function StationPicker({ id, onSelect }: Props) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const featuredLabelId = useId();
  const stations = filterStations(query);
  const filtering = query.trim() !== '';

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  return (
    <div id={id} className={styles.stationPanel} role="group" aria-label="駅を選んで距離順に表示">
      <input
        ref={inputRef}
        type="search"
        className={styles.stationFilter}
        aria-label="駅名・路線名で絞り込み"
        placeholder="駅名・路線名で検索（例：梅田、御堂筋線）"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        autoComplete="off"
      />
      {!filtering && (
        <div role="group" aria-labelledby={featuredLabelId} className={styles.featured}>
          <p id={featuredLabelId} className={styles.stationHeading}>
            主要駅
          </p>
          <div className={styles.chips}>
            {FEATURED_STATIONS.map((station) => (
              <button key={station.id} type="button" className={styles.chip} onClick={() => onSelect(station)}>
                {station.name}
              </button>
            ))}
          </div>
        </div>
      )}
      {stations.length > 0 ? (
        <ul className={styles.stationList} aria-label={filtering ? '該当する駅' : 'すべての駅'}>
          {stations.map((station) => (
            <li key={station.id}>
              <button type="button" className={styles.stationOption} onClick={() => onSelect(station)}>
                <span className={styles.stationName}>{station.name}駅</span>{' '}
                <span className={styles.stationMeta}>
                  {station.ward}・{station.lines.join('・')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.stationEmpty}>該当する駅が見つかりません</p>
      )}
    </div>
  );
}
