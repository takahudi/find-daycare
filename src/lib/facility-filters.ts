import type { Facility } from '../schema.ts';

const KATAKANA_TO_HIRAGANA_OFFSET = 0x60;

export function normalizeSearchText(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (char) => String.fromCharCode(char.charCodeAt(0) - KATAKANA_TO_HIRAGANA_OFFSET));
}

export function matchesQuery(facility: Facility, query: string): boolean {
  const tokens = normalizeSearchText(query).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const name = normalizeSearchText(facility.name);
  const kana = normalizeSearchText(facility.kana);
  return tokens.every((token) => name.includes(token) || kana.includes(token));
}

interface TimeRange {
  start: number;
  end: number;
  is24h: boolean;
}

const MINUTES_PER_DAY = 24 * 60;

export function parseTimeRange(range: string): TimeRange | null {
  const match = /^(\d{1,2}):(\d{2})〜(\d{1,2}):(\d{2})$/.exec(range.trim());
  if (!match) return null;
  const [start, end] = [Number(match[1]) * 60 + Number(match[2]), Number(match[3]) * 60 + Number(match[4])];
  // 開始と終了が同じ時刻なら24時間保育、終了が開始より前なら翌日にまたがる夜間保育
  if (start === end) return { start, end: start + MINUTES_PER_DAY, is24h: true };
  return { start, end: end < start ? end + MINUTES_PER_DAY : end, is24h: false };
}

const weekdayHours = (facility: Facility) => (facility.hours ? parseTimeRange(facility.hours.weekday) : null);

export const CLOSE_TIME_FILTERS = ['19:00', '19:30', '20:00'] as const;
export type CloseTimeFilter = (typeof CLOSE_TIME_FILTERS)[number];

export const CLOSE_TIME_FILTER_DEFINITIONS: Record<CloseTimeFilter, { label: string; minutes: number }> = {
  '19:00': { label: '19:00以降', minutes: 19 * 60 },
  '19:30': { label: '19:30以降', minutes: 19 * 60 + 30 },
  '20:00': { label: '20:00以降', minutes: 20 * 60 },
};

export function matchesCloseTime(facility: Facility, closeTime: CloseTimeFilter | null): boolean {
  if (closeTime === null) return true;
  const parsed = weekdayHours(facility);
  return parsed !== null && (parsed.is24h || parsed.end >= CLOSE_TIME_FILTER_DEFINITIONS[closeTime].minutes);
}

export const OPEN_HOURS_FLAGS = ['early7', 'saturday', 'holiday'] as const;
export type OpenHoursFlag = (typeof OPEN_HOURS_FLAGS)[number];

interface FacilityCondition {
  label: string;
  matches: (facility: Facility) => boolean;
}

export const OPEN_HOURS_FLAG_DEFINITIONS: Record<OpenHoursFlag, FacilityCondition> = {
  early7: {
    label: '7:00以前から',
    matches: (facility) => {
      const parsed = weekdayHours(facility);
      return parsed !== null && (parsed.is24h || parsed.start <= 7 * 60);
    },
  },
  saturday: { label: '土曜保育あり', matches: (facility) => facility.hours?.saturday != null },
  // 認可施設は「休日保育」をサービスとして持ち、企業主導型は日祝の時間帯と「日祝保育」を持つ
  holiday: {
    label: '日祝・休日保育',
    matches: (facility) =>
      facility.hours?.holiday != null || facility.services.includes('休日保育') || facility.services.includes('日祝保育'),
  },
};

export function matchesHoursFlags(facility: Facility, flags: readonly OpenHoursFlag[]): boolean {
  return flags.every((flag) => OPEN_HOURS_FLAG_DEFINITIONS[flag].matches(facility));
}

export const SERVICE_FILTERS = [
  'extended',
  'temporary',
  'sick',
  'unwell',
  'disability',
  'community-support',
  'free-care',
] as const;
export type ServiceFilter = (typeof SERVICE_FILTERS)[number];

const offers =
  (...services: string[]) =>
  (facility: Facility) =>
    services.some((service) => facility.services.includes(service));

export const SERVICE_FILTER_DEFINITIONS: Record<ServiceFilter, FacilityCondition> = {
  extended: { label: '延長保育', matches: offers('延長保育') },
  temporary: { label: '一時預かり', matches: offers('一時預かり') },
  sick: { label: '病児・病後児対応', matches: offers('病児対応型', '病後児対応型') },
  unwell: { label: '体調不良児対応', matches: offers('体調不良児対応型') },
  disability: { label: '障がい児保育', matches: offers('障がい児保育') },
  'community-support': { label: '地域子育て支援', matches: offers('地域子育て支援事業') },
  'free-care': { label: '国の無償化対象', matches: offers('国の無償化対象') },
};

export function matchesServices(facility: Facility, services: readonly ServiceFilter[]): boolean {
  return services.every((service) => SERVICE_FILTER_DEFINITIONS[service].matches(facility));
}
