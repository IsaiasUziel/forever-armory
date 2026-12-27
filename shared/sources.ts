import { ENDGAME_SOURCES, isMaxLevel } from './endgame';
import { TRAINER_CLASSES, trainersFor } from './trainers';
import type { Character, Language } from './types';

const text = {
  en: {
    apiTitle: 'Forever API community findings',
    apiNote: 'Community findings, not an official API contract.',
    spellbookTitle: 'WCLBox Forever spellbook',
    spellbookNote:
      'Community spellbook reference for all classes; trainer availability still needs in-game verification.',
    itemsTitle: 'WCLBox Forever items',
    itemsNote:
      'Community reference for item levels and crafted armor, read from the game client. Hotfixes can change them.',
    questsTitle: 'WCLBox Forever quests',
    questsNote:
      'Community reference for quest levels and places. The experience easier quests lose follows what Forever players measured; Blizzard has not confirmed it.',
    lootTitle: 'WCLBox Forever dungeons',
    lootNote:
      'Community reference for Forever items. The list of what each boss drops comes from the wowsims project.',
    blizzardTitles: {
      raids: 'Blizzard: raids now live',
      onyxia: 'Blizzard: raid overview and Onyxia attunement',
      pvp: 'Blizzard: PvP ranks and rewards',
      battleground: 'Blizzard: Darkspear Islands',
    },
    blizzardNote: 'Official Forever article. Later hotfixes can change details.',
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
    itemsTitle: 'Objetos de Forever en WCLBox',
    itemsNote:
      'Referencia comunitaria de niveles de objeto y armaduras fabricables, leída del cliente del juego. Los ajustes pueden cambiarlos.',
    questsTitle: 'Misiones de Forever en WCLBox',
    questsNote:
      'Referencia comunitaria de niveles y lugares de las misiones. La experiencia que pierden las más fáciles sigue lo que midieron jugadores de Forever; Blizzard no lo ha confirmado.',
    lootTitle: 'Mazmorras de Forever en WCLBox',
    lootNote:
      'Referencia comunitaria de objetos de Forever. La lista de lo que suelta cada jefe viene del proyecto wowsims.',
    blizzardTitles: {
      raids: 'Blizzard: bandas ya disponibles',
      onyxia: 'Blizzard: resumen de bandas y acceso a Onyxia',
      pvp: 'Blizzard: rangos y recompensas PvP',
      battleground: 'Blizzard: Darkspear Islands',
    },
    blizzardNote: 'Artículo oficial de Forever. Los ajustes posteriores pueden cambiar detalles.',
    classTitle: (name: string) => `Referencia Classic de ${name}`,
    classNote:
      'Solo referencia de Classic. Confirma entrenamiento, talentos y rutas en Forever.',
    trainerTitle: (name: string) => `${name} — instructor de Classic`,
    trainerNote: (className: string, city: string) =>
      `Instructor de ${className} en ${city} según Classic. Sin verificar en Forever.`,
  },
};

export function guideSourcesFor(
  character: Pick<Character, 'class' | 'race' | 'faction'> & { level?: number },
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
    {
      id: 'forever-loot',
      title: t.lootTitle,
      url: 'https://wowforever.wclbox.com/en/fuben',
      note: t.lootNote,
    },
    ...(isMaxLevel(character.level ?? 0)
      ? []
      : [
          {
            id: 'forever-items',
            title: t.itemsTitle,
            url: 'https://wowforever.wclbox.com/en/wupin',
            note: t.itemsNote,
          },
          {
            id: 'forever-quests',
            title: t.questsTitle,
            url: 'https://wowforever.wclbox.com/en/renwu',
            note: t.questsNote,
          },
        ]),
    ...(isMaxLevel(character.level ?? 0)
      ? (Object.keys(ENDGAME_SOURCES) as (keyof typeof ENDGAME_SOURCES)[]).map(
          (id) => ({
            id: `blizzard-${id}`,
            title: t.blizzardTitles[id],
            url: ENDGAME_SOURCES[id],
            note: t.blizzardNote,
          }),
        )
      : []),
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
