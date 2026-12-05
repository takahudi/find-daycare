import { useEffect, useState } from 'react';
import { buildShareUrl } from './shortlist';
import styles from './ShareUrlButton.module.css';

type CopyState = { kind: 'idle' } | { kind: 'copied' } | { kind: 'manual'; url: string };

const COPIED_FEEDBACK_MS = 2000;

export function ShareUrlButton({ ids, ages, className }: { ids: readonly string[]; ages: readonly number[]; className: string }) {
  const [copy, setCopy] = useState<CopyState>({ kind: 'idle' });
  useEffect(() => {
    if (copy.kind !== 'copied') return undefined;
    const timer = setTimeout(() => setCopy({ kind: 'idle' }), COPIED_FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [copy]);

  const share = async () => {
    const url = buildShareUrl(window.location.href, ids, ages);
    try {
      await navigator.clipboard.writeText(url);
      setCopy({ kind: 'copied' });
    } catch {
      setCopy({ kind: 'manual', url });
    }
  };

  return (
    <>
      <button type="button" className={className} onClick={() => void share()}>
        {copy.kind === 'copied' ? 'コピーしました' : '共有URLをコピー'}
      </button>
      <span className="visually-hidden" role="status">
        {copy.kind === 'copied' ? '共有URLをコピーしました' : ''}
      </span>
      {copy.kind === 'manual' && (
        <label className={styles.manual}>
          <span>このURLをコピーして共有してください</span>
          <input
            type="text"
            readOnly
            value={copy.url}
            className={styles.manualInput}
            ref={(input) => input?.select()}
            onFocus={(e) => e.target.select()}
          />
        </label>
      )}
    </>
  );
}
