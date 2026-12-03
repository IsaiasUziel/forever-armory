import { TRAINER_CLASSES, trainersFor } from './trainers';
import type { Character } from './types';

const baseSources = [
  {
    id: 'forever-api',
    title: 'Forever API community findings',
    url: 'https://us.forums.blizzard.com/en/blizzard/t/wow-forever-api-what-works-so-far-plus-a-ts-client/60334',
    note: 'Community findings, not an official API contract.',
  },
  {
    id: 'forever-spellbook',
    title: 'WCLBox Forever spellbook',
    url: 'https://wowforever.wclbox.com',
    note: 'Community spellbook reference for all classes; trainer availability still needs in-game verification.',
  },
];

/** Sources relevant to this character only: its class, faction, and race. */
export function guideSourcesFor(
  character: Pick<Character, 'class' | 'race' | 'faction'>,
) {
  const slug = character.class.toLowerCase();
  return [
    ...baseSources,
    ...(TRAINER_CLASSES.includes(character.class)
      ? [
          {
            id: `classic-${slug}`,
            title: `Classic ${character.class} reference`,
            url: `https://www.wowhead.com/classic/guide/classes/${slug}/leveling-tips`,
            note: 'Classic reference only. Training, talents, and routes must be confirmed for Forever.',
          },
        ]
      : []),
    ...trainersFor(character)
      .slice(0, 2)
      .map((trainer) => ({
        id: trainer.id,
        title: `${trainer.name} — Classic trainer`,
        url: trainer.url,
        note: `Classic ${character.class} trainer in ${trainer.city}. Forever availability is unverified.`,
      })),
  ];
}
