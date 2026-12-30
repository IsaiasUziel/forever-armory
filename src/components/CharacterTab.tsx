import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronsUp,
  Compass,
  Crosshair,
  Dumbbell,
  Flame,
  FlaskConical,
  Gem,
  Heart,
  Info,
  Lightbulb,
  PawPrint,
  Shield,
  ShieldPlus,
  Sparkle,
  Swords,
  Target,
  WandSparkles,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { characterPath } from '../../shared/character-path';
import { gearFile } from '../../shared/gear-upgrades';
import { emptySlotArt, treeArt } from '../../shared/game-art';
import { plannedPlaystyle, playstylesFor } from '../../shared/playstyles';
import type { Character, EquipmentItem } from '../../shared/types';
import { gameText, useI18n } from '../i18n';
import { planProgress } from '../lib/plan-progress';
import type { SavedPlan } from '../lib/storage';
import { useReachedGoals } from '../lib/use-reached-goals';
import type { VisitChanges } from '../lib/visits';
import type { NextTalents } from '../../shared/talent-plan';
import { leadBranch } from '../lib/talents';
import { useLongPress } from '../lib/use-long-press';
import { CharacterViewer } from './CharacterViewer';
import { GearGoals, type GoalsProps } from './GearGoals';
import { ItemDialog } from './ItemDialog';
import { canHover, useItemTooltip, type TooltipSide } from './ItemTooltip';
import { Link } from './Link';
import { NextTalent } from './NextTalents';
import { SinceLastVisit } from './SinceLastVisit';
import { SlotUpgrades } from './SlotUpgrades';

const leftSlots = ['HEAD', 'NECK', 'SHOULDER', 'BACK', 'CHEST', 'SHIRT', 'TABARD', 'WRIST'];
const rightSlots = ['HANDS', 'WAIST', 'LEGS', 'FEET', 'FINGER_1', 'FINGER_2', 'TRINKET_1', 'TRINKET_2'];

function weaponSlots(character: Character): string[] {
  const known = new Set([...leftSlots, ...rightSlots, 'MAIN_HAND', 'OFF_HAND']);
  return [
    'MAIN_HAND',
    'OFF_HAND',
    ...character.equipment
      .map((item) => item.slot)
      .filter((slot) => !known.has(slot)),
  ];
}

const WeakMark = () => (
  <span className="weak-mark" aria-hidden="true">
    <ChevronsUp size={14} strokeWidth={3} />
  </span>
);

export function GearSlot({
  slot,
  character,
  side,
  select,
  upgrade,
}: {
  slot: string;
  character: Character;
  side: TooltipSide;
  select: (item: EquipmentItem) => void;
  upgrade: (slot: string) => void;
}) {
  const { t } = useI18n();
  const item = character.equipment.find((entry) => entry.slot === slot);
  const label = t.slots[slot] ?? item?.slotName ?? slot;
  const usedByTwoHander =
    slot === 'OFF_HAND' &&
    character.equipment.some(
      (entry) => entry.slot === 'MAIN_HAND' && entry.twoHanded,
    );
  const emptyText = usedByTwoHander ? t.character.twoHanded : t.character.empty;
  const enchantment = item?.enchantments?.[0];
  const { anchor, triggerProps, tooltip } = useItemTooltip(item, side, select);
  const searchable = gearFile(slot) !== undefined && !usedByTwoHander;
  const isWeak = searchable && character.weakSlots?.includes(slot);
  const { held, pressProps } = useLongPress(() => searchable && upgrade(slot));
  return (
    <>
      <button
        className={`gear-slot ${item ? `quality-${item.quality.toLowerCase()}` : 'empty-slot'}`}
        {...triggerProps}
        {...pressProps}
        onClick={(event) => {
          if (held()) return;
          if (searchable && (!item || (event.detail > 0 && canHover()))) upgrade(slot);
          else triggerProps.onClick(event);
        }}
        onContextMenu={(event) => {
          if (!searchable) return;
          event.preventDefault();
          upgrade(slot);
        }}
        disabled={!item && !searchable}
        aria-label={[`${label}: ${item?.name ?? emptyText}`, enchantment, isWeak && t.character.weakSlot]
          .filter(Boolean)
          .join('. ')}
      >
        <span className="item-icon" ref={anchor}>
          {!item && emptySlotArt(slot) ? (
            <img src={emptySlotArt(slot)} alt="" loading="lazy" />
          ) : item?.icon ? (
            <img
              src={item.icon}
              alt=""
              loading="lazy"
              onError={(event) => {
                event.currentTarget.style.display = 'none';
              }}
            />
          ) : slot.includes('HAND') ? (
            <Swords size={19} />
          ) : slot.includes('FINGER') || slot.includes('NECK') ? (
            <Gem size={18} />
          ) : (
            <Shield size={18} />
          )}
        </span>
        {isWeak && <WeakMark />}
        <span className="item-copy">
          <small>{label}</small>
          <span className="item-name">{item?.name ?? emptyText}</span>
          {enchantment && <span className="item-enchant">{enchantment}</span>}
          {item && item.itemLevel !== null && (
            <span className="item-level">
              {t.character.itemLevel} {item.itemLevel}
            </span>
          )}
        </span>
      </button>
      {tooltip}
    </>
  );
}

