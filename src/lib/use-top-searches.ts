import { useEffect, useState } from 'react';
import type { TopSearch } from '../../shared/types';
import { request } from './api';

// The public list may come from a CDN copy up to a minute old. A list newer
// than that is kept instead of being replaced by an older copy.
const FRESH_MS = 60_000;

let cached: TopSearch[] = [];
let fetchedAt = 0;
let pending: Promise<void> | null = null;
const listeners = new Set<(list: TopSearch[]) => void>();

/** Shares a newer list with every mounted form, now and on later visits. */
export function publishTopSearches(list: TopSearch[]) {
  cached = list;
  fetchedAt = Date.now();
  for (const listener of listeners) listener(list);
}

function refresh() {
  if (pending || Date.now() - fetchedAt < FRESH_MS) return;
  pending = request<{ characters: TopSearch[] }>('/api/top-searches')
    .then(({ data }) => publishTopSearches(data.characters))
    // Without the list the form still works; the next visit tries again.
    .catch(() => undefined)
    .finally(() => {
      pending = null;
    });
}

/** The most searched characters: the last known list at once, then fresher. */
export function useTopSearches(): TopSearch[] {
  const [characters, setCharacters] = useState(cached);
  useEffect(() => {
    listeners.add(setCharacters);
    setCharacters(cached);
    refresh();
    return () => {
      listeners.delete(setCharacters);
    };
  }, []);
  return characters;
}
