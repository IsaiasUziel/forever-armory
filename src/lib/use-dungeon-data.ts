import { useEffect, useState } from 'react';
import type { LootCatalog } from '../../shared/dungeon-loot';
import type { DungeonCatalog } from '../../shared/dungeon-sheet';
import { withRaids } from '../../shared/raid-loot';

export interface DungeonData {
  loot: LootCatalog;
  sheets: DungeonCatalog;
}

export interface DungeonDataState {
  data: DungeonData | null;
  failed: boolean;
  retry: () => void;
}

export function useDungeonData(active: boolean): DungeonDataState {
  const [data, setData] = useState<DungeonData | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!active || data || failed) return;
    let current = true;
    Promise.all([
      import('../../shared/loot-catalog.json'),
      import('../../shared/dungeon-catalog.json'),
      import('../../shared/raid-catalog.json'),
    ])
      .then(([loot, sheets, raids]) => {
        if (current)
          setData({
            loot: withRaids(
              loot.default as unknown as LootCatalog,
              raids.default as unknown as LootCatalog,
            ),
            sheets: sheets.default as unknown as DungeonCatalog,
          });
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [active, data, failed]);
  return { data, failed, retry: () => setFailed(false) };
}
