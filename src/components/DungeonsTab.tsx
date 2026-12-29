import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { ArrowRight, ChevronDown, Info, LoaderCircle, RefreshCw, Shield } from 'lucide-react';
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
  type StatKey,
} from '../../shared/item-stats';
import { lootEquipment } from '../../shared/loot-equipment';
import { nextUpgrade } from '../../shared/loot-outlook';
import { likelyPlaystyle, playstylesFor, worth, type Playstyle } from '../../shared/playstyles';
import type { Character, EquipmentItem } from '../../shared/types';
import { useI18n } from '../i18n';
import { dataDate } from '../lib/dates';
import { useDungeonData, type DungeonData } from '../lib/use-dungeon-data';
import { DungeonSheet } from './DungeonSheet';
import { ItemDialog } from './ItemDialog';
import { useItemTooltip } from './ItemTooltip';
import { NAVIGATE_EVENT } from './Link';

const QUICK_PICKS = 3;
const BEST_PIECES = 5;
const MAIN_GAINS = 2;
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

const statsBehind = ({ key, value }: ShownStat) =>
  key === 'spellPower'
    ? { spellDamage: value, healing: value }
    : key === 'allResistances'
      ? Object.fromEntries([...COMMON_RESISTANCES].map((resistance) => [resistance, value]))
      : { [key]: value };

function mainGains({ changes, capped, slot }: RatedDrop, style: Playstyle): ShownStat[] {
  const value = (gain: ShownStat) => worth(statsBehind(gain), style, slot);
  return merged(changes.filter((change) => change.value > 0 && !capped.includes(change.key)))
    .filter((gain) => value(gain) > 0)
    .sort((a, b) => value(b) - value(a))
    .slice(0, MAIN_GAINS);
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
    <details className="disclosure loot-open">
      <summary>
        {t.dungeons.collectedTitle} ({drops.length})
        <ChevronDown size={15} aria-hidden="true" />
      </summary>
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
      <p>{t.dungeons.collectedHint}</p>
    </details>
  );
}

function LootRow({ drop }: { drop: RatedDrop }) {
  const { t } = useI18n();
  const { character, catalog, style, open, mark } = useItemCards();
  const advice = useAdvice();
  const statText = useStatText();
  const { piece, slot, bosses, fromLevel, verdict, replaces } = drop;
  const item = useMemo(
    () => lootEquipment(drop, catalog.sets, character),
    [drop, catalog, character],
  );
  const {
    anchor,
    triggerProps: { onMouseEnter, onMouseLeave },
    tooltip,
  } = useItemTooltip(item, 'right', open);
  const improves = (verdict === 'better' || verdict === 'empty') && !drop.advice;
  const gains = improves ? mainGains(drop, style) : [];
  return (
    <li className={`loot-row quality-${piece.quality.toLowerCase()}`}>
      {verdict !== 'worn' && (
        <label className="action-check">
          <input
            type="checkbox"
            checked={drop.collected}
            aria-label={`${t.dungeons.collected}: ${piece.name}`}
            onChange={(event) => mark(drop.item, event.target.checked)}
          />
        </label>
      )}
      <details className="loot-piece">
        <summary>
          <span className="loot-peek" onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave}>
            <Icon src={item.icon} anchor={anchor} />
            <span className="loot-copy">
              <span className="item-name" lang="en">
                {piece.name}
              </span>
              <small>
                {t.slots[slot]}
                {fromLevel !== null && (
                  <span className="loot-level">{t.dungeons.fromLevel(fromLevel)}</span>
                )}
              </small>
            </span>
          </span>
          <span className={`loot-gain is-${drop.advice ?? verdict}`}>
            {gains.length
              ? gains.map(({ key, value }) => <span key={key}>{statText(key, value)}</span>)
              : advice(drop)}
          </span>
          <ChevronDown size={18} aria-hidden="true" />
        </summary>
        <div className="loot-body">
          <div className="loot-facts">
            <p>
              {pieceType(piece) && `${pieceType(piece)} · `}
              <span lang={bosses.length ? 'en' : undefined}>
                {dropSource(bosses, t.dungeons.sources)}
              </span>
            </p>
            {!Object.keys(piece.stats).length && <p>{t.dungeons.noStats}</p>}
            {mayVary(piece) && <p>{t.dungeons.mayVary}</p>}
            {verdict !== 'worn' &&
              replaces.map((worn) => <Worn key={worn.slot} item={worn} />)}
            <button
              className="button quiet"
              aria-label={`${t.dungeons.details}: ${piece.name}`}
              onClick={() => open(item)}
            >
              {t.dungeons.details}
            </button>
          </div>
          <Changes drop={drop} />
        </div>
      </details>
      {tooltip}
    </li>
  );
}

