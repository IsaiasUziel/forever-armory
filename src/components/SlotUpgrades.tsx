import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Bookmark, ChevronDown, LoaderCircle, RefreshCw, X } from 'lucide-react';
import {
  filterUpgrades,
  GEAR_GROUPS,
  gearFile,
  inGroup,
  reviewSlot,
  usefulFilters,
  type GearCatalog,
  type Upgrade,
  type UpgradeFilter,
} from '../../shared/gear-upgrades';
import { isEnemyCity, upgradesIn, zoneCounts, zoneFinder } from '../../shared/gear-zones';
import { lootEquipment } from '../../shared/loot-equipment';
import { gearPlaystyle, playstyleAt, type Playstyle } from '../../shared/playstyles';
import { lossesBeyond, lostBonuses, type LostBonus } from '../../shared/set-bonuses';
import type { QuestChains } from '../../shared/quest-chains';
import type { Character } from '../../shared/types';
import { useI18n } from '../i18n';
import { dataDate } from '../lib/dates';
import { useEnchants } from '../lib/use-enchants';
import { useGearCatalogs } from '../lib/use-gear-catalog';
import { useQuestChains } from '../lib/use-quest-chains';
import { useWayText } from '../lib/use-way-text';
import { EnchantPicks } from './EnchantPicks';
import { EffectNote } from './EffectNote';
import { ItemIcon, mainGains, merged, useStatText } from './GearStats';
import { GoalToggle, type GoalMarks } from './GoalToggle';
import { ItemTooltipBody, useItemTooltip } from './ItemTooltip';
import { LootNote } from './LootNote';
import { SetLossDetail, SetLossMark } from './SetLoss';

const FIRST_ROWS = 3;
const MOST_ROWS = 20;

interface ListProps {
  catalog: GearCatalog;
  character: Character;
  style: Playstyle;
  fromLog?: boolean;
  knownLoss?: LostBonus[];
  chains?: QuestChains | null;
}

const isPlain = ({ rating: { piece } }: Upgrade) =>
  piece.quality === 'COMMON' || piece.quality === 'UNCOMMON';

