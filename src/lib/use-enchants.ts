import { useEffect, useState } from 'react';
import type { EnchantCatalog } from '../../shared/enchants';

let loaded: EnchantCatalog | null = null;

export function useEnchants(): EnchantCatalog | null {
  const [catalog, setCatalog] = useState(loaded);
  useEffect(() => {
    if (catalog) return;
    let current = true;
    import('../../shared/enchant-catalog.json')
      .then(({ default: data }) => {
        loaded = data as unknown as EnchantCatalog;
        if (current) setCatalog(loaded);
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [catalog]);
  return catalog;
}
