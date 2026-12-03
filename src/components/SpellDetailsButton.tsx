import { Sparkles } from 'lucide-react';
import type { CatalogSpell, CatalogSpellRank } from '../../shared/types';
import { useI18n } from '../i18n';
import { HoverCard } from './HoverCard';

export function SpellRankDescription({
  spell,
  rank,
  build,
}: {
  spell: CatalogSpell;
  rank: CatalogSpellRank;
  build?: string;
}) {
  const { t } = useI18n();
  return (
    <>
      <div className="card-header">
        {spell.icon ? (
          <img className="card-icon" src={spell.icon} alt="" width={40} height={40} />
        ) : (
          <span className="card-icon" aria-hidden="true">
            <Sparkles size={20} />
          </span>
        )}
        <div>
          <strong>{t.spells.rankTitle(spell.name, rank.rank)}</strong>
          <span className="card-meta">{t.spells.requires(rank.level)}</span>
        </div>
      </div>
      <p>{rank.description || t.spells.noDescription}</p>
      <dl>
        {(
          [
            [t.spells.cost, rank.cost],
            [t.spells.range, rank.range],
            [t.spells.cast, rank.castTime],
            [t.spells.cooldown, rank.cooldown],
          ] as const
        ).map(([label, value]) =>
          value ? (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ) : null,
        )}
      </dl>
      <small>{t.spells.reference(build ?? t.spells.unknownBuild)}</small>
    </>
  );
}

export function SpellDetailsButton({
  spell,
  rank,
  build,
  icon = false,
  locked = false,
  selected = false,
  assumed = false,
  onSelect,
}: {
  spell: CatalogSpell;
  rank: CatalogSpellRank;
  build?: string;
  icon?: boolean;
  locked?: boolean;
  selected?: boolean;
  assumed?: boolean;
  onSelect?: () => void;
}) {
  const { t } = useI18n();
  const state = selected
    ? assumed
      ? t.spells.stateAssumed
      : t.spells.stateReported
    : '';
  return (
    <HoverCard
      className={
        icon
          ? 'spell-icon'
          : `spell-rank ${selected ? (assumed ? 'assumed' : 'selected') : ''}`
      }
      label={
        icon
          ? t.spells.details(spell.name, rank.rank)
          : t.spells.rankLabel(spell.name, rank.rank, state)
      }
      pressed={icon ? undefined : selected}
      disabled={icon ? undefined : locked}
      onSelect={icon ? undefined : onSelect}
      card={
        <>
          <SpellRankDescription spell={spell} rank={rank} build={build} />
          {locked && <p className="card-warning">{t.spells.locked}</p>}
        </>
      }
    >
      {icon ? (
        spell.icon ? (
          <img src={spell.icon} alt="" loading="lazy" />
        ) : (
          <Sparkles size={14} />
        )
      ) : (
        rank.rank
      )}
    </HoverCard>
  );
}
