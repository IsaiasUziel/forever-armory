import { need, SITE } from './item-reader';
import { dungeonOfQuest } from './quest-dungeons';
import { readQuest, type SiteQuest } from './quest-reader';
import { RAIDS } from '../shared/endgame';
import type { GearQuest, GearSource } from '../shared/gear-upgrades';
import type { StatKey } from '../shared/item-stats';

const LEVEL_CAP = 60;
const DUNGEON = 1;
const RAID = 2;
const NAMED_PLACES = 3;
const PROFESSIONS: Record<number, string> = {
  1: 'Alchemy', 2: 'Blacksmithing', 3: 'Enchanting', 4: 'Engineering', 5: 'Herbalism',
  8: 'Leatherworking', 9: 'Mining', 10: 'Skinning', 11: 'Tailoring',
};
const UNNAMED_SOURCES = new Set(['Trash', 'Multiple NPCs']);
const CLOSED_QUESTS = new Set([
  'seasonal', 'lunar-festival', 'darkmoon-faire', 'midsummer', 'invasion', 'ahnqiraj-war',
  'naxxramas', 'zulgurub', 'ahnqiraj', 'blackwing-lair', 'special', 'legendary', 'uncategorized',
]);
const QUEST_GROUPS: Record<string, GearQuest['group']> = {
  dungeon: 'dungeon', raid: 'raid', elite: 'elite',
};

export const FACTIONS: Record<number, string> = { 1: 'Alliance', 2: 'Horde' };
export const CLASSES: Record<number, string> = {
  1: 'Warrior', 2: 'Paladin', 3: 'Hunter', 4: 'Rogue', 5: 'Priest', 7: 'Shaman', 8: 'Mage',
  9: 'Warlock', 11: 'Druid',
};
export const SIM_STATS: Record<number, StatKey> = {
  0: 'strength', 1: 'agility', 2: 'stamina', 3: 'intellect', 4: 'healing', 5: 'spellDamage',
  6: 'arcaneDamage', 7: 'fireDamage', 8: 'frostDamage', 9: 'holyDamage', 10: 'natureDamage',
  11: 'shadowDamage', 12: 'spellPiercing', 13: 'spirit', 14: 'attackPower',
  15: 'rangedAttackPower', 17: 'hit', 18: 'crit', 19: 'haste', 21: 'expertise', 22: 'defense',
  23: 'block', 24: 'blockValue', 25: 'dodge', 26: 'parry', 27: 'armor', 28: 'armor', 31: 'mana5',
  32: 'arcaneResistance', 33: 'fireResistance', 34: 'frostResistance', 35: 'natureResistance',
  36: 'shadowResistance', 38: 'armor', 39: 'health5',
};

interface SimDrop {
  npcId?: number;
  zoneId?: number;
  otherName?: string;
}

export interface SimSource {
  quest?: { id: number };
  drop?: SimDrop;
  crafted?: { profession?: number };
  soldBy?: { npcName: string; zoneId: number; faction?: number };
  rep?: { repFactionId: number; repLevel: number; factionId?: number };
  pvp?: { rankGear?: boolean; faction?: number };
  trainer?: { npcName: string };
}

export interface SimPlaces {
  npcs: { id: number; name: string }[];
  zones: { id: number; name: string; instanceType?: number }[];
  factions: { id: number; name: string }[];
}

