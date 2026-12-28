import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { ArrowRight, ChevronDown, LoaderCircle, RefreshCw, Shield } from 'lucide-react';
import {
  collectedDrops,
  dropSource,
  enemyLand,
  improvedSlots,
  inReach,
  mayVary,
  openSlots,
  reviewLoot,
  slotSource,
  wearCollected,
  type CollectedDrop,
  type DungeonReview,
  type LootCatalog,
  type LootItem,
  type RatedDrop,
  type StatChange,
} from '../../shared/dungeon-loot';
import { parseCharacterPath } from '../../shared/character-path';
import { emptySlotArt } from '../../shared/game-art';
import {
  RATING_PER_PERCENT,
  SCHOOLS,
  STAT_KEYS,
  wornStats,
  type ItemStats,
  type StatKey,
} from '../../shared/item-stats';
import { lootEquipment } from '../../shared/loot-equipment';
import { nextUpgrade } from '../../shared/loot-outlook';
import { likelyPlaystyle, playstylesFor, type Playstyle } from '../../shared/playstyles';
import type { Character, EquipmentItem } from '../../shared/types';
import { useI18n } from '../i18n';
import { dataDate } from '../lib/dates';
import { useDungeonData } from '../lib/use-dungeon-data';
import { DungeonSheet } from './DungeonSheet';
import { ItemDialog } from './ItemDialog';
import { useItemTooltip } from './ItemTooltip';
import { NAVIGATE_EVENT } from './Link';

const QUICK_PICKS = 3;
const COMMON_RESISTANCES = new Set<StatKey>(
  SCHOOLS.filter((school) => school !== 'holy').map((school) => `${school}Resistance` as const),
);
const PERCENT_STATS = new Set<StatKey>(['dodge', 'parry', 'block']);

function useStatText() {
  const { t, lang } = useI18n();
  return (key: ShownKey, value: number, signed = true) => {
    const percent = PERCENT_STATS.has(key as StatKey);
    const size = Math.abs(
      percent ? value / RATING_PER_PERCENT[key as keyof typeof RATING_PER_PERCENT] : value,
    ).toLocaleString(lang, { maximumFractionDigits: 1 });
    const sign = value < 0 ? '−' : signed ? '+' : '';
    return `${sign}${size}${percent ? '%' : ''} ${t.dungeons.stats[key]}`;
  };
}

type ShownKey = StatKey | 'spellPower' | 'allResistances';

interface ShownStat {
  key: ShownKey;
  value: number;
}

function merged(entries: StatChange[]): ShownStat[] {
  const damage = entries.find(({ key }) => key === 'spellDamage');
  const healing = entries.find(({ key }) => key === 'healing');
  const both = damage && healing && damage.value === healing.value;
  const resistances = entries.filter(({ key }) => COMMON_RESISTANCES.has(key));
  const [{ value: resistance } = { value: 0 }] = resistances;
  const allResistances =
    resistances.length === COMMON_RESISTANCES.size &&
    resistances.every(({ value }) => value === resistance);
  const shown = [...entries]
    .filter(({ key }) => !allResistances || !COMMON_RESISTANCES.has(key))
    .sort((a, b) => STAT_KEYS.indexOf(a.key) - STAT_KEYS.indexOf(b.key))
    .flatMap((entry): ShownStat[] =>
      !both || (entry !== damage && entry !== healing)
        ? [entry]
        : entry === damage
          ? [{ key: 'spellPower', value: entry.value }]
          : [],
    );
  return allResistances ? [...shown, { key: 'allResistances', value: resistance }] : shown;
}

const listed = (stats: ItemStats): StatChange[] =>
  Object.entries(stats).map(([key, value]) => ({ key: key as StatKey, value }));

function StatLine({ stats, none }: { stats: ItemStats; none: string }) {
  const statText = useStatText();
  const entries = merged(listed(stats));
  return (
    <p className="loot-stats">
      {entries.length
        ? entries
            .map(({ key, value }) => statText(key, value, key !== 'armor' && key !== 'dps'))
            .join(' · ')
        : none}
    </p>
  );
}

