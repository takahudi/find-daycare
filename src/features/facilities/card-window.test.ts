import { describe, expect, it } from 'vitest';
import { cardWindowLimit, nextCardLimit } from './card-window';

describe('card window', () => {
  it('starts with the first 18 cards and clamps short lists', () => {
    expect(cardWindowLimit(1109)).toBe(18);
    expect(cardWindowLimit(9)).toBe(9);
    expect(cardWindowLimit(0)).toBe(0);
  });

  it('expands to include a selection at the end of a complete chunk', () => {
    expect(cardWindowLimit(1109, 18, 17)).toBe(18);
    expect(cardWindowLimit(1109, 18, 18)).toBe(30);
    expect(cardWindowLimit(1109, 18, 29)).toBe(30);
    expect(cardWindowLimit(1109, 18, 30)).toBe(42);
    expect(cardWindowLimit(1109, 18, 1108)).toBe(1109);
  });

  it('keeps already rendered cards when selection is cleared or moves earlier', () => {
    expect(cardWindowLimit(1109, 114)).toBe(114);
    expect(cardWindowLimit(1109, 114, 0)).toBe(114);
  });

  it('adds 96 cards per step and clamps the final step', () => {
    expect(nextCardLimit(18, 1109)).toBe(114);
    expect(nextCardLimit(1074, 1109)).toBe(1109);
    expect(nextCardLimit(1109, 1109)).toBe(1109);
  });
});
