import { expect, type Page } from '@playwright/test';

/** Filters.module.css と揃えたモバイル幅。この幅以下では区・種別・条件などが「絞り込み」に畳まれる。 */
const MOBILE_MAX_WIDTH = 860;

export const filterDrawerToggle = (page: Page) =>
  page.getByRole('region', { name: '絞り込み' }).getByRole('button', { name: /^絞り込み/ });

/** モバイルでは「絞り込み」を開いて畳まれたコントロールを出す。デスクトップでは常に出ているので何もしない。 */
export async function expandFilters(page: Page) {
  if ((page.viewportSize()?.width ?? Infinity) > MOBILE_MAX_WIDTH) return;
  const toggle = filterDrawerToggle(page);
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
}