function NextStep({
  character,
  plan,
}: {
  character: Character;
  plan: SavedPlan | null;
}) {
  const { t } = useI18n();
  const href = characterPath(character, 'guide');
  const next = plan && planProgress(plan).next;
  return (
    <aside className={`next-strip ${plan ? '' : 'is-empty'}`}>
      <Compass size={22} aria-hidden="true" />
      <p>
        {next ? (
          <>
            <span>{t.character.nextLabel}</span>
            <strong>{next.title}</strong>
          </>
        ) : (
          <strong>
            {plan ? t.character.allDone : t.character.noPlan(character.name)}
          </strong>
        )}
      </p>
      <Link className="button primary" href={href}>
        {next ? t.character.openPlan : t.character.buildPlan}
        <ArrowRight size={16} />
      </Link>
    </aside>
  );
}

const STAT_STYLE: Record<string, { icon: LucideIcon; tone: string }> = {
  Health: { icon: Heart, tone: 'health' },
  Mana: { icon: FlaskConical, tone: 'mana' },
  Rage: { icon: Flame, tone: 'rage' },
  Energy: { icon: Zap, tone: 'energy' },
  Focus: { icon: Crosshair, tone: 'energy' },
  Strength: { icon: Dumbbell, tone: 'strength' },
  Agility: { icon: PawPrint, tone: 'agility' },
  Stamina: { icon: ShieldPlus, tone: 'stamina' },
  Intellect: { icon: Lightbulb, tone: 'intellect' },
  Spirit: { icon: Sparkle, tone: 'spirit' },
  Armor: { icon: Shield, tone: 'armor' },
  'Attack power': { icon: Swords, tone: 'strength' },
  'Spell power': { icon: WandSparkles, tone: 'intellect' },
  'Melee crit': { icon: Crosshair, tone: 'crit' },
  'Spell crit': { icon: Target, tone: 'crit' },
};

function Stats({ character }: { character: Character }) {
  const { t, lang } = useI18n();
  return (
    <section className="panel stats-panel" aria-labelledby="stats-title">
      <h2 id="stats-title" className="details-title">
        {t.character.attributes}
      </h2>
      {character.stats.length ? (
        <dl className="stat-tiles">
          {character.stats.map((stat) => {
            const style = STAT_STYLE[stat.label] ?? {
              icon: Gem,
              tone: 'armor',
            };
            const Icon = style.icon;
            return (
              <div className={`stat-tile tone-${style.tone}`} key={stat.label}>
                <span className="stat-ring" aria-hidden="true">
                  <Icon size={20} strokeWidth={2.1} />
                </span>
                <dd>
                  {stat.value.toLocaleString(lang, {
                    maximumFractionDigits: 2,
                  })}
                  {stat.unit ?? ''}
                </dd>
                <dt>{gameText(t.stats, stat.label)}</dt>
              </div>
            );
          })}
        </dl>
      ) : (
        <p className="muted">{t.character.noAttributes}</p>
      )}
    </section>
  );
}

