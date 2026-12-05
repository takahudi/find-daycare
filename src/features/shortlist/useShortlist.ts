import { useEffect, useState } from 'react';
import { createParser, useQueryState } from 'nuqs';
import {
  SHORTLIST_QUERY_KEY,
  SHORTLIST_STORAGE_KEY,
  mergeShortlistIds,
  parseShortlistQuery,
  parseShortlistStorage,
  toggleShortlistId,
} from './shortlist';

type ShortlistMode = { kind: 'shared'; ids: string[] } | { kind: 'local'; ids: string[]; active: boolean };

const LIMIT_NOTICE_MS = 4000;

function parseAsShortlist(validIds: ReadonlySet<string>) {
  return createParser({
    parse: (query) => {
      const ids = parseShortlistQuery(query, validIds);
      return ids.length > 0 ? ids : null;
    },
    serialize: (ids) => ids.join(','),
    eq: (a, b) => a.length === b.length && a.every((id, index) => id === b[index]),
  });
}

function loadLocalIds(validIds: ReadonlySet<string>): string[] {
  try {
    return parseShortlistStorage(localStorage.getItem(SHORTLIST_STORAGE_KEY), validIds);
  } catch {
    return [];
  }
}

export function useShortlist(facilityIds: readonly string[]) {
  const [validIds] = useState(() => new Set(facilityIds));
  const [sharedIds, setSharedIds] = useQueryState(SHORTLIST_QUERY_KEY, parseAsShortlist(validIds));
  const [localIds, setLocalIds] = useState(() => loadLocalIds(validIds));
  const [activeFlag, setActiveFlag] = useState(false);
  const [limitNotice, setLimitNotice] = useState(false);

  useEffect(() => {
    try {
      if (localIds.length > 0) localStorage.setItem(SHORTLIST_STORAGE_KEY, JSON.stringify(localIds));
      else localStorage.removeItem(SHORTLIST_STORAGE_KEY);
    } catch {
      // 保存できない環境ではこのタブの間だけ候補を保持する
    }
  }, [localIds]);

  useEffect(() => {
    if (!limitNotice) return undefined;
    const timer = setTimeout(() => setLimitNotice(false), LIMIT_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [limitNotice]);

  const mode: ShortlistMode = sharedIds
    ? { kind: 'shared', ids: sharedIds }
    : { kind: 'local', ids: localIds, active: activeFlag && localIds.length > 0 };

  const commitLocal = (ids: string[]) => {
    setLocalIds(ids);
    if (ids.length === 0) setActiveFlag(false);
  };

  return {
    mode,
    limitNotice,
    shortlistIds: mode.ids,
    displayIds: mode.kind === 'shared' || mode.active ? mode.ids : null,
    isShortlistView: mode.kind === 'shared' || mode.active,
    isShortlisted: (id: string) => localIds.includes(id),
    toggle: (id: string) => {
      const next = toggleShortlistId(localIds, id);
      setLimitNotice(next.status === 'full');
      if (next.status !== 'full') commitLocal(next.ids);
    },
    remove: (id: string) => {
      setLimitNotice(false);
      commitLocal(localIds.filter((current) => current !== id));
    },
    clear: () => {
      setLimitNotice(false);
      commitLocal([]);
    },
    setActive: (active: boolean) => {
      setLimitNotice(false);
      setActiveFlag(active && localIds.length > 0);
    },
    importShared: () => {
      if (!sharedIds) return;
      const merged = mergeShortlistIds(localIds, sharedIds);
      setLimitNotice(merged.capped);
      setLocalIds(merged.ids);
      setActiveFlag(merged.ids.length > 0);
      void setSharedIds(null);
    },
    exitShared: () => {
      setLimitNotice(false);
      void setSharedIds(null);
    },
  };
}

export type Shortlist = ReturnType<typeof useShortlist>;
