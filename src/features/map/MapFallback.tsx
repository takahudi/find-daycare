import { MAP_FAILURE_COPY, type MapFailureReason } from './map-error';
import styles from './MapFallback.module.css';

interface Props {
  reason: MapFailureReason;
  overlay?: boolean;
  onRetry: () => void;
}

export function MapFallback({ reason, overlay, onRetry }: Props) {
  const copy = MAP_FAILURE_COPY[reason];
  return (
    <div className={overlay ? `${styles.fallback} ${styles.overlay}` : styles.fallback} data-map-fallback>
      <div className={styles.card}>
        <div role="alert">
          <p className={styles.title}>{copy.title}</p>
          <p className={styles.detail}>{copy.detail}</p>
        </div>
        <button type="button" className={styles.retry} onClick={onRetry}>
          {copy.actionLabel}
        </button>
      </div>
    </div>
  );
}
