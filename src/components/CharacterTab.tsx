import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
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
import { emptySlotArt, treeArt } from '../../shared/game-art';
import type { Character, EquipmentItem } from '../../shared/types';
import { gameText, useI18n } from '../i18n';
import type { SavedPlan } from '../lib/storage';
import { leadBranch } from '../lib/talents';
import { CharacterViewer } from './CharacterViewer';
import { Link } from './Link';

const leftSlots = ['HEAD', 'NECK', 'SHOULDER', 'BACK', 'CHEST', 'SHIRT', 'TABARD', 'WRIST'];
const rightSlots = ['HANDS', 'WAIST', 'LEGS', 'FEET', 'FINGER_1', 'FINGER_2', 'TRINKET_1', 'TRINKET_2'];

// Ranged weapons, wands, and relics only exist for some classes.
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

function GearSlot({
  slot,
  character,
  select,
}: {
  slot: string;
  character: Character;
  select: (item: EquipmentItem) => void;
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
  return (
    <button
      className={`gear-slot ${item ? `quality-${item.quality.toLowerCase()}` : 'empty-slot'}`}
      onClick={() => item && select(item)}
      disabled={!item}
      aria-label={`${label}: ${item?.name ?? emptyText}`}
    >
      <span className="item-icon">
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
      <span className="item-copy">
        <small>{label}</small>
        <span className="item-name">{item?.name ?? emptyText}</span>
        {item && item.itemLevel !== null && (
          <span className="item-level">
            {t.character.itemLevel} {item.itemLevel}
          </span>
        )}
      </span>
    </button>
  );
}

function ItemDialog({
  item,
  onClose,
}: {
  item: EquipmentItem | null;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (item) dialog.current?.showModal();
  }, [item]);
  return (
    <dialog
      ref={dialog}
      className="item-dialog"
      aria-label={item?.name}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) dialog.current?.close();
      }}
    >
      {item && (
        <>
          <button
            className="icon-button dialog-close"
            aria-label={t.character.close}
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </button>
          <div className="dialog-item-head">
            {item.icon ? (
              <img
                className="dialog-icon"
                src={item.icon}
                alt=""
                onError={(event) => {
                  event.currentTarget.style.display = 'none';
                }}
              />
            ) : (
              <span className="dialog-icon">
                <Shield size={22} />
              </span>
            )}
            <div>
              <span className="dialog-slot">
                {t.slots[item.slot] ?? item.slotName} ·{' '}
                {t.quality[item.quality] ?? item.quality.toLowerCase()}
              </span>
              <h2 className={`quality-text-${item.quality.toLowerCase()}`}>
                {item.name}
              </h2>
            </div>
          </div>
          {item.itemLevel !== null && (
            <p>
              {t.character.itemLevel} {item.itemLevel}
            </p>
          )}
          {item.stats.length ? (
            <ul>
              {item.stats.map((stat) => (
                <li key={stat}>
                  <Check size={14} />
                  {stat}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{t.character.noItemStats}</p>
          )}
          {item.modelMissing && (
            <p className="muted">{t.character.modelMissing}</p>
          )}
        </>
      )}
    </dialog>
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
  const pending = plan?.guide.actions.findIndex(
    (_action, index) => !plan.done.includes(index),
  );
  const next =
    plan && pending !== undefined && pending >= 0
      ? plan.guide.actions[pending]
      : null;
  return (
    <aside className="next-strip">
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

// Icon and accent per stat, in the spirit of the in-game character sheet.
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

function SpecCard({ character }: { character: Character }) {
  const { t } = useI18n();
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
      <Link className="text-link spec-link" href={characterPath(character, 'talents')}>
        {t.character.viewTalents} <ArrowRight size={15} />
      </Link>
    </section>
  );
}

export function CharacterTab({
  character,
  plan,
}: {
  character: Character;
  plan: SavedPlan | null;
}) {
  const { t } = useI18n();
  const [selected, setSelected] = useState<EquipmentItem | null>(null);
  const slot = (name: string) => (
    <GearSlot key={name} slot={name} character={character} select={setSelected} />
  );
  const lead = leadBranch(character.specialization);
  const art = lead && treeArt(character.class, lead.name);
  return (
    <>
      <section
        className="hero"
        aria-label={t.character.gear}
        style={art ? ({ '--hero-art': `url(${art})` } as CSSProperties) : undefined}
      >
        <div className="hero-stage">
          <div className="gear-column gear-left">{leftSlots.map(slot)}</div>
          <CharacterViewer
            key={`${character.slug}-${character.fetchedAt}`}
            character={character}
          />
          <div className="gear-column gear-right">{rightSlots.map(slot)}</div>
        </div>
        <div className="weapon-row">{weaponSlots(character).map(slot)}</div>
        <p className="hint inspect-hint">{t.character.inspect}</p>
      </section>
      <NextStep character={character} plan={plan} />
      <div className="character-details">
        <Stats character={character} />
        <SpecCard character={character} />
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
      <ItemDialog item={selected} onClose={() => setSelected(null)} />
    </>
  );
}
