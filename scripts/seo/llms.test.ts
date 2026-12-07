import { readFileSync } from 'node:fs';
import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { DatasetSchema } from '../../src/schema.ts';
import { renderLlmsTxt } from './llms.ts';

const data = v.parse(DatasetSchema, JSON.parse(readFileSync('src/data/facilities.json', 'utf8')));
const text = renderLlmsTxt(data);

describe('llms.txt', () => {
  it('サイト名の見出しと Remote MCP のエンドポイントを案内する', () => {
    expect(text.split('\n')[0]).toMatch(/^# .+/);
    expect(text).toContain('https://osaka.hoiku-map.com/mcp');
    expect(text).toContain('Streamable HTTP');
  });

  it('5つのツールと実際の徒歩時間での並べ替えを説明する', () => {
    for (const name of ['list_wards', 'search_facilities', 'get_facility', 'calculate_osaka_score', 'get_application_guide'])
      expect(text).toContain(`\`${name}\``);
    expect(text).toContain('徒歩時間');
    expect(text).toContain('maxWalkingMinutes');
  });

  it('トップ・申込みガイド・全区のページへリンクする', () => {
    expect(text).toContain('(https://osaka.hoiku-map.com/)');
    expect(text).toContain('(https://osaka.hoiku-map.com/guide/)');
    for (const ward of data.wards) expect(text).toContain(`[${ward.name}](https://osaka.hoiku-map.com/${ward.id}/)`);
  });
});
