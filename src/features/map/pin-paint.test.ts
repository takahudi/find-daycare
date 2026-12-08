import { afterEach, expect, it, vi } from 'vitest';
import { readPinTheme } from './pin-paint';

afterEach(() => {
  vi.unstubAllGlobals();
});

it('reuses root colors until the theme or forced-colors state changes', () => {
  const root = {};
  let forcedColors = false;
  const getStyle = vi.fn(() => ({ fontFamily: 'sans-serif', getPropertyValue: () => 'red' }));
  vi.stubGlobal('document', { documentElement: root });
  vi.stubGlobal('window', { matchMedia: () => ({ matches: forcedColors }) });
  vi.stubGlobal('getComputedStyle', getStyle);

  const light = readPinTheme('light');
  expect(readPinTheme('light')).toBe(light);
  expect(getStyle).toHaveBeenCalledExactlyOnceWith(root);
  const dark = readPinTheme('dark');
  expect(dark).not.toBe(light);
  expect(readPinTheme('dark')).toBe(dark);
  expect(getStyle).toHaveBeenCalledTimes(2);
  forcedColors = true;
  expect(readPinTheme('dark')).not.toBe(dark);
  expect(getStyle).toHaveBeenCalledTimes(3);
});
