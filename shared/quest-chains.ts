import type { Character } from './types';

export interface ChainStep {
  name: string;
  giver?: string;
  zone?: string;
  faction?: string;
  races?: string[];
  classes?: string[];
}

export interface QuestChains {
  build: string;
  generatedAt: string;
  steps: Record<string, ChainStep>;
  chains: Record<string, number[][]>;
}

export interface NextStep extends Pick<ChainStep, 'name' | 'giver' | 'zone'> {
  inLog: boolean;
  started: boolean;
  left: number;
}

export type ChainPlayer = Pick<
  Character,
  'faction' | 'race' | 'class' | 'questsInProgress' | 'completedQuests'
>;

export function nextStep(
  { chains, steps }: QuestChains,
  quest: number,
  player: ChainPlayer,
): NextStep | null {
  if (!player.completedQuests || !chains[quest]) return null;
  const done = new Set(player.completedQuests.map(({ id }) => id));
  const active = new Map(player.questsInProgress.map((quest) => [quest.id, quest]));
  const isOpen = (id: number) => {
    const { faction, races, classes } = steps[id];
    return (
      (!faction || faction === player.faction) &&
      (!races || races.includes(player.race)) &&
      (!classes || classes.includes(player.class))
    );
  };
  const path = chains[quest].map((ids) => ids.filter(isOpen)).filter((ids) => ids.length);
  const reached = path.findLastIndex((ids) => ids.some((id) => done.has(id) || active.has(id)));
  const missing = path.slice(Math.max(reached, 0)).flatMap((ids, index, rest) => {
    const finished = new Set(ids.filter((id) => done.has(id)).map((id) => steps[id].name));
    const open = ids.filter((id) => !finished.has(steps[id].name));
    return open.length ? [{ open, left: rest.length - index }] : [];
  });
  if (!missing.length) return null;
  const [{ open, left }] = missing;
  const id = open.find((id) => active.has(id)) ?? open.find((id) => steps[id].giver) ?? open[0];
  const { name, giver, zone } = steps[id];
  return {
    name,
    giver,
    zone: active.get(id)?.area ?? zone,
    inLog: active.has(id),
    started: reached >= 0,
    left,
  };
}
