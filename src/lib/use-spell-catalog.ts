import { useCallback, useEffect, useState } from 'react';
import type { Character, SpellCatalogResponse } from '../../shared/types';
import { request } from './api';

export interface SpellCatalogState {
  catalog: SpellCatalogResponse | null;
  loading: boolean;
  failed: boolean;
  retry: () => void;
}

const LOADING = { catalog: null, loading: true, failed: false };

export function useSpellCatalog(
  character: Pick<Character, 'region' | 'class' | 'race'>,
): SpellCatalogState {
  const [state, setState] = useState<Omit<SpellCatalogState, 'retry'>>(LOADING);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((count) => count + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    setState(LOADING);
    request<SpellCatalogResponse>(
      `/api/spells?${new URLSearchParams({
        region: character.region,
        class: character.class,
        race: character.race,
      })}`,
      { signal: controller.signal },
    )
      .then(({ data }) =>
        setState({ catalog: data, loading: false, failed: false }),
      )
      .catch(() => {
        if (!controller.signal.aborted)
          setState({ catalog: null, loading: false, failed: true });
      });
    return () => controller.abort();
  }, [character.region, character.class, character.race, attempt]);
  return { ...state, retry };
}
