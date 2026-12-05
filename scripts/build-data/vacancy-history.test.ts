import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Facility } from '../../src/schema.ts';
import { attachVacancyHistory, loadVacancySnapshots, writeVacancySnapshots } from './vacancy-history.ts';

const ward = (id: string, admissionDate: string) => ({ id, admissionDate });
const facility = (id: string, wardId: string, vacancies: (number | null)[], sharedVacancy: Facility['sharedVacancy'] = null) => ({
  id,
  ward: wardId,
  vacancies,
  sharedVacancy,
});
const tempDir = () => mkdtemp(path.join(tmpdir(), 'vacancy-history-'));

describe('空き人数の月ごとの記録', () => {
  it('区の入所月ごとにファイルを分け、施設IDの順に1施設1行で書く', async () => {
    const dir = await tempDir();
    await writeVacancySnapshots(
      dir,
      [ward('kita', '2027-01-01'), ward('abeno', '2026-12-01')],
      [
        facility('kita-2', 'kita', [0, 1, 1, 0, 0, null], { ages: [1, 2], count: 1 }),
        facility('kita-1', 'kita', [0, 0, 0, 0, 0, 0]),
        facility('abeno-1', 'abeno', [2, 0, 0, 0, 0, 0]),
      ],
    );
    expect(await readFile(path.join(dir, '2027-01.json'), 'utf8')).toBe(
      [
        '{',
        '  "month": "2027-01",',
        '  "facilities": {',
        '    "kita-1": {"vacancies":[0,0,0,0,0,0],"sharedVacancy":null},',
        '    "kita-2": {"vacancies":[0,1,1,0,0,null],"sharedVacancy":{"ages":[1,2],"count":1}}',
        '  }',
        '}',
        '',
      ].join('\n'),
    );
    expect((await loadVacancySnapshots(dir)).map((s) => [s.month, Object.keys(s.facilities)])).toEqual([
      ['2026-12', ['abeno-1']],
      ['2027-01', ['kita-1', 'kita-2']],
    ]);
  });

  it('同じ月を書き直すと施設ごとに上書きし、同じ入力なら同じ内容になる', async () => {
    const dir = await tempDir();
    const wards = [ward('kita', '2027-01-01')];
    await writeVacancySnapshots(dir, wards, [
      facility('a', 'kita', [0, 0, 0, 0, 0, 0]),
      facility('b', 'kita', [1, 0, 0, 0, 0, 0]),
    ]);
    await writeVacancySnapshots(dir, wards, [facility('a', 'kita', [3, 0, 0, 0, 0, 0])]);
    const once = await readFile(path.join(dir, '2027-01.json'), 'utf8');
    await writeVacancySnapshots(dir, wards, [facility('a', 'kita', [3, 0, 0, 0, 0, 0])]);
    expect(await readFile(path.join(dir, '2027-01.json'), 'utf8')).toBe(once);
    const [snapshot] = await loadVacancySnapshots(dir);
    expect(snapshot.facilities).toEqual({
      a: { vacancies: [3, 0, 0, 0, 0, 0], sharedVacancy: null },
      b: { vacancies: [1, 0, 0, 0, 0, 0], sharedVacancy: null },
    });
  });

  it('不正な記録やファイル名と月の不一致を拒否する', async () => {
    const dir = await tempDir();
    await writeFile(
      path.join(dir, '2026-12.json'),
      JSON.stringify({ month: '2026-12', facilities: { a: { vacancies: [0], sharedVacancy: null } } }),
    );
    await expect(loadVacancySnapshots(dir)).rejects.toThrow('0〜5歳の6件');
    await writeFile(path.join(dir, '2026-12.json'), JSON.stringify({ month: '2026-11', facilities: {} }));
    await expect(loadVacancySnapshots(dir)).rejects.toThrow('ファイル名と month');
  });

  it('入所月より前の記録だけを、新しい側から最大件数ぶん古い月順で添える', () => {
    const snapshots = ['2026-09', '2026-11', '2026-10', '2026-12', '2027-01'].map((month, i) => ({
      month,
      facilities: { a: { vacancies: [i, 0, 0, 0, 0, 0], sharedVacancy: null } },
    }));
    const [a] = attachVacancyHistory([ward('kita', '2027-01-01')], [facility('a', 'kita', [9, 0, 0, 0, 0, 0])], snapshots, 3);
    expect(a.vacancyHistory.map((e) => [e.month, e.vacancies[0]])).toEqual([
      ['2026-10', 2],
      ['2026-11', 1],
      ['2026-12', 3],
    ]);
  });

  it('記録にない施設は推移を空にする', () => {
    const snapshots = [{ month: '2026-12', facilities: { a: { vacancies: [0, 0, 0, 0, 0, 0], sharedVacancy: null } } }];
    const [, b] = attachVacancyHistory(
      [ward('kita', '2027-01-01')],
      [facility('a', 'kita', [0, 0, 0, 0, 0, 0]), facility('b', 'kita', [0, 0, 0, 0, 0, 0])],
      snapshots,
    );
    expect(b.vacancyHistory).toEqual([]);
  });
});
