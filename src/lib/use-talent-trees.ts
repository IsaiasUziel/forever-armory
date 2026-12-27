import { useEffect, useState } from 'react';
import type { Character, ClassTalentTrees, TalentTree } from '../../shared/types';
import { request } from './api';

export interface TalentTreesState {
  trees: TalentTree[];
  error: unknown;
  loading: boolean;
}

const IDLE: TalentTreesState = { trees: [], error: null, loading: false };

export function useTalentTrees(
  character: Pick<Character, 'region' | 'class'> | null,
  enabled: boolean,
): TalentTreesState & { retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState({ ...IDLE, key: '' });
  const region = character?.region;
  const characterClass = character?.class;
  const key = `${region}:${characterClass}`;
  const state = loaded.key === key ? loaded : IDLE;
  const ready = state.trees.length > 0;
  useEffect(() => {
    if (!enabled || ready || !region || !characterClass) return;
    const controller = new AbortController();
    setLoaded({ ...IDLE, key, loading: true });
    request<ClassTalentTrees>(
      `/api/talent-trees?${new URLSearchParams({ region, class: characterClass })}`,
      { signal: controller.signal },
    )
      .then(({ data }) => setLoaded({ ...IDLE, key, trees: data.trees }))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoaded({ ...IDLE, key, error });
      });
    return () => controller.abort();
  }, [enabled, ready, key, attempt, region, characterClass]);
  return { ...state, retry: () => setAttempt((value) => value + 1) };
}
