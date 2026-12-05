import { describe, expect, it } from 'vitest';
import {
  MAX_SHORTLIST,
  buildShareUrl,
  mergeShortlistIds,
  parseShortlistQuery,
  parseShortlistStorage,
  sanitizeShortlistIds,
  toggleShortlistId,
} from './shortlist';

const range = (count: number, prefix = 'f') => Array.from({ length: count }, (_, i) => `${prefix}${i}`);
const valid = new Set([...range(20), ...range(20, 'g')]);

describe('sanitizeShortlistIds', () => {
  it('データにない施設と重複を除き、順序を保って上限で切る', () => {
    expect(sanitizeShortlistIds(['f2', 'x', 'f1', 'f2'], valid)).toEqual(['f2', 'f1']);
    expect(sanitizeShortlistIds(range(15), valid)).toEqual(range(MAX_SHORTLIST));
  });
});

describe('toggleShortlistId', () => {
  it('未登録なら末尾に追加し、登録済みなら外す', () => {
    expect(toggleShortlistId(['f0'], 'f1')).toEqual({ ids: ['f0', 'f1'], status: 'added' });
    expect(toggleShortlistId(['f0', 'f1'], 'f0')).toEqual({ ids: ['f1'], status: 'removed' });
  });
  it('上限に達していると追加せず full を返すが、外すことはできる', () => {
    const full = range(MAX_SHORTLIST);
    expect(toggleShortlistId(full, 'g0')).toEqual({ ids: full, status: 'full' });
    expect(toggleShortlistId(full, 'f3').status).toBe('removed');
  });
});

describe('mergeShortlistIds', () => {
  it('手元の候補を先に残し、共有された未登録の施設を順に足す', () => {
    expect(mergeShortlistIds(['f0', 'f1'], ['f1', 'f2', 'f2', 'f3'])).toEqual({
      ids: ['f0', 'f1', 'f2', 'f3'],
      addedCount: 2,
      capped: false,
    });
  });
  it('上限を超える分は足さずに capped を返す', () => {
    expect(mergeShortlistIds(range(9), ['g0', 'g1', 'f0'])).toEqual({
      ids: [...range(9), 'g0'],
      addedCount: 1,
      capped: true,
    });
    expect(mergeShortlistIds(range(10), ['f0'])).toEqual({ ids: range(10), addedCount: 0, capped: false });
  });
});

describe('buildShareUrl', () => {
  it('現在の検索条件を落とし、候補と年齢だけの絶対 URL を作る', () => {
    expect(buildShareUrl('https://example.test/?ward=kita&facility=f0#x', ['f0', 'f1'], [])).toBe(
      'https://example.test/?list=f0,f1',
    );
    expect(buildShareUrl('https://example.test/', ['f0'], [0, 1])).toBe('https://example.test/?list=f0&age=0,1');
  });
});

describe('parseShortlistStorage', () => {
  it('保存値を検証してデータにある施設だけを返す', () => {
    expect(parseShortlistStorage(JSON.stringify(['f1', 'gone', 'f1', 'f0']), valid)).toEqual(['f1', 'f0']);
  });
  it('壊れた保存値や未保存は空にする', () => {
    expect(parseShortlistStorage(null, valid)).toEqual([]);
    expect(parseShortlistStorage('{', valid)).toEqual([]);
    expect(parseShortlistStorage(JSON.stringify({ ids: ['f0'] }), valid)).toEqual([]);
    expect(parseShortlistStorage(JSON.stringify([1, 'f0']), valid)).toEqual([]);
  });
});

describe('parseShortlistQuery', () => {
  it('カンマ区切りの施設 ID をデータにあるものだけ上限まで読む', () => {
    expect(parseShortlistQuery('f1,,nope,f0,f1', valid)).toEqual(['f1', 'f0']);
    expect(parseShortlistQuery(range(12).join(','), valid)).toHaveLength(MAX_SHORTLIST);
  });
});