function Icon({ src, anchor }: { src?: string; anchor?: RefObject<HTMLSpanElement | null> }) {
  return (
    <span className="item-icon" ref={anchor}>
      {src ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          onError={(event) => {
            event.currentTarget.style.display = 'none';
          }}
        />
      ) : (
        <Shield size={18} />
      )}
    </span>
  );
}

interface ItemCards {
  character: Character;
  catalog: LootCatalog;
  style: Playstyle;
  shownDungeon: string;
  open: (item: EquipmentItem) => void;
  mark: (item: number, collected: boolean) => void;
  openDungeon: (id: string) => void;
}

const ItemCardsContext = createContext<ItemCards | null>(null);

function useItemCards(): ItemCards {
  const cards = useContext(ItemCardsContext);
  if (!cards) throw new Error('Item cards need their provider');
  return cards;
}

function Piece({ drop }: { drop: RatedDrop }) {
  const { t } = useI18n();
  const { character, catalog, open } = useItemCards();
  const { piece, slot, bosses, fromLevel } = drop;
  const item = useMemo(
    () => lootEquipment(drop, catalog.sets, character),
    [drop, catalog, character],
  );
  const { anchor, triggerProps, tooltip } = useItemTooltip(item, 'right', open);
  return (
    <div className={`loot-piece quality-${piece.quality.toLowerCase()}`}>
      <Icon src={item.icon} anchor={anchor} />
      <div className="loot-copy">
        <small>
          {[t.slots[slot], pieceType(piece)].filter(Boolean).join(' · ')}
          {fromLevel !== null && (
            <span className="loot-level">{t.dungeons.fromLevel(fromLevel)}</span>
          )}
        </small>
        <button className="item-name loot-name" lang="en" {...triggerProps}>
          {piece.name}
        </button>
        <StatLine stats={piece.stats} none={t.dungeons.noStats} />
        {mayVary(piece) && <p className="loot-effect">{t.dungeons.mayVary}</p>}
        {piece.effects?.map((effect) => (
          <p className="loot-effect" lang="en" key={effect}>
            {effect}
          </p>
        ))}
        <p className="loot-source">
          <span lang={bosses.length ? 'en' : undefined}>
            {dropSource(bosses, t.dungeons.sources)}
          </span>
        </p>
      </div>
      {tooltip}
    </div>
  );
}

function linkedDungeon(): string | null {
  const onDungeons = parseCharacterPath(window.location.pathname)?.tab === 'dungeons';
  return (onDungeons && window.location.hash.slice(1)) || null;
}

function usePickedDungeon(): [string | null, (id: string) => void] {
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    const follow = () => setPicked((current) => linkedDungeon() ?? current);
    follow();
    window.addEventListener('popstate', follow);
    window.addEventListener(NAVIGATE_EVENT, follow);
    return () => {
      window.removeEventListener('popstate', follow);
      window.removeEventListener(NAVIGATE_EVENT, follow);
    };
  }, []);
  return [
    picked,
    (id) => {
      window.history.replaceState(null, '', `#${id}`);
      setPicked(id);
    },
  ];
}

const pieceType = ({ type }: LootItem) => (type === 'Miscellaneous' ? '' : type);

function Worn({ item }: { item: EquipmentItem }) {
  const { t } = useI18n();
  const { open } = useItemCards();
  const { anchor, triggerProps, tooltip } = useItemTooltip(item, 'right', open);
  return (
    <div className={`loot-worn quality-${item.quality.toLowerCase()}`}>
      <Icon src={item.icon} anchor={anchor} />
      <div className="loot-copy">
        <small>{t.dungeons.wearing}</small>
        <button className="item-name loot-name" lang="en" {...triggerProps}>
          {item.name}
        </button>
        <StatLine stats={wornStats(item)} none={t.dungeons.noStats} />
        {item.details?.spells.map((effect) => (
          <p className="loot-effect" lang="en" key={effect}>
            {effect}
          </p>
        ))}
      </div>
      {tooltip}
    </div>
  );
}