function SpecCard({
  character,
  playstyle,
  talents,
}: {
  character: Character;
  playstyle: string | null;
  talents: NextTalents | null;
}) {
  const { t, lang } = useI18n();
  const style =
    playstylesFor(character.class).length > 1
      ? plannedPlaystyle(character, playstyle)
      : undefined;
  const build = character.specialization;
  const branches = build?.branches ?? [];
  const lead = leadBranch(build);
  const art = lead && treeArt(character.class, lead.name);
  return (
    <section className="panel spec-card" aria-labelledby="spec-title">
      <h2 id="spec-title" className="details-title">
        {t.character.specialization}
      </h2>
      <div className="spec-main">
        <span
          className="spec-crest"
          aria-hidden="true"
          style={art ? ({ '--tree-art': `url(${art})` } as CSSProperties) : undefined}
        />
        <div>
          <strong>{lead ? lead.name : t.character.noSpec}</strong>
          {lead && <span>{t.character.pointsSpent(lead.spentPoints)}</span>}
          {style && <span className="spec-style">{t.character.playstyle(style.name[lang])}</span>}
        </div>
      </div>
      {(branches.filter((branch) => branch.spentPoints > 0).length > 1 ||
        Boolean(build?.unspentPoints)) && (
        <p className="spec-split">
          {branches.filter((branch) => branch.spentPoints > 0).length > 1 &&
            branches
              .map((branch) => `${branch.name} ${branch.spentPoints}`)
              .join(' / ')}
          {build?.unspentPoints ? (
            <span className="talent-balance has-points">
              {t.talents.unspent(build.unspentPoints)}
            </span>
          ) : null}
        </p>
      )}
      {talents && <NextTalent talents={talents} />}
      <Link className="text-link spec-link" href={characterPath(character, 'talents')}>
        {t.character.viewTalents} <ArrowRight size={15} />
      </Link>
    </section>
  );
}

export function CharacterTab({
  character,
  playstyle,
  plan,
  talents,
  changes,
  onDismissChanges,
  collected,
  goals,
  onCollected,
  onGoals,
}: {
  character: Character;
  playstyle: string | null;
  plan: SavedPlan | null;
  talents: NextTalents | null;
  changes: VisitChanges | null;
  onDismissChanges: () => void;
} & GoalsProps) {
  const { t } = useI18n();
  const [selected, setSelected] = useState<EquipmentItem | null>(null);
  const [searched, setSearched] = useState<string | null>(null);
  const reached = useReachedGoals(
    character,
    playstyle,
    goals,
    collected,
    changes?.level?.from,
  );
  const slot = (side: TooltipSide) => (name: string) => (
    <GearSlot
      key={name}
      slot={name}
      side={side}
      character={character}
      select={setSelected}
      upgrade={setSearched}
    />
  );
  const lead = leadBranch(character.specialization);
  const art = lead && treeArt(character.class, lead.name);
  return (
    <>
      <NextStep character={character} plan={plan} />
      {changes && (
        <SinceLastVisit
          changes={changes}
          reached={reached}
          onSelect={setSelected}
          onDismiss={onDismissChanges}
        />
      )}
      <section
        className="hero"
        aria-label={t.character.gear}
        style={art ? ({ '--hero-art': `url(${art})` } as CSSProperties) : undefined}
      >
        <div className="hero-stage">
          <div className="gear-column gear-left">{leftSlots.map(slot('right'))}</div>
          <CharacterViewer
            key={`${character.slug}-${character.fetchedAt}`}
            character={character}
          />
          <div className="gear-column gear-right">{rightSlots.map(slot('left'))}</div>
        </div>
        <div className="weapon-row">{weaponSlots(character).map(slot('top'))}</div>
        <p className="hint inspect-hint">
          <span className="hint-hover">{t.character.inspectHover}</span>
          <span className="hint-touch">{t.character.inspect}</span>
          {character.weakSlots?.length ? (
            <span className="weak-legend">
              <WeakMark /> {t.character.weakSlot}
            </span>
          ) : null}
        </p>
      </section>
      <GearGoals
        character={character}
        playstyle={playstyle}
        goals={goals}
        collected={collected}
        onGoals={onGoals}
        onCollected={onCollected}
      />
      <div className="character-details">
        <Stats character={character} />
        <SpecCard character={character} playstyle={playstyle} talents={talents} />
      </div>
      <details className="disclosure profile-limits">
        <summary>
          <Info size={15} /> {t.character.limits} <ChevronDown size={15} />
        </summary>
        <ul>
          {character.warnings.map((warning) => (
            <li key={warning}>{gameText(t.warnings, warning)}</li>
          ))}
          <li>{t.character.modelLimit}</li>
        </ul>
      </details>
      <ItemDialog
        item={selected}
        onClose={() => setSelected(null)}
        onUpgrades={setSearched}
      />
      <SlotUpgrades
        slot={searched}
        character={character}
        playstyle={playstyle}
        collected={collected}
        goals={goals}
        onGoals={onGoals}
        onClose={() => setSearched(null)}
      />
    </>
  );
}
