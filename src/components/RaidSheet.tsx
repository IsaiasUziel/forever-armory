import type { ReactNode } from 'react';
import { MapPin } from 'lucide-react';
import { isWanted, type DungeonReview, type LootCatalog } from '../../shared/dungeon-loot';
import { RAID_RESET, resetDay } from '../../shared/endgame';
import { raidReference } from '../../shared/raid-loot';
import type { Character, EquipmentItem } from '../../shared/types';
import { useI18n } from '../i18n';
import { BossList } from './DungeonSheet';

export function RaidSheet({
  review,
  loot,
  character,
  onOpen,
  children,
}: {
  review: DungeonReview;
  loot: LootCatalog;
  character: Character;
  onOpen: (item: EquipmentItem) => void;
  children?: ReactNode;
}) {
  const { t, lang } = useI18n();
  const { dungeon, suited } = review;
  const raid = raidReference(dungeon);
  const wanted = suited.filter(isWanted);
  const useful = (name: string) => wanted.filter(({ bosses }) => bosses.includes(name)).length;
  const bosses = [...new Set(dungeon.drops.flatMap((drop) => drop.bosses))]
    .sort((a, b) => useful(b) - useful(a) || a.localeCompare(b))
    .map((name) => ({ name }));
  return (
    <section className="sheet" aria-labelledby="sheet-title">
      <header aria-live="polite">
        <h3 id="sheet-title" lang="en">
          {dungeon.name}
        </h3>
        {raid && (
          <p className="sheet-facts">
            <span>
              <MapPin size={15} aria-hidden="true" /> <span lang="en">{raid.location}</span>
            </span>
            <span>{t.endgame.raid(raid.players, raid.bosses)}</span>
            {raid.requires && <span>{t.endgame.requires(raid.requires)}</span>}
            <span>
              {t.endgame.reset(
                resetDay(character.region, lang), RAID_RESET[character.region].time,
              )}
            </span>
          </p>
        )}
      </header>
      {children}
      <BossList
        title={t.dungeons.sheet.sources}
        bosses={bosses}
        review={review}
        character={character}
        sets={loot.sets}
        onOpen={onOpen}
      />
    </section>
  );
}