function useAdvice() {
  const { t } = useI18n();
  return ({ slot, replaces, advice, verdict }: RatedDrop) =>
    slot === 'OFF_HAND' && replaces[0]?.slot === 'MAIN_HAND'
      ? t.dungeons.needsOneHander
      : advice
        ? t.dungeons.advice[advice]
        : t.dungeons.verdicts[verdict];
}

function Outlook({ drop }: { drop: RatedDrop }) {
  const { t } = useI18n();
  const { character, catalog, style, shownDungeon, openDungeon } = useItemCards();
  const next = useMemo(
    () => nextUpgrade(drop, catalog, character, style),
    [drop, catalog, character, style],
  );
  if (!next) return <p className="loot-outlook">{t.dungeons.outlook.none}</p>;
  const { piece, dungeon, level, immediate } = next;
  return (
    <div className="loot-outlook">
      <p>
        {!immediate
          ? t.dungeons.outlook.until(level)
          : drop.fromLevel === null
            ? t.dungeons.outlook.now
            : t.dungeons.outlook.sameLevel}
      </p>
      <div className="loot-next">
        <p>
          {!immediate && `${t.dungeons.outlook.then} `}
          <span lang="en" className={`quality-text-${piece.quality.toLowerCase()}`}>
            {piece.name}
          </span>
        </p>
        {dungeon.id === shownDungeon ? (
          <span className="muted">{t.dungeons.outlook.here}</span>
        ) : (
          <button className="text-button" lang="en" onClick={() => openDungeon(dungeon.id)}>
            {dungeon.name}
            <ArrowRight size={15} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

function Changes({ drop }: { drop: RatedDrop }) {
  const { t } = useI18n();
  const { mark } = useItemCards();
  const advice = useAdvice();
  const statText = useStatText();
  return (
    <div className="loot-result">
      <strong className={`loot-verdict is-${drop.advice ?? drop.verdict}`}>{advice(drop)}</strong>
      {drop.replaces.length > 0 && drop.verdict !== 'worn' && (
        <ul className="loot-changes" aria-label={t.dungeons.change}>
          {merged(drop.changes).map(({ key, value }) => (
            <li key={key} className={value > 0 ? 'is-gain' : 'is-loss'}>
              {statText(key, value)}
            </li>
          ))}
        </ul>
      )}
      {drop.averageHit && drop.verdict !== 'worn' && (
        <p className="loot-capped">
          {t.dungeons.averageHit(drop.averageHit.next, drop.averageHit.current)}
        </p>
      )}
      {drop.capped.length > 0 && drop.verdict !== 'worn' && (
        <p className="loot-capped">
          {t.dungeons.capped(drop.capped.map((key) => t.dungeons.stats[key]))}
        </p>
      )}
      {(drop.verdict === 'better' || drop.verdict === 'empty') &&
        drop.advice !== 'covered' && <Outlook drop={drop} />}
      {drop.verdict !== 'worn' && (
        <label className="loot-mark">
          <input
            type="checkbox"
            checked={drop.collected}
            aria-label={`${t.dungeons.collected}: ${drop.piece.name}`}
            onChange={(event) => mark(drop.item, event.target.checked)}
          />
          {t.dungeons.collected}
        </label>
      )}
    </div>
  );
}

function CollectedList({
  drops,
  onPick,
}: {
  drops: CollectedDrop[];
  onPick: (id: string) => void;
}) {
  const { t } = useI18n();
  const advice = useAdvice();
  if (!drops.length) return null;
  return (
    <section className="loot-open" aria-labelledby="loot-collected-title">
      <h3 id="loot-collected-title">
        {t.dungeons.collectedTitle} ({drops.length})
      </h3>
      <ul>
        {drops.map(({ dungeon, drop }) => (
          <li key={drop.item}>
            <span>{t.slots[drop.slot]}</span>
            <div className="loot-kept">
              <span lang="en" className={`quality-text-${drop.piece.quality.toLowerCase()}`}>
                {drop.piece.name}
              </span>
              <span className="muted">
                {drop.fromLevel === null ? advice(drop) : t.dungeons.fromLevel(drop.fromLevel)}
              </span>
              <button className="text-button" onClick={() => onPick(dungeon.id)}>
                {dungeon.name}
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            </div>
          </li>
        ))}
      </ul>
      <p className="hint">{t.dungeons.collectedHint}</p>
    </section>
  );
}

function LootList({ drops }: { drops: RatedDrop[] }) {
  const { t } = useI18n();
  return (
    <ul className="loot-list">
      {drops.map((drop) => (
        <li key={drop.item} className="loot-row">
          <Piece drop={drop} />
          <div className="loot-current">
            {drop.replaces.length ? (
              drop.replaces.map((item) => <Worn key={item.slot} item={item} />)
            ) : (
              <div className="loot-worn empty-slot">
                <Icon src={emptySlotArt(drop.slot)} />
                <div className="loot-copy">
                  <small>{t.slots[drop.slot]}</small>
                  <span className="item-name">{t.character.empty}</span>
                </div>
              </div>
            )}
          </div>
          <Changes drop={drop} />
        </li>
      ))}
    </ul>
  );
}

function EmptySlotSources({
  slots,
  reviews,
  onPick,
}: {
  slots: string[];
  reviews: DungeonReview[];
  onPick: (id: string) => void;
}) {
  const { t } = useI18n();
  if (!slots.length) return null;
  return (
    <section className="loot-open" aria-labelledby="loot-open-title">
      <h3 id="loot-open-title">{t.dungeons.openTitle}</h3>
      <ul>
        {slots.map((slot) => {
          const source = slotSource(reviews, slot);
          return (
            <li key={slot}>
              <span>{t.slots[slot]}</span>
              {source ? (
                <button className="text-button" onClick={() => onPick(source.dungeon.id)}>
                  {source.dungeon.name}
                  {source.fromLevel === null
                    ? ` (${source.dungeon.levels.join('–')})`
                    : ` · ${t.dungeons.fromLevel(source.fromLevel)}`}
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              ) : (
                <span className="muted">{t.dungeons.openNone}</span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function DungeonsTab({
  character,
  active,
  collected,
  onCollected,
  playstyle,
  onPlaystyle,
}: {
  character: Character;
  active: boolean;
  collected: ReadonlySet<number>;
  onCollected: (items: ReadonlySet<number>) => void;
  playstyle: string | null;
  onPlaystyle: (playstyle: string) => void;
}) {
  const { t, lang } = useI18n();
  const { data, failed, retry } = useDungeonData(active);
  const catalog = data?.loot;
  const heading = useRef<HTMLHeadingElement>(null);
  const styles = playstylesFor(character.class);
  const [opened, setOpened] = useState<EquipmentItem | null>(null);
  const [picked, setPicked] = usePickedDungeon();
  const style = styles.find(({ id }) => id === playstyle) ?? likelyPlaystyle(character);
  const ranked = useMemo(
    () => (catalog && style ? reviewLoot(catalog, character, style, collected) : []),
    [catalog, character, style, collected],
  );

  if (failed)
    return (
      <section className="panel padded" role="alert">
        <p>{t.dungeons.failed}</p>
        <button className="button quiet" onClick={retry}>
          <RefreshCw size={16} aria-hidden="true" /> {t.dungeons.retry}
        </button>
      </section>
    );
  if (!data || !catalog || !style || !ranked.length)
    return (
      <section className="panel padded" role="status">
        <p className="muted">
          {style ? (
            <>
              <LoaderCircle className="spin" size={16} aria-hidden="true" /> {t.dungeons.loading}
            </>
          ) : (
            t.dungeons.noStyle
          )}
        </p>
      </section>
    );

  const review = ranked.find(({ dungeon }) => dungeon.id === picked) ?? ranked[0];
  const { dungeon, suited, others } = review;
  const near = ranked.filter((entry) => inReach(entry.dungeon, character.level));
  const picks = near
    .filter(
      (entry) =>
        improvedSlots(entry).length && enemyLand(entry.dungeon, character) !== 'city',
    )
    .slice(0, QUICK_PICKS);
  const covered = new Set(suited.map(({ slot }) => slot));
  const missing = openSlots(
    wearCollected(character, catalog.items, style, collected),
  ).filter((slot) => !covered.has(slot));
  const byLevel = [...ranked].sort((a, b) => a.dungeon.levels[0] - b.dungeon.levels[0]);
  const openDungeon = (id: string) => {
    setPicked(id);
    heading.current?.focus();
  };
  const mark = (item: number, isCollected: boolean) => {
    const marked = new Set(collected);
    if (isCollected) marked.add(item);
    else marked.delete(item);
    onCollected(marked);
    setPicked(dungeon.id);
  };
  const option = (entry: DungeonReview) => (
    <option key={entry.dungeon.id} value={entry.dungeon.id}>
      {entry.dungeon.name} · {entry.dungeon.levels.join('–')}
      {improvedSlots(entry).length > 0 && ` · ${t.dungeons.slots(improvedSlots(entry).length)}`}
    </option>
  );

  return (
    <ItemCardsContext
      value={{
        character, catalog, style, shownDungeon: dungeon.id, open: setOpened, mark, openDungeon,
      }}
    >
      <section className="panel padded" aria-labelledby="dungeons-title">
        <header className="section-head">
          <h2 id="dungeons-title" ref={heading} tabIndex={-1}>{t.dungeons.title}</h2>
          <p className="muted">
            <span className="hint-hover">{t.character.inspectHover}</span>
            <span className="hint-touch">{t.character.inspect}</span>
          </p>
        </header>
        <div className="loot-controls">
          <label>
            {t.dungeons.dungeon}
            <select value={dungeon.id} onChange={(event) => setPicked(event.target.value)}>
              {near.length > 0 && (
                <optgroup label={t.dungeons.near}>
                  {byLevel.filter((entry) => near.includes(entry)).map(option)}
                </optgroup>
              )}
              <optgroup label={t.dungeons.far}>
                {byLevel.filter((entry) => !near.includes(entry)).map(option)}
              </optgroup>
            </select>
          </label>
          <label>
            {t.dungeons.style}
            <select
              value={style.id}
              onChange={(event) => onPlaystyle(event.target.value)}
            >
              {styles.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name[lang]}
                </option>
              ))}
            </select>
          </label>
        </div>
        {picks.length > 0 && (
          <div className="loot-picks" role="group" aria-label={t.dungeons.picks}>
            <span className="muted">{t.dungeons.picks}</span>
            {picks.map((entry) => (
              <button
                key={entry.dungeon.id}
                className="button quiet"
                aria-pressed={entry === review}
                onClick={() => setPicked(entry.dungeon.id)}
              >
                {entry.dungeon.name}
                <span>{t.dungeons.slots(improvedSlots(entry).length)}</span>
              </button>
            ))}
          </div>
        )}
        <DungeonSheet
          review={review}
          catalog={data.sheets}
          loot={catalog}
          style={style}
          collected={collected}
          character={character}
          onOpen={setOpened}
        />
        <h3 className="group-title loot-title">{t.dungeons.suited(dungeon.name)}</h3>
        {suited.length ? (
          <>
            <p className="muted">
              {suited.length > 1 && `${t.dungeons.order} `}
              {t.dungeons.outlook.scope}
            </p>
            <LootList drops={suited} />
          </>
        ) : (
          <p className="muted">{t.dungeons.noneSuited}</p>
        )}
        <EmptySlotSources slots={missing} reviews={ranked} onPick={openDungeon} />
        {others.length > 0 && (
          <details className="disclosure loot-others" key={dungeon.id}>
            <summary>
              {t.dungeons.others(others.length)} <ChevronDown size={15} aria-hidden="true" />
            </summary>
            <LootList drops={others} />
          </details>
        )}
        <CollectedList drops={collectedDrops(ranked)} onPick={openDungeon} />
        <p className="hint">
          {t.dungeons.note} {t.dungeons.outlook.note}{' '}
          {t.dataFrom(dataDate(lang, data.loot.generatedAt))}
        </p>
      </section>
      <ItemDialog item={opened} onClose={() => setOpened(null)} />
    </ItemCardsContext>
  );
}