export function UpgradeRow({
  upgrade,
  catalog,
  character,
  style,
  fromLog,
  knownLoss = [],
  chains,
  control,
  footer,
  place,
}: ListProps & {
  upgrade: Upgrade;
  control: ReactNode;
  footer?: ReactNode;
  place?: string | null;
}) {
  const { t } = useI18n();
  const statText = useStatText();
  const { title, facts } = useWayText(catalog, character, chains);
  const { rating, ways, suffix } = upgrade;
  const { piece, replaces, changes, capped, averageHit, effect, wornEffects, verdict } = rating;
  const [first] = ways;
  const lost = lossesBeyond(rating.lostBonuses, knownLoss);
  const item = useMemo(
    () => lootEquipment(rating, catalog.sets, character),
    [rating, catalog, character],
  );
  const way = first ? title(first) : t.goals.noWay;
  const quest = first?.source.kind === 'quest' ? catalog.quests[first.source.quest].name : way;
  const source = fromLog
    ? `${t.slots[rating.slot]} · ${quest}`
    : place === undefined
      ? way
      : [t.slots[rating.slot], ...(way === place || first?.anyWing?.instance === place ? [] : [way])].join(' · ');
  const gains =
    verdict === 'check' ? [] : mainGains(rating, playstyleAt(style, character.level));
  return (
    <li className={`loot-row quality-${piece.quality.toLowerCase()}`}>
      {control}
      <details className="loot-piece">
        <summary>
          <span className="loot-peek">
            <ItemIcon src={item.icon} />
            <span className="loot-copy">
              <span className="item-name" lang="en">
                {piece.name}
              </span>
              <small>
                {source}
                {first?.inLog && !fromLog && <LootNote>{t.upgrades.inLog}</LootNote>}
                {first && first.fromLevel !== null && (
                  <LootNote>{t.dungeons.fromLevel(first.fromLevel)}</LootNote>
                )}
                <SetLossMark lost={lost} />
              </small>
            </span>
          </span>
          <span className={`loot-gain is-${verdict}`}>
            {gains.length
              ? gains.map(({ key, value }) => <span key={key}>{statText(key, value)}</span>)
              : effect && verdict !== 'check'
                ? t.dungeons.byEffect
                : t.dungeons.verdicts[verdict]}
          </span>
          <ChevronDown size={18} aria-hidden="true" />
        </summary>
        <div className="loot-body">
          <div className="upgrade-ways">
            {ways.length > 0 && <h4>{t.upgrades.gets}</h4>}
            <ul>
              {ways.map((way, index) => (
                <li key={index}>
                  <strong>{title(way)}</strong>
                  {facts(way, isPlain(upgrade)).map((fact) => (
                    <small key={fact}>{fact}</small>
                  ))}
                </li>
              ))}
            </ul>
            {suffix && <p>{t.upgrades.suffix}</p>}
            {replaces.length > 0 && (
              <>
                <h4>{t.dungeons.change}</h4>
                <ul className="loot-changes">
                  {merged(changes).map(({ key, value }) => (
                    <li key={key} className={value > 0 ? 'is-gain' : 'is-loss'}>
                      {statText(key, value)}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <EffectNote effect={effect} wornEffects={wornEffects} />
            {averageHit && <p>{t.dungeons.averageHit(averageHit.next, averageHit.current)}</p>}
            {capped.length > 0 && (
              <p>{t.dungeons.capped(capped.map((key) => t.dungeons.stats[key]))}</p>
            )}
            <SetLossDetail lost={lost} />
            {footer}
          </div>
          <div className="upgrade-card" lang="en">
            <ItemTooltipBody item={item} />
          </div>
        </div>
      </details>
    </li>
  );
}

function Rows({ upgrades, goals, onGoals, ...props }: ListProps & GoalMarks & { upgrades: Upgrade[] }) {
  const { character } = props;
  return (
    <ul className="loot-list">
      {upgrades.map((upgrade) => (
        <UpgradeRow
          key={upgrade.rating.item}
          upgrade={upgrade}
          control={<GoalToggle rating={upgrade.rating} {...{ character, goals, onGoals }} />}
          {...props}
        />
      ))}
    </ul>
  );
}

export function UpgradeGroup({
  title,
  upgrades,
  ...props
}: ListProps & GoalMarks & { title: string; upgrades: Upgrade[] }) {
  const { t } = useI18n();
  const first = upgrades.slice(0, upgrades.length === FIRST_ROWS + 1 ? undefined : FIRST_ROWS);
  const rest = upgrades.slice(first.length, MOST_ROWS);
  return (
    <section className="upgrade-group">
      <h3>{title}</h3>
      <Rows upgrades={first} {...props} />
      {rest.length > 0 && (
        <details className="disclosure loot-more">
          <summary>
            {t.upgrades.more(rest.length)} <ChevronDown size={15} aria-hidden="true" />
          </summary>
          <Rows upgrades={rest} {...props} />
        </details>
      )}
    </section>
  );
}

function PieceTile({
  upgrade,
  catalog,
  character,
  isPicked,
  onPick,
}: Pick<ListProps, 'catalog' | 'character'> & {
  upgrade: Upgrade;
  isPicked: boolean;
  onPick: () => void;
}) {
  const { rating } = upgrade;
  const item = useMemo(
    () => lootEquipment(rating, catalog.sets, character),
    [rating, catalog, character],
  );
  const { anchor, triggerProps, tooltip } = useItemTooltip(item, 'right', onPick);
  return (
    <li className={`quality-${rating.piece.quality.toLowerCase()}`}>
      <button
        {...triggerProps}
        className="piece-tile"
        aria-pressed={isPicked}
        aria-label={rating.piece.name}
        onClick={onPick}
      >
        <ItemIcon src={item.icon} anchor={anchor} />
      </button>
      {tooltip}
    </li>
  );
}

function PieceTiles({ upgrades, ...props }: ListProps & GoalMarks & { upgrades: Upgrade[] }) {
  const { catalog, character } = props;
  const [picked, setPicked] = useState<number | null>(null);
  const shown = upgrades.filter(({ rating }) => rating.item === picked);
  return (
    <>
      <ul className="piece-tiles">
        {upgrades.map((upgrade) => {
          const { item } = upgrade.rating;
          const isPicked = item === picked;
          return (
            <PieceTile
              key={item}
              {...{ upgrade, catalog, character, isPicked }}
              onPick={() => setPicked(isPicked ? null : item)}
            />
          );
        })}
      </ul>
      {shown.length > 0 && <Rows upgrades={shown} {...props} />}
    </>
  );
}

function FilterRow({
  filters,
  filter,
  onChoose,
}: {
  filters: UpgradeFilter[];
  filter: UpgradeFilter | null;
  onChoose: (filter: UpgradeFilter | null) => void;
}) {
  const { t } = useI18n();
  const row = useRef<HTMLDivElement>(null);
  const picked = useRef<HTMLButtonElement>(null);
  const [hasMore, setHasMore] = useState(false);
  const checkEnd = () => {
    if (!row.current) return;
    const { scrollWidth, clientWidth, scrollLeft } = row.current;
    setHasMore(scrollWidth - clientWidth - scrollLeft > 1);
  };
  useEffect(() => {
    if (!row.current) return;
    const observer = new ResizeObserver(checkEnd);
    observer.observe(row.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!row.current || !picked.current) return;
    const { offsetLeft, offsetWidth } = picked.current;
    const start = offsetLeft - row.current.offsetLeft;
    row.current.scrollLeft = start - (row.current.clientWidth - offsetWidth) / 2;
  }, [filter]);
  return (
    <div
      ref={row}
      className={`upgrade-filter${hasMore ? ' has-more' : ''}`}
      role="group"
      aria-label={t.upgrades.filter}
      onScroll={checkEnd}
    >
      {[null, ...filters].map((entry) => (
        <button
          key={entry ?? 'all'}
          ref={filter === entry ? picked : undefined}
          className="button quiet"
          aria-pressed={filter === entry}
          onClick={() => onChoose(entry)}
        >
          {entry ? t.upgrades.filters[entry] : t.upgrades.all}
        </button>
      ))}
    </div>
  );
}

function ZoneField({
  character,
  zones,
  zone,
  onZone,
}: {
  character: Character;
  zones: [string, number][];
  zone: string | null;
  onZone: (zone: string | null) => void;
}) {
  const { t } = useI18n();
  const isListed = zones.some(([name]) => name === zone);
  const listed = zone && !isListed ? [[zone, 0] as const, ...zones] : zones;
  const enemyCities = listed.filter(([name]) => isEnemyCity(name, character));
  const option = ([name, count]: readonly [string, number]) => (
    <option key={name} value={name} lang="en">
      {count ? `${name} (${count})` : name}
    </option>
  );
  return (
    <label className="zone-field">
      {t.upgrades.zone}
      <select value={zone ?? ''} onChange={(event) => onZone(event.target.value || null)}>
        <option value="">{t.upgrades.anyZone}</option>
        {listed.filter((entry) => !enemyCities.includes(entry)).map(option)}
        {enemyCities.length > 0 && (
          <optgroup label={t.upgrades.enemyCities}>{enemyCities.map(option)}</optgroup>
        )}
      </select>
    </label>
  );
}

export function SlotUpgradeList({
  slot,
  collected,
  chosen,
  onChoose,
  zone,
  onZone,
  ...props
}: ListProps &
  GoalMarks & {
    slot: string;
    collected: ReadonlySet<number>;
    chosen: UpgradeFilter | null;
    onChoose: (filter: UpgradeFilter | null) => void;
    zone: string | null;
    onZone: (zone: string | null) => void;
  }) {
  const { t, lang } = useI18n();
  const { catalog, character, style, chains } = props;
  const { upgrades, unrated } = useMemo(
    () => reviewSlot(catalog, character, style, slot, collected),
    [catalog, character, style, slot, collected],
  );
  const { zones, near, nearUnrated } = useMemo(() => {
    const zonesOf = zoneFinder(catalog, character, chains);
    const inZone = (pieces: Upgrade[]) => (zone ? upgradesIn(zone, pieces, zonesOf) : pieces);
    return {
      zones: zoneCounts(upgrades, unrated, zonesOf),
      near: inZone(upgrades),
      nearUnrated: inZone(unrated),
    };
  }, [catalog, character, chains, upgrades, unrated, zone]);
  const worn = character.equipment.find((item) => item.slot === slot);
  const knownLoss = worn ? lostBonuses([worn], []) : [];
  const filters = usefulFilters(near, catalog.quests);
  const filter = chosen && filters.includes(chosen) ? chosen : null;
  const pick = (pieces: Upgrade[]) =>
    filter ? filterUpgrades(pieces, filter, catalog.quests) : pieces;
  const shown = pick(near);
  const uncertain = pick(nearUnrated);
  return (
    <>
      <p className="muted">
        {(worn ? t.upgrades.basis : t.upgrades.emptyBasis)(style.name[lang])}
      </p>
      <SetLossDetail lost={knownLoss} />
      {upgrades.length > 0 && (
        <p className="muted">
          <Bookmark size={14} aria-hidden="true" /> {t.goals.markHint}
        </p>
      )}
      {(zones.length > 0 || zone) && <ZoneField {...{ character, zones, zone, onZone }} />}
      {filters.length > 0 && (
        <FilterRow filters={filters} filter={filter} onChoose={onChoose} />
      )}
      {!shown.length && <p className="upgrade-none">{zone ? t.upgrades.nothingIn(zone) : t.upgrades.nothing}</p>}
      {GEAR_GROUPS.map((group) => ({ group, upgrades: inGroup(shown, group) }))
        .filter((entry) => entry.upgrades.length)
        .map((entry) => (
          <UpgradeGroup
            key={`${zone}-${filter}-${entry.group}`}
            title={t.upgrades.groups[entry.group]}
            upgrades={entry.upgrades}
            knownLoss={knownLoss}
            {...props}
          />
        ))}
      {uncertain.length > 0 && (
        <details className="disclosure loot-more">
          <summary>
            {t.upgrades.unrated(uncertain.length)} <ChevronDown size={15} aria-hidden="true" />
          </summary>
          <PieceTiles upgrades={uncertain} knownLoss={knownLoss} {...props} />
        </details>
      )}
      <details className="loot-about">
        <summary>{t.dungeons.about}</summary>
        <ul>
          {t.upgrades.about.map((note) => (
            <li key={note}>{note}</li>
          ))}
          <li>{t.dataFrom(dataDate(lang, catalog.generatedAt))}</li>
        </ul>
      </details>
    </>
  );
}

export function SlotUpgrades({
  slot,
  character,
  playstyle,
  collected,
  goals,
  onGoals,
  onClose,
}: GoalMarks & {
  slot: string | null;
  character: Character;
  playstyle: string | null;
  collected: ReadonlySet<number>;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const [chosen, setChosen] = useState<UpgradeFilter | null>(null);
  const [zone, setZone] = useState<string | null>(null);
  const file = slot ? gearFile(slot) : undefined;
  const { catalogs, failed, retry } = useGearCatalogs(file ? [file] : []);
  const catalog = file && catalogs?.get(file);
  const enchants = useEnchants();
  const chains = useQuestChains(slot !== null);
  const worn = character.equipment.find((item) => item.slot === slot);
  const style = gearPlaystyle(character, playstyle);
  useEffect(() => {
    if (slot && !dialog.current?.open) dialog.current?.showModal();
  }, [slot]);
  return (
    <dialog
      ref={dialog}
      className="item-dialog upgrade-dialog"
      aria-labelledby="upgrades-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) dialog.current?.close();
      }}
    >
      {slot && (
        <>
          <button
            className="icon-button dialog-close"
            aria-label={t.upgrades.close}
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </button>
          <div className="dialog-item-head">
            <div>
              <span className="dialog-slot">{t.upgrades.kicker}</span>
              <h2 id="upgrades-title">{t.slots[slot]}</h2>
            </div>
          </div>
          {worn && (
            <div className={`loot-worn quality-${worn.quality.toLowerCase()}`}>
              <ItemIcon src={worn.icon} />
              <div className="loot-copy">
                <small>{t.dungeons.wearing}</small>
                <span className="item-name" lang="en">
                  {worn.name}
                </span>
              </div>
            </div>
          )}
          {!style ? (
            <p className="muted">{t.dungeons.noStyle}</p>
          ) : failed ? (
            <div role="alert">
              <p>{t.upgrades.failed}</p>
              <button className="button quiet" onClick={retry}>
                <RefreshCw size={16} aria-hidden="true" /> {t.dungeons.retry}
              </button>
            </div>
          ) : catalog ? (
            <>
              {worn && enchants && (
                <EnchantPicks
                  key={`enchant-${slot}`}
                  catalog={enchants}
                  character={character}
                  style={style}
                  item={worn}
                  pieceLevel={catalog.items[worn.id]?.itemLevel}
                />
              )}
              <SlotUpgradeList
                key={slot}
                slot={slot}
                catalog={catalog}
                character={character}
                style={style}
                chains={chains}
                collected={collected}
                chosen={chosen}
                onChoose={setChosen}
                zone={zone}
                onZone={setZone}
                goals={goals}
                onGoals={onGoals}
              />
            </>
          ) : (
            <p className="muted" role="status">
              <LoaderCircle className="spin" size={16} aria-hidden="true" /> {t.upgrades.loading}
            </p>
          )}
        </>
      )}
    </dialog>
  );
}
