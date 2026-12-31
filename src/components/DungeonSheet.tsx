import { useMemo, type ReactNode } from 'react';
import { ChevronDown, MapPin } from 'lucide-react';
import {
  collectionOf,
  enemyLand,
  isWanted,
  type DungeonReview,
  type LootCatalog,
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
import type { Playstyle } from '../../shared/playstyles';
import { usefulRewards, type UsefulReward } from '../../shared/quest-rewards';
import type { Character, EquipmentItem } from '../../shared/types';
import { useI18n } from '../i18n';
import { GoalToggle, type GoalMarks } from './GoalToggle';
import { useItemTooltip } from './ItemTooltip';
import { SetLossMark } from './SetLoss';

interface ItemContext {
  character: Character;
  sets: Record<string, LootSet>;
  onOpen: (item: EquipmentItem) => void;
  marks?: GoalMarks;
}

interface QuestWithRewards extends QuestLead {
  useful: UsefulReward[];
}

const usefulFirst = (a: QuestWithRewards, b: QuestWithRewards) =>
  Number(!a.useful.length) - Number(!b.useful.length);

function Piece({
  drop,
  character,
  sets,
  onOpen,
  marks,
  isReward = false,
  options,
}: ItemContext & { drop: RatedDrop; isReward?: boolean; options?: number }) {
  const { t } = useI18n();
  const item = useMemo(() => lootEquipment(drop, sets, character), [drop, sets, character]);
  const { anchor, triggerProps, tooltip } = useItemTooltip(item, 'right', onOpen);
  return (
    <li className={`sheet-drop quality-${item.quality.toLowerCase()}`}>
      {marks && <GoalToggle rating={drop} character={character} {...marks} />}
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
          {isReward && `${t.dungeons.sheet.reward} · `}
          {t.slots[drop.slot]}
          {drop.fromLevel !== null && ` · ${t.dungeons.fromLevel(drop.fromLevel)}`}
          {options !== undefined && ` · ${t.dungeons.sheet.choice(options)}`}
          <SetLossMark lost={drop.lostBonuses} />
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
        <strong lang={boss ? 'en' : undefined}>{boss?.name ?? t.dungeons.sheet.others}</strong>
        {levels && <small>{t.dungeons.sheet.bossLevel(levels)}</small>}
        {boss?.rare && <small>{t.dungeons.sheet.rare}</small>}
      </p>
      {drops.length ? (
        <ul>
          {drops.map((drop) => (
            <Piece key={drop.item} drop={drop} {...items} />
          ))}
        </ul>
      ) : (
        <p className="sheet-detail">{status}</p>
      )}
    </li>
  );
}

function Quest({
  quest,
  active = false,
  ...items
}: ItemContext & { quest: QuestWithRewards; active?: boolean }) {
  const { t, lang } = useI18n();
  const { name, experience, giver, zone, after, fromLevel, useful } = quest;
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
      {useful.length > 0 && (
        <ul className="sheet-rewards" aria-label={t.dungeons.sheet.rewards}>
          {useful.map(({ drop, options }) => (
            <Piece key={drop.item} drop={drop} isReward options={options} {...items} />
          ))}
        </ul>
      )}
    </li>
  );
}

function QuestList({
  quests,
  ...props
}: ItemContext & { quests: QuestWithRewards[]; active?: boolean }) {
  return (
    <ul className="sheet-quests">
      {quests.map((quest) => (
        <Quest key={quest.id} quest={quest} {...props} />
      ))}
    </ul>
  );
}

