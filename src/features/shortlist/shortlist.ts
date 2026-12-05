import * as v from 'valibot';

export const MAX_SHORTLIST = 10;
export const SHORTLIST_STORAGE_KEY = 'find-daycare:shortlist';
export const SHORTLIST_QUERY_KEY = 'list';

export type ToggleStatus = 'added' | 'removed' | 'full';

export function sanitizeShortlistIds(ids: readonly string[], validIds: ReadonlySet<string>): string[] {
  return [...new Set(ids)].filter((id) => validIds.has(id)).slice(0, MAX_SHORTLIST);
}

export function toggleShortlistId(ids: readonly string[], id: string): { ids: string[]; status: ToggleStatus } {
  if (ids.includes(id)) return { ids: ids.filter((current) => current !== id), status: 'removed' };
  if (ids.length >= MAX_SHORTLIST) return { ids: [...ids], status: 'full' };
  return { ids: [...ids, id], status: 'added' };
}

export function mergeShortlistIds(
  localIds: readonly string[],
  sharedIds: readonly string[],
): { ids: string[]; addedCount: number; capped: boolean } {
  const incoming = sharedIds.filter((id, index) => !localIds.includes(id) && sharedIds.indexOf(id) === index);
  const room = Math.max(0, MAX_SHORTLIST - localIds.length);
  const added = incoming.slice(0, room);
  return { ids: [...localIds, ...added], addedCount: added.length, capped: added.length < incoming.length };
}

export function buildShareUrl(baseUrl: string, ids: readonly string[], ages: readonly number[]): string {
  const url = new URL(baseUrl);
  const params = [`${SHORTLIST_QUERY_KEY}=${ids.map(encodeURIComponent).join(',')}`];
  if (ages.length > 0) params.push(`age=${ages.join(',')}`);
  return `${url.origin}${url.pathname}?${params.join('&')}`;
}

const StoredShortlistSchema = v.array(v.string());

export function parseShortlistStorage(raw: string | null, validIds: ReadonlySet<string>): string[] {
  if (!raw) return [];
  try {
    const result = v.safeParse(StoredShortlistSchema, JSON.parse(raw));
    return result.success ? sanitizeShortlistIds(result.output, validIds) : [];
  } catch {
    return [];
  }
}

export function parseShortlistQuery(query: string, validIds: ReadonlySet<string>): string[] {
  return sanitizeShortlistIds(query.split(',').filter(Boolean), validIds);
}
