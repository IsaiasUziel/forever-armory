import { ENDGAME_SOURCES, isMaxLevel } from './endgame';
import { PROFESSION_TRAINER_LIST } from './profession-ranks';
import { TRAINER_CLASSES, TRAINER_LIST, trainersFor } from './trainers';
import type { Character, Language } from './types';

const LISTED_TRAINERS = 2;

const text = {
  en: {
    apiTitle: 'What players found about the Forever API',
    apiNote: 'Players tested what Blizzard returns for Forever. It is not official documentation.',
    spellbookTitle: 'WCLBox Forever spellbook',
    spellbookNote:
      'Community reference for the spells of every class. Check in game what each trainer teaches.',
    itemsTitle: 'WCLBox Forever items',
    itemsNote:
      'Community reference for item levels and crafted armor, read from the game client. Hotfixes can change them.',
    questsTitle: 'WCLBox Forever quests',
    questsNote:
      'Community reference for quest levels and places. Forever players measured how much less experience easier quests give. Blizzard has not confirmed it.',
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
    classTitle: (name: string) => `Warcraft Tavern: leveling a ${name} in Forever`,
    classNote: 'Community guide written for Forever.',
    trainersTitle: 'Warcraft Tavern: class trainers in Forever',
    professionsTitle: 'Warcraft Tavern: profession trainers in Forever',
    professionsNote: 'Community list of who teaches each profession rank.',
    trainersNote: (trainers: string) => `Community list. For your class and faction: ${trainers}.`,
    trainer: (name: string, city: string) => `${name} in ${city}`,
  },
  es: {
    apiTitle: 'Lo que averiguaron los jugadores sobre la API de Forever',
    apiNote: 'Jugadores probaron qué devuelve Blizzard sobre Forever. No es documentación oficial.',
    spellbookTitle: 'Libro de hechizos de Forever en WCLBox',
    spellbookNote:
      'Referencia comunitaria de los hechizos de todas las clases. Confirma en el juego qué enseña cada instructor.',
    itemsTitle: 'Objetos de Forever en WCLBox',
    itemsNote:
      'Referencia comunitaria de niveles de objeto y armaduras fabricables, leída del cliente del juego. Los ajustes pueden cambiarlos.',
    questsTitle: 'Misiones de Forever en WCLBox',
    questsNote:
      'Referencia comunitaria de niveles y lugares de las misiones. Jugadores de Forever midieron cuánta experiencia menos dan las más fáciles. Blizzard no lo ha confirmado.',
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
    classTitle: (name: string) => `Warcraft Tavern: subir de nivel con ${name} en Forever`,
    classNote: 'Guía de la comunidad escrita para Forever.',
    trainersTitle: 'Warcraft Tavern: instructores de clase en Forever',
    professionsTitle: 'Warcraft Tavern: instructores de profesiones en Forever',
    professionsNote: 'Lista de la comunidad de quién enseña cada rango de profesión.',
    trainersNote: (trainers: string) => `Lista de la comunidad. Para tu clase y facción: ${trainers}.`,
    trainer: (name: string, city: string) => `${name} en ${city}`,
  },
};

export function guideSourcesFor(
  character: Pick<Character, 'class' | 'race' | 'faction'> & { level?: number },
  language: Language = 'en',
) {
  const t = text[language];
  const slug = character.class.toLowerCase();
  const trainers = trainersFor(character).slice(0, LISTED_TRAINERS);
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
    {
      id: 'forever-professions',
      title: t.professionsTitle,
      url: PROFESSION_TRAINER_LIST,
      note: t.professionsNote,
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
    ...(TRAINER_CLASSES.includes(character.class) && !isMaxLevel(character.level ?? 0)
      ? [
          {
            id: `forever-${slug}`,
            title: t.classTitle(character.class),
            url: `https://www.warcrafttavern.com/forever/guides/${slug}-leveling/`,
            note: t.classNote,
          },
        ]
      : []),
    ...(trainers.length
      ? [
          {
            id: 'forever-trainers',
            title: t.trainersTitle,
            url: TRAINER_LIST,
            note: t.trainersNote(trainers.map(({ name, city }) => t.trainer(name, city)).join(', ')),
          },
        ]
      : []),
  ];
}
