import { useEffect, useState, type RefObject } from 'react';
import { cancelScrollToFacility } from '../features/facilities/scroll-to-facility';
import styles from './ScrollToTopButton.module.css';

const WINDOW_SCROLL_THRESHOLD = 100;
const LIST_SCROLL_THRESHOLD = 200;

type ButtonMode = 'hidden' | 'expand-map' | 'collapse-map' | 'scroll-top';

interface Props {
  listRef: RefObject<HTMLElement | null>;
  mapPaneRef: RefObject<HTMLElement | null>;
  canExpandMap: boolean;
}

function readMode(list: HTMLElement | null, mapPane: HTMLElement | null, canExpandMap: boolean): ButtonMode {
  if (window.scrollY >= WINDOW_SCROLL_THRESHOLD) return canExpandMap ? 'collapse-map' : 'scroll-top';
  if (list !== null && list.scrollTop >= LIST_SCROLL_THRESHOLD) return 'scroll-top';
  if (canExpandMap && mapPane !== null && mapPane.getBoundingClientRect().top > 1) return 'expand-map';
  return 'hidden';
}

export function ScrollToTopButton({ listRef, mapPaneRef, canExpandMap }: Props) {
  const [mode, setMode] = useState<ButtonMode>('hidden');

  useEffect(() => {
    const list = listRef.current;
    const sync = () => setMode(readMode(list, mapPaneRef.current, canExpandMap));

    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(document.documentElement);
    window.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    list?.addEventListener('scroll', sync, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
      list?.removeEventListener('scroll', sync);
    };
  }, [listRef, mapPaneRef, canExpandMap]);

  if (mode === 'hidden') return null;

  // Chrome Android では content-visibility: auto を含む長い一覧に対する behavior: 'smooth' が
  // 初回のみコンポジタ準備で大きく遅延することがあるため、どちらも即時スクロールで確実に応答させる。
  const scrollToTop = () => {
    cancelScrollToFacility();
    if (window.scrollY > 0) window.scrollTo(0, 0);
    const list = listRef.current;
    if (list && list.scrollTop > 0) list.scrollTo(0, 0);
    setMode(readMode(list, mapPaneRef.current, canExpandMap));
  };

  const expandMap = () => {
    const mapPane = mapPaneRef.current;
    const targetY = mapPane
      ? Math.max(0, Math.round(mapPane.getBoundingClientRect().top + window.scrollY))
      : Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    window.scrollTo(0, targetY);
    setMode(readMode(listRef.current, mapPane, canExpandMap));
  };

  const label = mode === 'expand-map' ? '地図を広げる' : '先頭に戻る';
  return (
    <button
      type="button"
      className={styles.button}
      aria-label={label}
      title={label}
      onClick={mode === 'expand-map' ? expandMap : scrollToTop}
    >
      <svg
        className={styles.icon}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {mode === 'expand-map' ? (
          <>
            <path d="M15 3h6v6" />
            <path d="m21 3-7 7" />
            <path d="M9 21H3v-6" />
            <path d="m3 21 7-7" />
          </>
        ) : mode === 'collapse-map' ? (
          <>
            <path d="M4 14h6v6" />
            <path d="m3 21 7-7" />
            <path d="M20 10h-6V4" />
            <path d="m14 10 7-7" />
          </>
        ) : (
          <>
            <path d="M12 19V5" />
            <path d="m5 12 7-7 7 7" />
          </>
        )}
      </svg>
    </button>
  );
}
