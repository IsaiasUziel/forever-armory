import type { QuestSummary } from '../shared/types';

const NAMED_PLACE = String.raw`(?:(?:el|la|las|los|the)\s+)?\p{Lu}[\p{L}\p{N}'’-]*(?:\s+(?:(?:de|del|el|la|las|los|of|the)\s+)*\p{Lu}[\p{L}\p{N}'’-]*)*`;
const UNNAMED_PLACE = String.raw`(?:(?:su|el|la) (?:área|zona) (?:actual|correspondiente)|(?:its|the) (?:current|corresponding) (?:area|zone))(?!\p{L})`;
const DELIVERY = /(?<!\p{L})(?:entreg|devuelv|deliver|turn in|hand in)/iu;

const escaped = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const placeKey = (name: string) => name.replace(/^(?:el|las?|los|the)\s+/i, '').toLowerCase();

export function withQuestZones(quests: QuestSummary[] = []): (text: string) => string {
  if (!quests.length) return (text) => text;
  const areas = new Map<string, string | undefined>();
  for (const { name, area } of quests) areas.set(name, areas.get(name) ?? area);
  const names = [...areas.keys()].sort((a, b) => b.length - a.length).map(escaped).join('|');
  const claims = new RegExp(
    `(?<![\\p{L}\\p{N}])(${names})([»"”]?\\s+(?:en|in)\\s+)(${NAMED_PLACE})`, 'gu',
  );
  const unnamed = new RegExp(
    `(?<![\\p{L}\\p{N}])(${names})([^.;:]*?)(\\s+(?:en|in)\\s+)${UNNAMED_PLACE}`, 'gu',
  );
  const withNamedPlace = (text: string) =>
    text.replace(unnamed, (_, quest: string, between: string, link: string) => {
      const isShared = [...areas.keys()].some((name) => between.includes(name));
      const area = isShared ? undefined : areas.get(quest);
      return `${quest}${between}${area ? `${link}${area}` : ''}`;
    });
  const withRightPlace = (text: string) =>
    text.replace(claims, (match, quest: string, link: string, place: string, start: number) => {
      const area = areas.get(quest);
      if (!area) return match;
      const [said, known] = [placeKey(place), placeKey(area)];
      const before = text.slice(0, start).split(/[.!?]\s/).at(-1)!;
      return said.includes(known) || known.includes(said) || DELIVERY.test(before)
        ? match
        : `${quest}${link}${area}`;
    });
  return (text) => withRightPlace(withNamedPlace(text));
}
