// 抽出スクリプト（extract-*.ts）が前回の抽出結果を上書きする前に、件数の急減を確かめる。
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { extractionDropIssues } from './build-data/audit.ts';
import { parseJson } from './json.ts';

/** 区ごとの今回の件数を前回の data/<区>/<file> と比べ、急減していれば投げる。--allow-drop で意図した減少を通す */
export async function assertNoExtractionDrop(file: 'kigyo-details.json' | 'pdf-details.json', next: ReadonlyMap<string, number>) {
  const { values } = parseArgs({ options: { 'allow-drop': { type: 'boolean', default: false } } });
  const previous = new Map<string, number>();
  for (const wardId of next.keys()) {
    const text = await readFile(path.resolve('data', wardId, file), 'utf8').catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (text !== null) previous.set(wardId, Object.keys(parseJson(text, file)).length);
  }
  const issues = extractionDropIssues(previous, next);
  if (!issues.length) return;
  if (values['allow-drop']) {
    console.warn(`--allow-drop: 抽出件数の減少を許可して ${file} を書き出す\n  ${issues.join('\n  ')}`);
    return;
  }
  throw new Error(`${file} の抽出件数が急減したため書き出さない（意図した減少なら --allow-drop）\n  ${issues.join('\n  ')}`);
}
