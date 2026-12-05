import styles from './ShortlistToggle.module.css';

interface Props {
  name: string;
  shortlisted: boolean;
  showText?: boolean;
  onToggle: () => void;
}

export function ShortlistToggle({ name, shortlisted, showText, onToggle }: Props) {
  return (
    <button
      type="button"
      className={`${styles.toggle}${shortlisted ? ` ${styles.on}` : ''}${showText ? ` ${styles.withText}` : ''}`}
      aria-pressed={shortlisted}
      aria-label={shortlisted ? `${name}を候補から外す` : `${name}を候補に追加`}
      title={shortlisted ? '候補から外す' : '候補に追加'}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
    >
      <span className={styles.star} aria-hidden="true">
        {shortlisted ? '★' : '☆'}
      </span>
      {showText && <span aria-hidden="true">{shortlisted ? '候補に追加済み' : '候補に追加'}</span>}
    </button>
  );
}
