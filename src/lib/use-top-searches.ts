import { useEffect, useState } from 'react';
import type { TopSearch } from '../../shared/types';
import { request } from './api';

let pending: Promise<TopSearch[]> | null = null;

/** The most searched characters, fetched once per page load. */
export function useTopSearches(): TopSearch[] {
  const [characters, setCharacters] = useState<TopSearch[]>([]);
  useEffect(() => {
    let current = true;
    pending ??= request<{ characters: TopSearch[] }>('/api/top-searches')
      .then(({ data }) => data.characters)
      // Without the list the form still works; a later load tries again.
      .catch(() => {
        pending = null;
        return [];
      });
    void pending.then((list) => {
      if (current) setCharacters(list);
    });
    return () => {
      current = false;
    };
  }, []);
  return characters;
}
