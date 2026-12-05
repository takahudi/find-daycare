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
      <svg
        className={styles.star}
        viewBox="0 0 24 24"
        fill={shortlisted ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z" />
      </svg>
      {showText && <span aria-hidden="true">{shortlisted ? '候補に追加済み' : '候補に追加'}</span>}
    </button>
  );
}
