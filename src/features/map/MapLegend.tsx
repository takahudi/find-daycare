import { useId, useState, type Ref } from 'react';
import { useTheme, type Theme } from '../../app/theme';
import { LICENSING_LABELS } from '../../lib/facility-labels';
import { usePopoverDismiss } from '../filters/usePopoverDismiss';
import { facilityFace, HOME_FACE } from './pin-face';
import { PinSwatch } from './PinSwatch';
import styles from './MapLegend.module.css';

const ENTRIES = [
  { face: facilityFace({ licensing: 'licensed' }, 2, false), label: '空きあり（人数）' },
  { face: facilityFace({ licensing: 'licensed' }, 0, false), label: '空きなし' },
  { face: facilityFace({ licensing: 'unlicensed' }, 1, false), label: LICENSING_LABELS.unlicensed },
] as const;

function LegendEntries({ hasHome, theme }: { hasHome: boolean; theme: Theme }) {
  return (
    <>
      {ENTRIES.map(({ face, label }) => (
        <span key={label}>
          <PinSwatch face={face} theme={theme} /> {label}
        </span>
      ))}
      {hasHome && (
        <span>
          <PinSwatch face={HOME_FACE} theme={theme} /> 自宅
        </span>
      )}
    </>
  );
}

function MobileLegend({ hasHome, theme }: { hasHome: boolean; theme: Theme }) {
  const [open, setOpen] = useState(false);
  const { containerRef, triggerRef } = usePopoverDismiss(open, () => setOpen(false));
  const panelId = useId();
  return (
    <div ref={containerRef} className={styles.mobileAnchor}>
      <button
        ref={triggerRef}
        type="button"
        className={styles.mobileToggle}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        <PinSwatch face={ENTRIES[0].face} theme={theme} />
        凡例
        <svg
          className={styles.chevron}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div id={panelId} className={styles.mobilePanel} role="group" aria-label="地図の凡例">
          <LegendEntries hasHome={hasHome} theme={theme} />
        </div>
      )}
    </div>
  );
}

export function MapLegend({ hasHome, isMobile, ref }: { hasHome: boolean; isMobile: boolean; ref?: Ref<HTMLDivElement> }) {
  const { theme } = useTheme();
  if (isMobile) return <MobileLegend hasHome={hasHome} theme={theme} />;
  return (
    <div ref={ref} className={styles.legend} role="group" aria-label="地図の凡例">
      <LegendEntries hasHome={hasHome} theme={theme} />
    </div>
  );
}