export function BossList({
  title,
  bosses,
  review: { dungeon, suited },
  ...items
}: ItemContext & { title: string; bosses: SheetBoss[]; review: DungeonReview }) {
  const { t } = useI18n();
  const wanted = suited.filter(isWanted);
  const listed = new Set(bosses.map(({ name }) => name));
  const elsewhere = wanted.filter((drop) => !drop.bosses.some((boss) => listed.has(boss)));
  const lootStatus = (boss: string) =>
    dungeon.drops.some((drop) => drop.bosses.includes(boss))
      ? t.dungeons.sheet.nothing
      : t.dungeons.sheet.noLoot;
  return (
    <details className="disclosure sheet-part">
      <summary>
        <h4>{title}</h4>
        <small>{bosses.length}</small>
        <ChevronDown size={15} aria-hidden="true" />
      </summary>
      <ul className="sheet-bosses">
        {bosses.map((boss) => (
          <Boss
            key={boss.name}
            boss={boss}
            drops={wanted.filter((drop) => drop.bosses.includes(boss.name))}
            status={lootStatus(boss.name)}
            {...items}
          />
        ))}
        {elsewhere.length > 0 && <Boss boss={null} drops={elsewhere} {...items} />}
      </ul>
    </details>
  );
}

export function DungeonSheet({
  review,
  catalog,
  loot,
  style,
  collected,
  character,
  onOpen,
  goals,
  onGoals,
  children,
}: Pick<ItemContext, 'character' | 'onOpen'> & GoalMarks & {
  review: DungeonReview;
  catalog: DungeonCatalog;
  loot: LootCatalog;
  style: Playstyle;
  collected: ReadonlySet<number>;
  children?: ReactNode;
}) {
  const { t, lang } = useI18n();
  const { dungeon } = review;
  const quests = useMemo(() => {
    const found = reviewDungeonQuests(dungeon, catalog, character);
    const collection = collectionOf(character, loot.items, style, collected);
    const withRewards = (leads: QuestLead[]) =>
      leads
        .map((lead): QuestWithRewards => ({
          ...lead,
          useful: usefulRewards(lead, catalog.items, character, style, collection),
        }))
        .sort(usefulFirst);
    return {
      ...found,
      active: withRewards(found.active),
      ready: withRewards(found.ready),
      later: withRewards(found.later),
    };
  }, [dungeon, catalog, character, loot, style, collected]);
  const rewards = { character, onOpen, sets: catalog.sets, marks: { goals, onGoals } };
  const { place, bosses } = catalog.dungeons[dungeon.id];
  const { active, ready, later, experience } = quests;
  const unknownRewards = [...active, ...ready, ...later].filter(
    ({ unknownReward }) => unknownReward,
  ).length;
  const land = enemyLand(dungeon, character);
  const counts = [
    active.length > 0 && t.dungeons.sheet.counts.active(active.length),
    ready.length > 0 && t.dungeons.sheet.counts.ready(ready.length),
    later.length > 0 && t.dungeons.sheet.counts.later(later.length),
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
          <span>{t.dungeons.sheet.levels(dungeon.levels.join('–'))}</span>
        </p>
        {land && <p className="notice">{t.dungeons.sheet.enemy[land]}</p>}
      </header>
      {children}
      <details className="disclosure sheet-part">
        <summary>
          <h4>{t.dungeons.sheet.quests}</h4>
          <small>{counts.length ? counts.join(' · ') : 0}</small>
          <ChevronDown size={15} aria-hidden="true" />
        </summary>
        {!active.length && !ready.length && !later.length && (
          <p className="muted">{t.dungeons.sheet.noQuests}</p>
        )}
        {active.length > 0 && (
          <>
            <h5>{t.dungeons.sheet.active(active.length)}</h5>
            <QuestList quests={active} active {...rewards} />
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
            <QuestList quests={ready} {...rewards} />
          </>
        )}
        {later.length > 0 && (
          <details className="disclosure" key={dungeon.id}>
            <summary>
              {t.dungeons.sheet.later(later.length)}{' '}
              <ChevronDown size={15} aria-hidden="true" />
            </summary>
            <QuestList quests={later} {...rewards} />
          </details>
        )}
        {unknownRewards > 0 && (
          <p className="hint">{t.dungeons.sheet.unknownRewards(unknownRewards)}</p>
        )}
        {!quests.historyKnown && <p className="hint">{t.dungeons.sheet.noHistory}</p>}
        {quests.sharedWithWings && <p className="hint">{t.dungeons.sheet.wings}</p>}
      </details>
      <BossList
        title={t.dungeons.sheet.bosses}
        bosses={bosses}
        review={review}
        character={character}
        sets={loot.sets}
        onOpen={onOpen}
      />
    </section>
  );
}
