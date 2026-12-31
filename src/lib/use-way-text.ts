import { dropSource } from '../../shared/dungeon-loot';
import { recommendedLevel, type GearCatalog, type Way } from '../../shared/gear-upgrades';
import { nextStep, type QuestChains } from '../../shared/quest-chains';
import type { Character } from '../../shared/types';
import { gameText, useI18n } from '../i18n';

const STANDINGS = [
  '', 'Hated', 'Hostile', 'Unfriendly', 'Neutral', 'Friendly', 'Honored', 'Revered', 'Exalted',
];

export function useWayText(
  { quests, dungeons }: Pick<GearCatalog, 'quests' | 'dungeons'>,
  character: Character,
  chains: QuestChains | null = null,
) {
  const { t } = useI18n();
  const { ways: text } = t.upgrades;
  const { sheet, sources } = t.dungeons;
  const title = ({ source, anyWing }: Way): string => {
    switch (source.kind) {
      case 'quest':
        return text.quest(quests[source.quest].name);
      case 'dungeon':
        return anyWing ? text.anyWing(anyWing.instance) : dungeons[source.dungeon].name;
      case 'raid':
        return source.place;
      case 'creature':
        return text.creature(source.place);
      case 'world':
        return text.world;
      case 'crafted':
        return text.crafted(source.profession);
      case 'vendor':
        return text.vendor(source.name, source.place);
      case 'reputation':
        return text.reputation(
          source.reputation,
          gameText(t.endgame.standings, STANDINGS[source.standing]),
        );
      case 'pvp':
        return text.pvp;
    }
  };
  const advice = (way: Way): string[] => {
    const levels = recommendedLevel(way, { quests, dungeons }, character.level);
    return levels ? [text.recommended(levels)] : [];
  };
  const chainFacts = (quest: number): string[] | null => {
    const step = chains && nextStep(chains, quest, character);
    if (!step) return null;
    const { name, giver, zone, inLog, started, left } = step;
    const from = text.stepFrom(giver, zone);
    const lead = started ? text.nextStep : text.firstStep;
    return [
      inLog
        ? text.stepInLog(name)
        : !from && name === quests[quest].name
          ? sheet.afterPart
          : lead(name) + from,
      ...(left > 1 ? [text.stepsLeft(left)] : []),
    ];
  };
  const facts = (way: Way, plain: boolean): string[] => {
    const { source, group, inLog, area, after } = way;
    switch (source.kind) {
      case 'quest': {
        const quest = quests[source.quest];
        const place = [quest.giver, quest.zone].filter(Boolean).join(', ');
        return [
          ...(inLog
            ? area
              ? [area]
              : []
            : (chainFacts(source.quest) ?? [
                quest.giver ? sheet.starts(place) : sheet.noStart,
                ...(after ? [after === quest.name ? sheet.afterPart : sheet.after(after)] : []),
              ])),
          ...(quest.dungeon
            ? [text.questIn(quest.dungeon)]
            : quest.group
              ? [text.questGroup[quest.group]]
              : []),
          ...advice(way),
          ...(source.options ? [sheet.choice(source.options)] : []),
        ];
      }
      case 'dungeon':
      case 'raid':
        return [...advice(way), dropSource(source.bosses, sources)];
      case 'creature':
        return [dropSource(source.names, sources), ...(group === 'luck' ? [text.worldHint] : [])];
      case 'world':
        return [text.worldHint];
      case 'crafted':
        return group === 'luck'
          ? [text.craftedHint]
          : group === 'effort'
            ? [text.recipeHint]
            : [];
      case 'vendor':
        return plain ? [] : [text.vendorHint];
      case 'pvp':
        return source.ranked ? [text.ranked] : [];
      case 'reputation':
        return [];
    }
  };
  return { title, facts };
}
