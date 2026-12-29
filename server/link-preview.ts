import { FIRST_POINT_LEVEL, type TalentPlan } from '../shared/talent-plan';
import type { CharacterSummary } from '../shared/types';
import type { TalentBranchNodes } from './blizzard';

export { parseCharacterPath } from '../shared/character-path';

const CRAWLERS =
  /Discordbot|Twitterbot|Slackbot|facebookexternalhit|WhatsApp|TelegramBot|LinkedInBot|redditbot/i;

export const wantsLinkPreview = (userAgent: string | undefined) =>
  CRAWLERS.test(userAgent ?? '');

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (char) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!,
  );

export interface SharedPlan {
  plan: TalentPlan;
  branches: TalentBranchNodes[];
}

export function branchSplit({ plan, branches }: SharedPlan): string {
  const branchOf = new Map(
    branches.flatMap(({ name, nodes }) => nodes.map((id) => [id, name] as const)),
  );
  const spent = new Map<string, number>();
  const points: [id: number, count: number][] = [
    ...Object.entries(plan.base.ranks).map(([id, rank]): [number, number] => [Number(id), rank]),
    ...plan.order.map((id): [number, number] => [id, 1]),
  ];
  for (const [id, count] of points) {
    const branch = branchOf.get(id);
    if (!branch) return '';
    spent.set(branch, (spent.get(branch) ?? 0) + count);
  }
  return branches
    .flatMap(({ name }) => (spent.get(name) ? [`${name} ${spent.get(name)}`] : []))
    .join(' / ');
}

function planTexts(character: CharacterSummary | null, shared: SharedPlan) {
  const { plan } = shared;
  const split = branchSplit(shared);
  const total = plan.base.total + plan.order.length;
  const owner = character
    ? ` Made for ${character.name} ${character.surname}, level ${character.level} ${character.race} ${character.class}.`
    : '';
  return {
    title: [
      ...(plan.name ? [`"${plan.name}"`] : []),
      character ? `${character.class} talent plan` : 'Talent plan',
      ...(split ? [split] : []),
    ].join(' · '),
    description: `${total === 1 ? '1 point' : `${total} points`}, up to level ${FIRST_POINT_LEVEL - 1 + total}.${owner} Open it to see which talent to take at each level.`,
  };
}

const characterTexts = (character: CharacterSummary) => ({
  title: `${character.name} ${character.surname} · Level ${character.level} ${character.race} ${character.class}`,
  description: `${character.faction} · Equipment, talents, quests and a personal plan for WoW Forever.`,
});

const SITE_TEXTS = {
  title: 'Forever Armory',
  description: 'Look up your WoW Forever character and plan what to do next.',
};

export function linkPreview(
  character: CharacterSummary | null,
  shared: SharedPlan | null = null,
): string {
  const { title, description } = shared
    ? planTexts(character, shared)
    : character
      ? characterTexts(character)
      : SITE_TEXTS;
  const tags: [string, string][] = [
    ['og:type', 'website'],
    ['og:site_name', 'Forever Armory'],
    ['og:title', title],
    ['og:description', description],
    ...(character?.avatar
      ? ([['og:image', character.avatar]] as [string, string][])
      : []),
    ['twitter:card', 'summary'],
  ];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><meta name="description" content="${escapeHtml(description)}">${tags
    .map(([property, content]) => `<meta property="${property}" content="${escapeHtml(content)}">`)
    .join('')}</head><body></body></html>`;
}
