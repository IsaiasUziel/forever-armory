import { useEffect, useState } from 'react';
import type { Character, ClassTalentTrees } from '../../shared/types';
import { request } from './api';

export interface TalentTreesState {
  data: ClassTalentTrees | null;
  error: unknown;
  loading: boolean;
}

/** Loads a class's talent trees once `enabled` turns true. */
export function useTalentTrees(
  character: Pick<Character, 'region' | 'class'>,
  enabled: boolean,
): TalentTreesState & { retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<TalentTreesState>({
    data: null,
    error: null,
    loading: false,
  });
  const key = `${character.region}:${character.class}`;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled || loadedKey === `${key}#${attempt}`) return;
    const controller = new AbortController();
    setState((current) => ({ data: current.data, error: null, loading: true }));
    request<ClassTalentTrees>(
      `/api/talent-trees?${new URLSearchParams({
        region: character.region,
        class: character.class,
      })}`,
      { signal: controller.signal },
    )
      .then(({ data }) => {
        setState({ data, error: null, loading: false });
        setLoadedKey(`${key}#${attempt}`);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setState({ data: null, error, loading: false });
      });
    return () => controller.abort();
  }, [enabled, key, attempt, loadedKey, character.region, character.class]);
  return { ...state, retry: () => setAttempt((value) => value + 1) };
}
