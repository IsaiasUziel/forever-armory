import { useEffect, useState } from 'react';
import type { Character, TopSearch } from '../../shared/types';
import { request } from './api';
import { isFavorite } from './storage';

const FRESH_MS = 60_000;

let cached: TopSearch[] = [];
let fetchedAt = 0;
let pending: Promise<void> | null = null;
const listeners = new Set<(list: TopSearch[]) => void>();

function publishTopSearches(list: TopSearch[]) {
  cached = list;
  fetchedAt = Date.now();
  for (const listener of listeners) listener(list);
}

export async function countSearch(
  character: Pick<Character, 'region' | 'slug' | 'name' | 'surname'>,
) {
  if (isFavorite(character)) return;
  const { region, name, surname } = character;
  await request<{ counted: boolean; characters?: TopSearch[] }>('/api/searches', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ region, name, surname }),
  })
    .then(({ data }) => {
      if (data.characters) publishTopSearches(data.characters);
    })
    .catch(() => undefined);
}

function refresh() {
  if (pending || Date.now() - fetchedAt < FRESH_MS) return;
  pending = request<{ characters: TopSearch[] }>('/api/top-searches')
    .then(({ data }) => publishTopSearches(data.characters))
    .catch(() => undefined)
    .finally(() => {
      pending = null;
    });
}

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
