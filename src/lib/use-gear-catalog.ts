import { useEffect, useState } from 'react';
import { gearFile, type GearCatalog } from '../../shared/gear-upgrades';

const files = () =>
  import.meta.glob<{ default: unknown }>('../../shared/gear-upgrades/*.json');

async function load(file: string): Promise<GearCatalog> {
  const read = files()[`../../shared/gear-upgrades/${file}.json`];
  return (await read()).default as GearCatalog;
}

export function useGearCatalog(slot: string | null) {
  const file = slot ? gearFile(slot) : undefined;
  const [loaded, setLoaded] = useState<{ file: string; catalog: GearCatalog } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!file || failed || loaded?.file === file) return;
    let current = true;
    load(file)
      .then((catalog) => current && setLoaded({ file, catalog }))
      .catch(() => current && setFailed(true));
    return () => {
      current = false;
    };
  }, [file, failed, loaded]);
  return {
    catalog: loaded?.file === file ? (loaded?.catalog ?? null) : null,
    failed,
    retry: () => setFailed(false),
  };
}
