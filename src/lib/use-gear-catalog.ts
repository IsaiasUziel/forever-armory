import { useEffect, useState } from 'react';
import type { GearCatalog } from '../../shared/gear-upgrades';

const files = () =>
  import.meta.glob<{ default: unknown }>('../../shared/gear-upgrades/*.json');

const loaded = new Map<string, GearCatalog>();

async function load(file: string) {
  if (loaded.has(file)) return;
  const read = files()[`../../shared/gear-upgrades/${file}.json`];
  loaded.set(file, (await read()).default as GearCatalog);
}

export function useGearCatalogs(wanted: string[]) {
  const [, setLoads] = useState(0);
  const [failed, setFailed] = useState(false);
  const missing = wanted.filter((file) => !loaded.has(file)).join();
  useEffect(() => {
    if (!missing || failed) return;
    let current = true;
    Promise.all(missing.split(',').map(load))
      .then(() => current && setLoads((count) => count + 1))
      .catch(() => current && setFailed(true));
    return () => {
      current = false;
    };
  }, [missing, failed]);
  return {
    catalogs: missing ? null : (loaded as ReadonlyMap<string, GearCatalog>),
    failed,
    retry: () => setFailed(false),
  };
}
