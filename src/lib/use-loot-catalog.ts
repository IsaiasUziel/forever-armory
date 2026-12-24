import { useEffect, useState } from 'react';
import type { LootCatalog } from '../../shared/dungeon-loot';

export interface LootCatalogState {
  catalog: LootCatalog | null;
  failed: boolean;
  retry: () => void;
}

export function useLootCatalog(active: boolean): LootCatalogState {
  const [catalog, setCatalog] = useState<LootCatalog | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!active || catalog || failed) return;
    let current = true;
    import('../../shared/loot-catalog.json')
      .then((module) => {
        if (current) setCatalog(module.default as unknown as LootCatalog);
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [active, catalog, failed]);
  return { catalog, failed, retry: () => setFailed(false) };
}
