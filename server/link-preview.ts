import type { CharacterSummary } from '../shared/types';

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

export function linkPreview(character: CharacterSummary | null): string {
  const title = character
    ? `${character.name} ${character.surname} · Level ${character.level} ${character.race} ${character.class}`
    : 'Forever Armory';
  const description = character
    ? `${character.faction} · Equipment, talents, quests and a personal plan for WoW Forever.`
    : 'Look up your WoW Forever character and plan what to do next.';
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
