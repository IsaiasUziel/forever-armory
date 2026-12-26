import { useMemo } from 'react';
import { ChevronDown, MapPin } from 'lucide-react';
import {
  enemyLand,
  isWanted,
  type DungeonReview,
  type LootSet,
  type RatedDrop,
} from '../../shared/dungeon-loot';
import {
  reviewDungeonQuests,
  type DungeonCatalog,
  type QuestLead,
  type SheetBoss,
} from '../../shared/dungeon-sheet';
import { lootEquipment } from '../../shared/loot-equipment';
import type { Character, EquipmentItem } from '../../shared/types';
import { useI18n } from '../i18n';
import { useItemTooltip } from './ItemTooltip';

interface ItemContext {
  character: Character;
  sets: Record<string, LootSet>;
  onOpen: (item: EquipmentItem) => void;
}

function BossDrop({ drop, character, sets, onOpen }: ItemContext & { drop: RatedDrop }) {
  const { t } = useI18n();
  const item = useMemo(() => lootEquipment(drop, sets, character), [drop, sets, character]);
  const { anchor, triggerProps, tooltip } = useItemTooltip(item, 'right', onOpen);
  return (
    <li className={`sheet-drop quality-${item.quality.toLowerCase()}`}>
      <span className="item-icon" ref={anchor}>
        <img
          src={item.icon}
          alt=""
          loading="lazy"
          onError={(event) => {
            event.currentTarget.style.display = 'none';
          }}
        />
      </span>
      <span>
        <button className="item-name loot-name" lang="en" {...triggerProps}>
          {item.name}
        </button>
        <small>
          {t.slots[drop.slot]}
          {drop.fromLevel !== null && ` · ${t.dungeons.fromLevel(drop.fromLevel)}`}
        </small>
      </span>
      {tooltip}
    </li>
  );
}

function Boss({
  boss,
  drops,
  status,
  ...items
}: ItemContext & { boss: SheetBoss | null; drops: RatedDrop[]; status?: string }) {
  const { t } = useI18n();
  const levels = boss?.level && [...new Set(boss.level)].join('–');
  return (
    <li className="sheet-boss">
      <p>
        <strong lang={boss ? 'en' : undefined}>{boss?.name ?? t.dungeons.trash}</strong>
        {levels && <small>{t.dungeons.sheet.bossLevel(levels)}</small>}
        {boss?.rare && <small>{t.dungeons.sheet.rare}</small>}
      </p>
      {drops.length ? (
        <ul>
          {drops.map((drop) => (
            <BossDrop key={drop.item} drop={drop} {...items} />
          ))}
        </ul>
      ) : (
        <p className="sheet-detail">{status}</p>
      )}
    </li>
  );
}

function Quest({ quest, active = false }: { quest: QuestLead; active?: boolean }) {
  const { t, lang } = useI18n();
  const { name, experience, giver, zone, after, fromLevel } = quest;
  const start = [giver, zone].filter(Boolean).join(', ');
  const details = active
    ? []
    : [
        fromLevel !== null && t.dungeons.fromLevel(fromLevel),
        after &&
          (after === name ? t.dungeons.sheet.afterPart : t.dungeons.sheet.after(after)),
        start ? t.dungeons.sheet.starts(start) : t.dungeons.sheet.noStart,
      ].filter(Boolean);
  return (
    <li className="sheet-quest">
      <span lang="en">{name}</span>
      {experience !== null && (
        <span className="quest-reward">{t.quests.xp(experience.toLocaleString(lang))}</span>
      )}
      {details.length > 0 && <p className="sheet-detail">{details.join(' · ')}</p>}
    </li>
  );
}

function QuestList({ quests, active }: { quests: QuestLead[]; active?: boolean }) {
  return (
    <ul className="sheet-quests">
      {quests.map((quest) => (
        <Quest key={quest.id} quest={quest} active={active} />
      ))}
    </ul>
  );
}

export function DungeonSheet({
  review: { dungeon, suited },
  catalog,
  ...items
}: ItemContext & { review: DungeonReview; catalog: DungeonCatalog }) {
  const { t, lang } = useI18n();
  const { character } = items;
  const quests = useMemo(
    () => reviewDungeonQuests(dungeon, catalog, character),
    [dungeon, catalog, character],
  );
  const { place, entryLevel, bosses } = catalog.dungeons[dungeon.id];
  const { active, ready, later, experience } = quests;
  const wanted = suited.filter(isWanted);
  const dropsOf = (boss: string | null) => wanted.filter((drop) => drop.boss === boss);
  const common = dropsOf(null);
  const lootStatus = (boss: string) => {
    if (!dungeon.drops.length) return undefined;
    return dungeon.drops.some((drop) => drop.boss === boss)
      ? t.dungeons.sheet.nothing
      : t.dungeons.sheet.noLoot;
  };
  const land = enemyLand(dungeon, character);
  const facts = [
    t.dungeons.sheet.levels(dungeon.levels.join('–')),
    entryLevel !== undefined && t.dungeons.sheet.entry(entryLevel),
  ].filter(Boolean);
  return (
    <section className="sheet" aria-labelledby="sheet-title">
      <header aria-live="polite">
        <h3 id="sheet-title" lang="en">
          {dungeon.name}
        </h3>
        <p className="sheet-facts">
          {place && (
            <span>
              <MapPin size={15} aria-hidden="true" /> <span lang="en">{place}</span>
            </span>
          )}
          {facts.map((fact) => (
            <span key={String(fact)}>{fact}</span>
          ))}
        </p>
        {land && <p className="notice">{t.dungeons.sheet.enemy[land]}</p>}
      </header>
      <div className="sheet-columns">
        <section aria-labelledby="sheet-quests-title">
          <h4 id="sheet-quests-title" className="group-title">
            {t.dungeons.sheet.quests}
          </h4>
          {!active.length && !ready.length && !later.length && (
            <p className="muted">{t.dungeons.sheet.noQuests}</p>
          )}
          {active.length > 0 && (
            <>
              <h5>{t.dungeons.sheet.active(active.length)}</h5>
              <QuestList quests={active} active />
              {active.length > 1 && experience > 0 && (
                <p className="sheet-detail">
                  {t.dungeons.sheet.total(experience.toLocaleString(lang))}
                </p>
              )}
            </>
          )}
          {ready.length > 0 && (
            <>
              <h5>{t.dungeons.sheet.ready(ready.length)}</h5>
              <QuestList quests={ready} />
            </>
          )}
          {later.length > 0 && (
            <details className="disclosure" key={dungeon.id}>
              <summary>
                {t.dungeons.sheet.later(later.length)}{' '}
                <ChevronDown size={15} aria-hidden="true" />
              </summary>
              <QuestList quests={later} />
            </details>
          )}
          {!quests.historyKnown && <p className="hint">{t.dungeons.sheet.noHistory}</p>}
          {quests.sharedWithWings && <p className="hint">{t.dungeons.sheet.wings}</p>}
        </section>
        <section aria-labelledby="sheet-bosses-title">
          <h4 id="sheet-bosses-title" className="group-title">
            {t.dungeons.sheet.bosses}
          </h4>
          <ul className="sheet-bosses">
            {bosses.map((boss) => (
              <Boss
                key={boss.name}
                boss={boss}
                drops={dropsOf(boss.name)}
                status={lootStatus(boss.name)}
                {...items}
              />
            ))}
            {common.length > 0 && <Boss boss={null} drops={common} {...items} />}
          </ul>
        </section>
      </div>
      <p className="hint">{t.dungeons.sheet.note}</p>
    </section>
  );
}
