import { describe, expect, it } from 'vitest';
import { createSerializer, createLoader } from 'nuqs/server';
import { createFilterParsers } from './query-state';
import { toggleSelection } from './useFilters';

const parsers = createFilterParsers(['kita', 'abeno']);
const load = createLoader(parsers);
const serialize = createSerializer(parsers);

describe('絞り込みの URL', () => {
  it('不正な値を捨て、既定の状態を返す', () => {
    expect(
      load('?ward=unknown&age=-1,6,1.0,01&tek=1&type=other&open=true&new=yes&sort=other&close=21:00&hours=late&service=other'),
    ).toEqual({
      ward: ['kita', 'abeno'],
      age: [],
      type: ['nursery', 'kodomoen', 'community', 'kigyo'],
      open: false,
      new: false,
      sort: null,
      q: '',
      close: null,
      hours: [],
      service: [],
    });
  });
  it('既知の値を決まった順に重複なく読む', () => {
    expect(
      load(
        '?ward=abeno,unknown,kita,abeno&age=5,0,3,0,9&type=kigyo,nursery,other&open=1&new=1&sort=name&q=%E3%81%B2%E3%81%BE%E3%82%8F%E3%82%8A&close=19:30&hours=holiday,early7,holiday&service=free-care,sick,x',
      ),
    ).toEqual({
      ward: ['kita', 'abeno'],
      age: [0, 3, 5],
      type: ['nursery', 'kigyo'],
      open: true,
      new: true,
      sort: 'name',
      q: 'ひまわり',
      close: '19:30',
      hours: ['early7', 'holiday'],
      service: ['sick', 'free-care'],
    });
  });
  it('選択順によらず同じ URL を書く', () => {
    expect(
      serialize({
        age: toggleSelection([5], 0, [0, 1, 2, 3, 4, 5]),
        type: toggleSelection(['kigyo'], 'nursery', ['nursery', 'kodomoen', 'community', 'kigyo']),
      }),
    ).toBe('?age=0,5&type=nursery,kigyo');
  });
  it('全区・全種別・年齢未指定・空きのみと新規空きのみオフ・検索語や時間・特別保育の条件なしを省略する', () => {
    expect(
      serialize({
        ward: ['kita', 'abeno'],
        age: [],
        type: ['nursery', 'kodomoen', 'community', 'kigyo'],
        open: false,
        new: false,
        sort: null,
        q: '',
        close: null,
        hours: [],
        service: [],
      }),
    ).toBe('');
  });
  it('時間・特別保育の条件を決まった順に書く', () => {
    expect(
      serialize({
        close: '20:00',
        hours: toggleSelection(['holiday'], 'saturday', ['early7', 'saturday', 'holiday']),
        service: toggleSelection(['free-care'], 'extended', ['extended', 'temporary', 'free-care']),
      }),
    ).toBe('?close=20:00&hours=saturday,holiday&service=extended,free-care');
  });
  it('区や種別の選択が0件の状態も再現できる', () => {
    expect(serialize({ ward: [], type: [] })).toBe('?ward=&type=');
    expect(load('?ward=&type=')).toMatchObject({ ward: [], type: [] });
    expect(load('?ward=,&type=,,')).toMatchObject({ ward: [], type: [] });
  });
});
