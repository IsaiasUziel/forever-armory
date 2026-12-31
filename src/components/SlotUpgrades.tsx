import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Bookmark, ChevronDown, LoaderCircle, RefreshCw, X } from 'lucide-react';
import { dropSource } from '../../shared/dungeon-loot';
import {
  comingFrom,
  GEAR_GROUPS,
  gearFile,
  inGroup,
  reviewSlot,
  SOURCE_FAMILIES,
  type GearCatalog,
  type SourceFamily,
  type Upgrade,
  type Way,
} from '../../shared/gear-upgrades';
import { lootEquipment } from '../../shared/loot-equipment';
import { gearPlaystyle, playstyleAt, type Playstyle } from '../../shared/playstyles';
import { lossesBeyond, lostBonuses, type LostBonus } from '../../shared/set-bonuses';
import type { Character } from '../../shared/types';
import { gameText, useI18n } from '../i18n';
import { dataDate } from '../lib/dates';
import { useGearCatalogs } from '../lib/use-gear-catalog';
import { ItemIcon, mainGains, merged, useStatText } from './GearStats';
import { GoalToggle, type GoalMarks } from './GoalToggle';
import { ItemTooltipBody } from './ItemTooltip';
import { SetLossDetail, SetLossMark } from './SetLoss';

const FIRST_ROWS = 3;
const MOST_ROWS = 20;
const STANDINGS = [
  '', 'Hated', 'Hostile', 'Unfriendly', 'Neutral', 'Friendly', 'Honored', 'Revered', 'Exalted',
];

interface ListProps {
  catalog: GearCatalog;
  character: Character;
  style: Playstyle;
  fromLog?: boolean;
  knownLoss?: LostBonus[];
}

function useWayText({ quests, dungeons }: GearCatalog) {
  const { t } = useI18n();
  const { ways: text } = t.upgrades;
  const { sheet, sources } = t.dungeons;
  const title = ({ source, anyWing }: Way): string => {
    switch (source.kind) {
      case 'quest':
        return text.quest(quests[source.quest].name);
      case 'dungeon':
        return anyWing ? text.anyWing(anyWing.instance) : dungeons[source.dungeon].name;
      case 'raid':
        return source.place;
      case 'creature':
        return text.creature(source.place);
      case 'world':
        return text.world;
      case 'crafted':
        return text.crafted(source.profession);
      case 'vendor':
        return text.vendor(source.name, source.place);
      case 'reputation':
        return text.reputation(
          source.reputation,
          gameText(t.endgame.standings, STANDINGS[source.standing]),
        );
      case 'pvp':
        return text.pvp;
    }
  };
  const facts = ({ source, group, inLog, area, after }: Way, plain: boolean): string[] => {
    switch (source.kind) {
      case 'quest': {
        const quest = quests[source.quest];
        const place = [quest.giver, quest.zone].filter(Boolean).join(', ');
        return [
          ...(!inLog
            ? [quest.giver ? sheet.starts(place) : sheet.noStart]
            : area
              ? [area]
              : []),
          ...(after ? [after === quest.name ? sheet.afterPart : sheet.after(after)] : []),
          ...(quest.dungeon
            ? [text.questIn(quest.dungeon)]
            : quest.group
              ? [text.questGroup[quest.group]]
              : []),
          ...(source.options ? [sheet.choice(source.options)] : []),
        ];
      }
      case 'dungeon':
      case 'raid':
        return [dropSource(source.bosses, sources)];
      case 'creature':
        return [dropSource(source.names, sources), ...(group === 'luck' ? [text.worldHint] : [])];
      case 'world':
        return [text.worldHint];
      case 'crafted':
        return group === 'luck'
          ? [text.craftedHint]
          : group === 'effort'
            ? [text.recipeHint]
            : [];
      case 'vendor':
        return plain ? [] : [text.vendorHint];
      case 'pvp':
        return source.ranked ? [text.ranked] : [];
      case 'reputation':
        return [];
    }
  };
  return { title, facts };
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
  const { title, facts } = useWayText(catalog);
  const { rating, ways, suffix } = upgrade;
  const { piece, replaces, changes, capped, averageHit, verdict } = rating;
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
                {first?.inLog && !fromLog && <span className="loot-level">{t.upgrades.inLog}</span>}
                {first && first.fromLevel !== null && (
                  <span className="loot-level">{t.dungeons.fromLevel(first.fromLevel)}</span>
                )}
                <SetLossMark lost={lost} />
              </small>
            </span>
          </span>
          <span className={`loot-gain is-${verdict}`}>
            {gains.length
              ? gains.map(({ key, value }) => <span key={key}>{statText(key, value)}</span>)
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

export function SlotUpgradeList({
  slot,
  collected,
  ...props
}: ListProps & GoalMarks & { slot: string; collected: ReadonlySet<number> }) {
  const { t, lang } = useI18n();
  const { catalog, character, style } = props;
  const [family, setFamily] = useState<SourceFamily | null>(null);
  const { upgrades, unrated } = useMemo(
    () => reviewSlot(catalog, character, style, slot, collected),
    [catalog, character, style, slot, collected],
  );
  const worn = character.equipment.find((item) => item.slot === slot);
  const knownLoss = worn ? lostBonuses([worn], []) : [];
  const families = SOURCE_FAMILIES.filter((entry) => comingFrom(upgrades, entry).length);
  const shown = family ? comingFrom(upgrades, family) : upgrades;
  const uncertain = (family ? comingFrom(unrated, family) : unrated).slice(0, MOST_ROWS);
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
      {families.length > 1 && (
        <div className="upgrade-filter" role="group" aria-label={t.upgrades.filter}>
          {[null, ...families].map((entry) => (
            <button
              key={entry ?? 'all'}
              className="button quiet"
              aria-pressed={family === entry}
              onClick={() => setFamily(entry)}
            >
              {entry ? t.upgrades.families[entry] : t.upgrades.all}
            </button>
          ))}
        </div>
      )}
      {!shown.length && <p className="upgrade-none">{t.upgrades.nothing}</p>}
      {GEAR_GROUPS.map((group) => ({ group, upgrades: inGroup(shown, group) }))
        .filter((entry) => entry.upgrades.length)
        .map((entry) => (
          <UpgradeGroup
            key={`${family}-${entry.group}`}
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
          <Rows upgrades={uncertain} knownLoss={knownLoss} {...props} />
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
  const file = slot ? gearFile(slot) : undefined;
  const { catalogs, failed, retry } = useGearCatalogs(file ? [file] : []);
  const catalog = file && catalogs?.get(file);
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
            <SlotUpgradeList
              key={slot}
              slot={slot}
              catalog={catalog}
              character={character}
              style={style}
              collected={collected}
              goals={goals}
              onGoals={onGoals}
            />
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
