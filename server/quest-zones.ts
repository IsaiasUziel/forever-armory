import type { QuestSummary } from '../shared/types';

const NAMED_PLACE = String.raw`(?:(?:el|la|las|los|the)\s+)?\p{Lu}[\p{L}\p{N}'’-]*(?:\s+(?:(?:de|del|el|la|las|los|of|the)\s+)*\p{Lu}[\p{L}\p{N}'’-]*)*`;
const DELIVERY = /(?<!\p{L})(?:entreg|devuelv|deliver|turn in|hand in)/iu;

const escaped = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const placeKey = (name: string) => name.replace(/^(?:el|las?|los|the)\s+/i, '').toLowerCase();

export function withQuestZones(quests: QuestSummary[] = []): (text: string) => string {
  const areas = new Map(quests.flatMap(({ name, area }) => (area ? [[name, area] as const] : [])));
  if (!areas.size) return (text) => text;
  const names = [...areas.keys()].sort((a, b) => b.length - a.length).map(escaped).join('|');
  const claims = new RegExp(
    `(?<![\\p{L}\\p{N}])(${names})([»"”]?\\s+(?:en|in)\\s+)(${NAMED_PLACE})`, 'gu',
  );
  return (text) =>
    text.replace(claims, (match, quest: string, link: string, place: string, start: number) => {
      const area = areas.get(quest)!;
      const [said, known] = [placeKey(place), placeKey(area)];
      const before = text.slice(0, start).split(/[.!?]\s/).at(-1)!;
      return said.includes(known) || known.includes(said) || DELIVERY.test(before)
        ? match
        : `${quest}${link}${area}`;
    });
}
