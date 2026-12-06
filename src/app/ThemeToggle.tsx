import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useTheme, type ThemePreference } from './theme';
import { usePopoverDismiss } from './usePopoverDismiss';
import styles from './ThemeToggle.module.css';

const LABEL = 'テーマを切り替え';

function Icon({ children, className }: { children: ReactNode; className: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const MOON = <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />;
const SUN = (
  <>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2" />
    <path d="M12 20v2" />
    <path d="m4.93 4.93 1.41 1.41" />
    <path d="m17.66 17.66 1.41 1.41" />
    <path d="M2 12h2" />
    <path d="M20 12h2" />
    <path d="m6.34 17.66-1.41 1.41" />
    <path d="m19.07 4.93-1.41 1.41" />
  </>
);
const MONITOR = (
  <>
    <rect x="2" y="3" width="20" height="14" rx="2" />
    <path d="M8 21h8" />
    <path d="M12 17v4" />
  </>
);

const THEME_OPTIONS: readonly { value: ThemePreference; label: string; icon: ReactNode }[] = [
  { value: 'dark', label: 'ダーク', icon: MOON },
  { value: 'light', label: 'ライト', icon: SUN },
  { value: 'system', label: 'システム', icon: MONITOR },
];

// 開いたら現在の選択肢へフォーカスを移す。参照が変わらないようモジュールに置く。
function focusCheckedItem(menu: HTMLDivElement | null) {
  menu?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
}

export function ThemeToggle() {
  const { theme, preference, setThemePreference } = useTheme();
  const [open, setOpen] = useState(false);
  const { containerRef, triggerRef } = usePopoverDismiss(open, () => setOpen(false));
  const menuId = useId();

  const select = (value: ThemePreference) => {
    setThemePreference(value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Tab') {
      setOpen(false);
      return;
    }
    const list = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')];
    const current = list.findIndex((item) => item === document.activeElement);
    const target = {
      ArrowDown: list[(current + 1) % list.length],
      ArrowUp: list[(current - 1 + list.length) % list.length],
      Home: list[0],
      End: list.at(-1),
    }[event.key];
    if (!target) return;
    event.preventDefault();
    target.focus();
  };

  return (
    <div ref={containerRef} className={styles.anchor}>
      <button
        ref={triggerRef}
        type="button"
        className={styles.button}
        aria-label={LABEL}
        title={LABEL}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        <Icon className={styles.icon}>{theme === 'dark' ? MOON : SUN}</Icon>
      </button>
      {open && (
        <div
          ref={focusCheckedItem}
          id={menuId}
          className={styles.menu}
          role="menu"
          aria-label="テーマ"
          tabIndex={-1}
          onKeyDown={onMenuKeyDown}
        >
          {THEME_OPTIONS.map((option) => {
            const selected = option.value === preference;
            return (
              <button
                key={option.value}
                type="button"
                className={styles.item}
                role="menuitemradio"
                aria-checked={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => select(option.value)}
              >
                <Icon className={styles.itemIcon}>{option.icon}</Icon>
                <span className={styles.itemLabel}>{option.label}</span>
                {selected && (
                  <Icon className={styles.check}>
                    <path d="M20 6 9 17l-5-5" />
                  </Icon>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
