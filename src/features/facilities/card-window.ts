// 先頭付近は先頭へのスクロール復帰で直ちに画面内へ入るため、content-visibility: auto の外に出す。
export const EAGER_CARD_COUNT = 6;
// 1・2・3・4列の公倍数で区切り、カード単位の content-visibility: auto が増やす交差判定コストを抑える。
export const CARD_CHUNK_SIZE = 12;
const INITIAL_CARD_COUNT = EAGER_CARD_COUNT + CARD_CHUNK_SIZE;

export function cardWindowLimit(total: number, renderedCount = INITIAL_CARD_COUNT, selectedIndex = -1): number {
  const selectedLimit = EAGER_CARD_COUNT + Math.ceil((selectedIndex + 1 - EAGER_CARD_COUNT) / CARD_CHUNK_SIZE) * CARD_CHUNK_SIZE;
  return Math.min(total, Math.max(renderedCount, selectedLimit));
}

export function nextCardLimit(renderedCount: number, total: number): number {
  return Math.min(total, renderedCount + CARD_CHUNK_SIZE * 8);
}