function LootList({ drops }: { drops: RatedDrop[] }) {
  return (
    <ul className="loot-list">
      {drops.map((drop) => (
        <LootRow key={drop.item} drop={drop} />
      ))}
    </ul>
  );
}

function SuitedLoot({ drops }: { drops: RatedDrop[] }) {
  const { t } = useI18n();
  const best = drops.length === BEST_PIECES + 1 ? drops : drops.slice(0, BEST_PIECES);
  const rest = drops.slice(best.length);
  return (
    <>
      <p className="muted">{t.dungeons.markHint}</p>
      <LootList drops={best} />
      {rest.length > 0 && (
        <details className="disclosure loot-more">
          <summary>
            {t.dungeons.showMore(rest.length)} <ChevronDown size={15} aria-hidden="true" />
          </summary>
          <LootList drops={rest} />
        </details>
      )}
    </>
  );
}

function AboutLoot({ generatedAt }: { generatedAt: string }) {
  const { t, lang } = useI18n();
  return (
    <details className="loot-about">
      <summary>
        <Info size={16} aria-hidden="true" /> <span>{t.dungeons.about}</span>
      </summary>
      <ul>
        {t.dungeons.notes.map((note) => (
          <li key={note}>{note}</li>
        ))}
        <li>{t.dataFrom(dataDate(lang, generatedAt))}</li>
      </ul>
    </details>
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

interface DungeonsProps {
  character: Character;
  collected: ReadonlySet<number>;
  onCollected: (items: ReadonlySet<number>) => void;
  onPlaystyle: (playstyle: string) => void;
}

export function DungeonLoot({
  data,
  style,
  character,
  collected,
  onCollected,
  onPlaystyle,
}: DungeonsProps & { data: DungeonData; style: Playstyle }) {
  const { t, lang } = useI18n();
  const catalog = data.loot;
  const heading = useRef<HTMLHeadingElement>(null);
  const styles = playstylesFor(character.class);
  const [opened, setOpened] = useState<EquipmentItem | null>(null);
  const [picked, setPicked] = usePickedDungeon();
  const ranked = useMemo(
    () => reviewLoot(catalog, character, style, collected),
    [catalog, character, style, collected],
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
          <AboutLoot generatedAt={catalog.generatedAt} />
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
        >
          <h4 className="group-title">{t.dungeons.suited}</h4>
          {suited.length ? (
            <SuitedLoot key={dungeon.id} drops={suited} />
          ) : (
            <p className="muted">{t.dungeons.noneSuited}</p>
          )}
          {others.length > 0 && (
            <details className="disclosure loot-more" key={`${dungeon.id}-others`}>
              <summary>
                {t.dungeons.others(others.length)} <ChevronDown size={15} aria-hidden="true" />
              </summary>
              <LootList drops={others} />
            </details>
          )}
        </DungeonSheet>
        <EmptySlotSources slots={missing} reviews={ranked} onPick={openDungeon} />
        <CollectedList drops={collectedDrops(ranked)} onPick={openDungeon} />
      </section>
      <ItemDialog item={opened} onClose={() => setOpened(null)} />
    </ItemCardsContext>
  );
}

export function DungeonsTab({
  active,
  playstyle,
  ...props
}: DungeonsProps & { active: boolean; playstyle: string | null }) {
  const { t } = useI18n();
  const { data, failed, retry } = useDungeonData(active);
  const { character } = props;
  const style =
    playstylesFor(character.class).find(({ id }) => id === playstyle) ??
    likelyPlaystyle(character);

  if (failed)
    return (
      <section className="panel padded" role="alert">
        <p>{t.dungeons.failed}</p>
        <button className="button quiet" onClick={retry}>
          <RefreshCw size={16} aria-hidden="true" /> {t.dungeons.retry}
        </button>
      </section>
    );
  if (!data || !style)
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
  return <DungeonLoot data={data} style={style} {...props} />;
}
