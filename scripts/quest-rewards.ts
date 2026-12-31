import type { GearCatalog, GearItem } from '../shared/gear-upgrades';

const used = <T>(all: Record<string, T>, ids: number[]): Record<string, T> =>
  Object.fromEntries([...new Set(ids)].flatMap((id) => (all[id] ? [[id, all[id]]] : [])));

export function questRewardCatalog(catalogs: GearCatalog[]): GearCatalog {
  const [{ build, generatedAt }] = catalogs;
  const merged = <T>(read: (catalog: GearCatalog) => Record<string, T>): Record<string, T> =>
    Object.assign({}, ...catalogs.map(read));
  const items: Record<string, GearItem> = Object.fromEntries(
    Object.entries(merged(({ items }) => items)).flatMap(([id, item]) => {
      const sources = item.sources.filter(({ kind }) => kind === 'quest');
      return sources.length ? [[id, { ...item, sources }]] : [];
    }),
  );
  const rewards = Object.values(items);
  return {
    build,
    generatedAt,
    items,
    quests: used(
      merged(({ quests }) => quests),
      rewards.flatMap(({ sources }) =>
        sources.flatMap((source) => (source.kind === 'quest' ? source.quest : [])),
      ),
    ),
    dungeons: {},
    suffixes: used(
      merged(({ suffixes }) => suffixes), rewards.flatMap(({ suffixes }) => suffixes ?? []),
    ),
    sets: used(merged(({ sets }) => sets), rewards.flatMap(({ set }) => set ?? [])),
  };
}
