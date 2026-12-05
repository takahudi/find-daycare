import { createParser, parseAsString, parseAsStringLiteral } from 'nuqs';
import { CLOSE_TIME_FILTERS, OPEN_HOURS_FLAGS, SERVICE_FILTERS } from '../../lib/facility-filters';
import { FACILITY_TYPES } from '../../lib/facility-labels';
import { SORT_KEYS } from '../../lib/list-facilities';
import { AGES } from '../../lib/vacancy';

const parseAsFlag = createParser<boolean>({
  parse: (query) => (query === '1' ? true : null),
  serialize: (value) => (value ? '1' : '0'),
});

function parseAsOrderedSelection<T extends string | number>(values: readonly T[]) {
  return createParser({
    parse: (query) => {
      const tokens = query.split(',').filter(Boolean);
      if (tokens.length === 0) return [];
      const selection = values.filter((value) => tokens.includes(String(value)));
      return selection.length ? selection : null;
    },
    serialize: (selection) => selection.join(','),
    eq: (a, b) => a.length === b.length && a.every((value, index) => value === b[index]),
  });
}

export function createFilterParsers(wardIds: string[]) {
  return {
    ward: parseAsOrderedSelection(wardIds).withDefault(wardIds),
    age: parseAsOrderedSelection<number>(AGES).withDefault([]),
    type: parseAsOrderedSelection(FACILITY_TYPES).withDefault([...FACILITY_TYPES]),
    open: parseAsFlag.withDefault(false),
    new: parseAsFlag.withDefault(false),
    sort: parseAsStringLiteral(SORT_KEYS),
    q: parseAsString.withDefault(''),
    close: parseAsStringLiteral(CLOSE_TIME_FILTERS),
    hours: parseAsOrderedSelection(OPEN_HOURS_FLAGS).withDefault([]),
    service: parseAsOrderedSelection(SERVICE_FILTERS).withDefault([]),
  };
}