export function openSourceReader(
  release: string,
  main: SimPlaces,
  rest: Pick<SimPlaces, 'factions'>,
  dungeonSources?: ReadonlyMap<number, GearSource[]>,
) {
  const npcs = new Map(main.npcs.map(({ id, name }) => [id, name.replaceAll('\\"', '"').trim()]));
  const zones = new Map(main.zones.map((zone) => [zone.id, zone]));
  const reputations = new Map(
    [...rest.factions, ...main.factions].map(({ id, name }) => [id, name]),
  );
  const raids = new Set(RAIDS.map(({ name }) => name));
  const quests: Record<string, GearQuest> = {};
  const rewardChoices = new Map<number, Set<number>>();
  const skippedQuests = new Set<number>();

  async function readQuestSource(id: number, item: number): Promise<GearSource | null> {
    if (skippedQuests.has(id)) return null;
    if (!quests[id]) {
      const quest = await need<SiteQuest>(
        `${SITE}/_shuju/${release}/en/renwu/q/${id}.json`,
      ).catch(() => null);
      const inDungeon = quest?.cat.g === 'dungeon';
      if (!quest?.l || quest.l > LEVEL_CAP || quest.y === 'pvp' || CLOSED_QUESTS.has(quest.c)) {
        skippedQuests.add(id);
        return null;
      }
      const { experience: _, ...facts } = readQuest(quest, quest.l);
      const group = inDungeon ? 'dungeon' : QUEST_GROUPS[quest.y];
      const dungeon = dungeonOfQuest(id, group);
      quests[id] = { ...facts, ...(group ? { group } : {}), ...(dungeon ? { dungeon } : {}) };
      rewardChoices.set(id, new Set(quest.choose.map(({ i }) => i)));
    }
    const choices = rewardChoices.get(id)!;
    return {
      kind: 'quest',
      quest: id,
      ...(choices.size > 1 && choices.has(item) ? { options: choices.size } : {}),
    };
  }

  function readDrops(drops: SimDrop[], item: number): GearSource[] {
    const places = new Map<string, { kind: 'raid' | 'creature'; names: Set<string> }>();
    let world = false;
    for (const { npcId, zoneId, otherName } of drops) {
      const zone = zones.get(zoneId ?? 0);
      if (otherName === 'World Drop' || (!zone && !npcId)) {
        world = true;
        continue;
      }
      if (!zone || (dungeonSources && zone.instanceType === DUNGEON)) continue;
      if (zone.instanceType === RAID
        ? !raids.has(zone.name)
        : zone.instanceType && zone.instanceType !== DUNGEON) continue;
      const kind = zone.instanceType === RAID ? 'raid' : 'creature';
      const place = places.get(zone.name) ?? { kind, names: new Set<string>() };
      const name = npcs.get(npcId ?? 0) ?? otherName ?? '';
      if (name && !UNNAMED_SOURCES.has(name)) place.names.add(name);
      places.set(zone.name, place);
    }
    return [
      ...(dungeonSources?.get(item) ?? []),
      ...[...places].slice(0, NAMED_PLACES).map(([place, { kind, names }]): GearSource =>
        kind === 'raid'
          ? { kind, place, bosses: [...names] }
          : { kind, place, names: [...names] },
      ),
      ...(world ? [{ kind: 'world' } as const] : []),
    ];
  }

  function readVendors(sellers: NonNullable<SimSource['soldBy']>[]): GearSource[] {
    const bySide = new Map<string, GearSource>();
    for (const { npcName, zoneId, faction = 0 } of sellers) {
      const place = zones.get(zoneId)?.name;
      if (!place || bySide.has(FACTIONS[faction] ?? '')) continue;
      bySide.set(FACTIONS[faction] ?? '', {
        kind: 'vendor', name: npcName, place,
        ...(FACTIONS[faction] ? { faction: FACTIONS[faction] } : {}),
      });
    }
    return [...bySide.values()];
  }

  async function readSources(id: number, sources: SimSource[] = []): Promise<GearSource[]> {
    const found: GearSource[] = [];
    for (const { quest } of sources) {
      const source = quest && (await readQuestSource(quest.id, id));
      if (source) found.push(source);
    }
    found.push(...readDrops(sources.flatMap(({ drop }) => drop ?? []), id));
    for (const { crafted, rep, pvp } of sources) {
      const profession = PROFESSIONS[crafted?.profession ?? 0];
      if (profession) found.push({ kind: 'crafted', profession });
      const reputation = rep && reputations.get(rep.repFactionId);
      if (rep && reputation) {
        const faction = FACTIONS[rep.factionId ?? 0];
        found.push({
          kind: 'reputation', reputation, standing: rep.repLevel, ...(faction ? { faction } : {}),
        });
      }
      if (pvp) {
        const faction = FACTIONS[pvp.faction ?? 0];
        found.push({
          kind: 'pvp',
          ...(pvp.rankGear ? { ranked: true } : {}),
          ...(faction ? { faction } : {}),
        });
      }
    }
    const needsStanding = found.some(({ kind }) => kind === 'reputation' || kind === 'pvp');
    if (!needsStanding) found.push(...readVendors(sources.flatMap(({ soldBy }) => soldBy ?? [])));
    return found;
  }

  return { quests, skippedQuests, readSources };
}
