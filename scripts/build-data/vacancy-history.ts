// 入所月ごとの空き人数を data/vacancy-history/YYYY-MM.json に記録し、公開データへ前月以前の推移として添える。
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import * as v from 'valibot';
import {
  TextSchema,
  VacancyMonthSchema,
  VacancyStateSchema,
  type Facility,
  type VacancyHistoryEntry,
  type Ward,
} from '../../src/schema.ts';

const VacancySnapshotSchema = v.object({
  month: VacancyMonthSchema,
  facilities: v.record(TextSchema, VacancyStateSchema),
});

type VacancySnapshot = v.InferOutput<typeof VacancySnapshotSchema>;
type VacancyState = VacancySnapshot['facilities'][string];
type WardMonth = Pick<Ward, 'id' | 'admissionDate'>;
type FacilityVacancy = Pick<Facility, 'id' | 'ward' | 'vacancies' | 'sharedVacancy'>;

const SNAPSHOT_FILE = /^(\d{4}-\d{2})\.json$/;

const admissionMonth = (ward: WardMonth) => ward.admissionDate.slice(0, 7);

function monthsByWard(wards: readonly WardMonth[]) {
  return new Map(wards.map((w) => [w.id, admissionMonth(w)]));
}

function monthOf(months: Map<string, string>, facility: Pick<Facility, 'id' | 'ward'>): string {
  const month = months.get(facility.ward);
  if (!month) throw new Error(`施設 ${facility.id}: 区 ${facility.ward} が wards にありません`);
  return month;
}

/** 1施設1行で書き出し、月をまたいだ差分を施設単位で読めるようにする */
function serializeSnapshot({ month, facilities }: VacancySnapshot): string {
  const lines = Object.keys(facilities)
    .sort()
    .map((id) => `    ${JSON.stringify(id)}: ${JSON.stringify(facilities[id])}`);
  return `{\n  "month": ${JSON.stringify(month)},\n  "facilities": {\n${lines.join(',\n')}\n  }\n}\n`;
}

async function readSnapshot(file: string): Promise<VacancySnapshot> {
  const result = v.safeParse(VacancySnapshotSchema, JSON.parse(await readFile(file, 'utf8')));
  if (!result.success) throw new Error(`${file}: 空き人数の記録が不正です\n${v.summarize(result.issues)}`);
  if (path.basename(file) !== `${result.output.month}.json`) throw new Error(`${file}: ファイル名と month が一致しません`);
  return result.output;
}

/** 施設を区の入所月ごとにまとめ、その月の記録ファイルへ上書き保存する。同じ入力なら同じファイルになる */
export async function writeVacancySnapshots(dir: string, wards: readonly WardMonth[], facilities: readonly FacilityVacancy[]) {
  const months = monthsByWard(wards);
  const byMonth = new Map<string, Record<string, VacancyState>>();
  for (const f of facilities) {
    const month = monthOf(months, f);
    const group = byMonth.get(month) ?? {};
    group[f.id] = { vacancies: f.vacancies, sharedVacancy: f.sharedVacancy };
    byMonth.set(month, group);
  }
  await mkdir(dir, { recursive: true });
  for (const [month, current] of byMonth) {
    const file = path.join(dir, `${month}.json`);
    const existing = await readSnapshot(file).catch((error: unknown) => {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
      throw error;
    });
    await writeFile(file, serializeSnapshot({ month, facilities: { ...existing?.facilities, ...current } }));
  }
}

/** 記録ファイルをすべて読み、古い月から順に返す */
export async function loadVacancySnapshots(dir: string): Promise<VacancySnapshot[]> {
  const names = (await readdir(dir)).filter((name) => SNAPSHOT_FILE.test(name)).sort();
  return Promise.all(names.map((name) => readSnapshot(path.join(dir, name))));
}

/** 各施設に、区の入所月より前の記録を新しい順に最大 maxMonths か月ぶん、古い月から並べて添える */
export function attachVacancyHistory<F extends Pick<Facility, 'id' | 'ward'>>(
  wards: readonly WardMonth[],
  facilities: readonly F[],
  snapshots: readonly VacancySnapshot[],
  maxMonths = 6,
): (F & { vacancyHistory: VacancyHistoryEntry[] })[] {
  const months = monthsByWard(wards);
  const ordered = [...snapshots].sort((a, b) => a.month.localeCompare(b.month));
  return facilities.map((f) => {
    const current = monthOf(months, f);
    const vacancyHistory = ordered
      .filter((s) => s.month < current && s.facilities[f.id])
      .slice(-maxMonths)
      .map((s) => ({ month: s.month, ...s.facilities[f.id] }));
    return { ...f, vacancyHistory };
  });
}
