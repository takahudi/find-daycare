import { useId } from 'react';
import {
  CLOSE_TIME_FILTERS,
  CLOSE_TIME_FILTER_DEFINITIONS,
  OPEN_HOURS_FLAGS,
  OPEN_HOURS_FLAG_DEFINITIONS,
  SERVICE_FILTERS,
  SERVICE_FILTER_DEFINITIONS,
  type CloseTimeFilter,
  type OpenHoursFlag,
  type ServiceFilter,
} from '../../lib/facility-filters';
import { usePopoverDismiss } from './usePopoverDismiss';
import styles from './Filters.module.css';

interface Props {
  closeTime: CloseTimeFilter | null;
  hoursFlags: OpenHoursFlag[];
  services: ServiceFilter[];
  open: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  onSelectCloseTime: (closeTime: CloseTimeFilter) => void;
  onToggleHoursFlag: (flag: OpenHoursFlag) => void;
  onToggleService: (service: ServiceFilter) => void;
  onClearAll: () => void;
}

export function DetailFilter({
  closeTime,
  hoursFlags,
  services,
  open,
  onToggleOpen,
  onClose,
  onSelectCloseTime,
  onToggleHoursFlag,
  onToggleService,
  onClearAll,
}: Props) {
  const { containerRef, triggerRef } = usePopoverDismiss(open, onClose);
  const panelId = useId();
  const hoursHeadingId = useId();
  const servicesHeadingId = useId();

  const selectedLabels = [
    ...(closeTime ? [CLOSE_TIME_FILTER_DEFINITIONS[closeTime].label] : []),
    ...hoursFlags.map((flag) => OPEN_HOURS_FLAG_DEFINITIONS[flag].label),
    ...services.map((service) => SERVICE_FILTER_DEFINITIONS[service].label),
  ];
  const count = selectedLabels.length;
  const summary = count === 0 ? '指定なし' : count === 1 ? selectedLabels[0] : `${count}件`;

  const chip = (selected: boolean, label: string, onClick: () => void) => (
    <button
      key={label}
      type="button"
      className={`${styles.chip}${selected ? ` ${styles.on}` : ''}`}
      aria-pressed={selected}
      onClick={onClick}
    >
      {label}
    </button>
  );

  return (
    <div ref={containerRef} className={styles.popoverAnchor}>
      <button
        ref={triggerRef}
        type="button"
        className={`${styles.chip} ${styles.dropdownTrigger}${count > 0 ? ` ${styles.on}` : ''}`}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggleOpen}
      >
        <span className={styles.triggerPrefix}>条件</span> <span>{summary}</span>
        <span className={styles.caret} aria-hidden="true" />
      </button>
      <div
        id={panelId}
        className={`${styles.popoverPanel} ${styles.detailPanel}${open ? '' : ` ${styles.popoverPanelClosed}`}`}
        aria-hidden={!open || undefined}
        inert={!open}
      >
        <div className={styles.panelActions}>
          <span className={styles.panelCount}>{count}件の条件を選択中</span>
          <div className={styles.panelActionButtons}>
            <button type="button" className={styles.panelAction} disabled={count === 0} onClick={onClearAll}>
              条件をクリア
            </button>
          </div>
        </div>
        <div className={styles.panelSection} role="group" aria-labelledby={hoursHeadingId}>
          <span id={hoursHeadingId} className={styles.panelSectionTitle}>
            開園時間
          </span>
          <div className={styles.panelList}>
            {CLOSE_TIME_FILTERS.map((value) =>
              chip(closeTime === value, CLOSE_TIME_FILTER_DEFINITIONS[value].label, () => onSelectCloseTime(value)),
            )}
          </div>
          <div className={styles.panelList}>
            {OPEN_HOURS_FLAGS.map((flag) =>
              chip(hoursFlags.includes(flag), OPEN_HOURS_FLAG_DEFINITIONS[flag].label, () => onToggleHoursFlag(flag)),
            )}
          </div>
        </div>
        <div className={styles.panelSection} role="group" aria-labelledby={servicesHeadingId}>
          <span id={servicesHeadingId} className={styles.panelSectionTitle}>
            特別保育
          </span>
          <div className={styles.panelList}>
            {SERVICE_FILTERS.map((service) =>
              chip(services.includes(service), SERVICE_FILTER_DEFINITIONS[service].label, () => onToggleService(service)),
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
