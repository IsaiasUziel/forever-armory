import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { need, readEach, SITE } from './item-reader';
import { earlierSteps, readChainStep, type SiteQuest } from './quest-reader';
import type { GearCatalog } from '../shared/gear-upgrades';
import type { QuestChains } from '../shared/quest-chains';
import rewards from '../shared/gear-upgrades/quest-rewards.json';

const { release } = await need<{ release: string }>(`${SITE}/site-version.json`);
const data = `${SITE}/_shuju/${release}/en`;
const { foreverBuild: build } = await need<{ foreverBuild: string }>(`${data}/meta.json`);

const pages = new Map<number, Promise<SiteQuest>>();
const readPage = (id: number): Promise<SiteQuest> => {
  const page = pages.get(id) ?? need<SiteQuest>(`${data}/renwu/q/${id}.json`);
  pages.set(id, page);
  return page;
};

const quests = (rewards as unknown as GearCatalog).quests;
const chains: QuestChains['chains'] = {};
const steps: QuestChains['steps'] = {};
const chained = Object.keys(quests).filter((id) => quests[id].after).map(Number);
await readEach(chained, async (id) => {
  const earlier = earlierSteps(await readPage(id));
  if (earlier.length) chains[id] = earlier.map((step) => step.map(({ i }) => i));
});
await readEach(new Set(Object.values(chains).flat(2)), async (id) => {
  steps[id] = readChainStep(await readPage(id));
});

const catalog: QuestChains = { build, generatedAt: new Date().toISOString(), steps, chains };
await writeFile(
  join(import.meta.dir, '..', 'shared', 'quest-chains.json'),
  `${JSON.stringify(catalog)}\n`,
);
console.log(`${Object.keys(chains).length} chains, ${Object.keys(steps).length} steps`);
