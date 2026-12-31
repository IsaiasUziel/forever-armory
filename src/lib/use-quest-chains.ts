import { useEffect, useState } from 'react';
import type { QuestChains } from '../../shared/quest-chains';

let loaded: QuestChains | null = null;

export function useQuestChains(): QuestChains | null {
  const [chains, setChains] = useState(loaded);
  useEffect(() => {
    if (chains) return;
    let current = true;
    import('../../shared/quest-chains.json')
      .then(({ default: data }) => {
        loaded = data as unknown as QuestChains;
        if (current) setChains(loaded);
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [chains]);
  return chains;
}
