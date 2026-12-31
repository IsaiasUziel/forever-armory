import { goalFiles } from '../shared/gear-goals';
import type { GearCatalog } from '../shared/gear-upgrades';
import type { GearCatalogs } from '../shared/gear-goals';
import type { GearReferences } from '../shared/goal-trip';
import type { QuestChains } from '../shared/quest-chains';

const readers: Record<string, () => Promise<{ default: unknown }>> = {
  back: () => import('../shared/gear-upgrades/back.json'),
  chest: () => import('../shared/gear-upgrades/chest.json'),
  feet: () => import('../shared/gear-upgrades/feet.json'),
  finger: () => import('../shared/gear-upgrades/finger.json'),
  hands: () => import('../shared/gear-upgrades/hands.json'),
  head: () => import('../shared/gear-upgrades/head.json'),
  legs: () => import('../shared/gear-upgrades/legs.json'),
  neck: () => import('../shared/gear-upgrades/neck.json'),
  ranged: () => import('../shared/gear-upgrades/ranged.json'),
  shoulder: () => import('../shared/gear-upgrades/shoulder.json'),
  trinket: () => import('../shared/gear-upgrades/trinket.json'),
  waist: () => import('../shared/gear-upgrades/waist.json'),
  weapon: () => import('../shared/gear-upgrades/weapon.json'),
  wrist: () => import('../shared/gear-upgrades/wrist.json'),
};

export const readGearCatalogs = async (goals: string[] = []): Promise<GearCatalogs> =>
  new Map(
    await Promise.all(
      goalFiles(goals).map(
        async (file) => [file, (await readers[file]()).default as GearCatalog] as const,
      ),
    ),
  );

const readQuestChains = async (): Promise<QuestChains> =>
  (await import('../shared/quest-chains.json')).default as unknown as QuestChains;

export async function readGearReferences(goals: string[] = []): Promise<GearReferences> {
  const [catalogs, chains] = await Promise.all([
    readGearCatalogs(goals),
    goals.length ? readQuestChains() : null,
  ]);
  return { catalogs, chains };
}
