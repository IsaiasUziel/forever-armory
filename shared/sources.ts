import { TRAINER_CLASSES, trainersFor } from './trainers';
import type { Character, Language } from './types';

const text = {
  en: {
    apiTitle: 'Forever API community findings',
    apiNote: 'Community findings, not an official API contract.',
    spellbookTitle: 'WCLBox Forever spellbook',
    spellbookNote:
      'Community spellbook reference for all classes; trainer availability still needs in-game verification.',
    classTitle: (name: string) => `Classic ${name} reference`,
    classNote:
      'Classic reference only. Training, talents, and routes must be confirmed for Forever.',
    trainerTitle: (name: string) => `${name} — Classic trainer`,
    trainerNote: (className: string, city: string) =>
      `Classic ${className} trainer in ${city}. Forever availability is unverified.`,
  },
  es: {
    apiTitle: 'Hallazgos de la comunidad sobre la API de Forever',
    apiNote: 'Hallazgos de la comunidad, no un contrato oficial de la API.',
    spellbookTitle: 'Libro de hechizos de Forever en WCLBox',
    spellbookNote:
      'Referencia comunitaria de hechizos de todas las clases; confirma en el juego qué enseña cada instructor.',
    classTitle: (name: string) => `Referencia Classic de ${name}`,
    classNote:
      'Solo referencia de Classic. Confirma entrenamiento, talentos y rutas en Forever.',
    trainerTitle: (name: string) => `${name} — instructor de Classic`,
    trainerNote: (className: string, city: string) =>
      `Instructor de ${className} en ${city} según Classic. Sin verificar en Forever.`,
  },
};

/** Sources relevant to this character only: its class, faction, and race. */
export function guideSourcesFor(
  character: Pick<Character, 'class' | 'race' | 'faction'>,
  language: Language = 'en',
) {
  const t = text[language];
  const slug = character.class.toLowerCase();
  return [
    {
      id: 'forever-api',
      title: t.apiTitle,
      url: 'https://us.forums.blizzard.com/en/blizzard/t/wow-forever-api-what-works-so-far-plus-a-ts-client/60334',
      note: t.apiNote,
    },
    {
      id: 'forever-spellbook',
      title: t.spellbookTitle,
      url: 'https://wowforever.wclbox.com',
      note: t.spellbookNote,
    },
    ...(TRAINER_CLASSES.includes(character.class)
      ? [
          {
            id: `classic-${slug}`,
            title: t.classTitle(character.class),
            url: `https://www.wowhead.com/classic/guide/classes/${slug}/leveling-tips`,
            note: t.classNote,
          },
        ]
      : []),
    ...trainersFor(character)
      .slice(0, 2)
      .map((trainer) => ({
        id: trainer.id,
        title: t.trainerTitle(trainer.name),
        url: trainer.url,
        note: t.trainerNote(character.class, trainer.city),
      })),
  ];
}
