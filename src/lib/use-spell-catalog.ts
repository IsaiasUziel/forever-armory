import { useEffect, useState } from 'react';
import type { Character, SpellCatalogResponse } from '../../shared/types';
import { request } from './api';

export interface SpellCatalogState {
  catalog: SpellCatalogResponse | null;
  loading: boolean;
  failed: boolean;
}

export function useSpellCatalog(
  character: Pick<Character, 'region' | 'class' | 'race'>,
): SpellCatalogState {
  const [state, setState] = useState<SpellCatalogState>({
    catalog: null,
    loading: true,
    failed: false,
  });
  useEffect(() => {
    const controller = new AbortController();
    setState({ catalog: null, loading: true, failed: false });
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
  }, [character.region, character.class, character.race]);
  return state;
}
