import { ChevronDown, LoaderCircle, RefreshCw } from 'lucide-react';
import {
  highestEligibleRank,
  selectSpellRank,
  suggestSpellSelections,
} from '../../shared/spell-selections';
import { coreTrainingTargets } from '../../shared/training-priorities';
import type {
  CatalogSpell,
  Character,
  SelectedSpell,
  SpellTrainingPlan,
} from '../../shared/types';
import { policyReason, useI18n } from '../i18n';
import { dataDate } from '../lib/dates';
import type { SpellCatalogState } from '../lib/use-spell-catalog';
import { SpellDetailsButton } from './SpellDetailsButton';

type Group = { id: string; label: string; spells: CatalogSpell[]; open: boolean };

function groupSpells(
  spells: CatalogSpell[],
  tabs: { id: string; label: string }[],
  training: SpellTrainingPlan,
  level: number,
  labels: Record<string, string>,
): Group[] {
  const locked = (spell: CatalogSpell) =>
    spell.ranks.every((rank) => rank.level > level);
  const priority = new Map(
    training.spells.map((spell) => [spell.key, spell.priority]),
  );
  const available = spells.filter((spell) => !locked(spell));
  const groups: Group[] = training.available
    ? (['core', 'situational', 'defer'] as const).map((id) => ({
        id,
        label: labels[id],
        spells: available.filter((spell) => priority.get(spell.key) === id),
        open: id === 'core',
      }))
    : tabs.map((tab, index) => ({
        id: tab.id,
        label: tab.label,
        spells: available.filter((spell) => spell.category === tab.id),
        open: index === 0,
      }));
  return [
    ...groups,
    {
      id: 'locked',
      label: labels.locked,
      spells: spells.filter(locked),
      open: false,
    },
  ].filter((group) => group.spells.length > 0);
}

export function SpellPicker({
  character,
  state,
  training,
  selection,
  onChange,
}: {
  character: Character;
  state: SpellCatalogState;
  training: SpellTrainingPlan;
  selection: SelectedSpell[];
  onChange: (spells: SelectedSpell[]) => void;
}) {
  const { t, lang } = useI18n();
  const { catalog, loading, failed, retry } = state;

  if (loading)
    return (
      <p className="muted" role="status">
        <LoaderCircle className="spin" size={15} /> {t.spells.loading}
      </p>
    );
  if (failed || !catalog)
    return (
      <div className="talents-status">
        <p role="alert">{t.spells.error}</p>
        <button type="button" className="button quiet" onClick={retry}>
          <RefreshCw size={16} aria-hidden="true" /> {t.spells.retry}
        </button>
      </div>
    );
  if (!catalog.available)
    return <p className="muted">{t.spells.unavailable}</p>;
  if (!catalog.spells.length)
    return <p className="muted">{t.spells.noMatch}</p>;

  const assumed = selection.filter(
    (entry) => entry.source === 'level-suggestion',
  ).length;
  return (
    <section className="spell-picker">
      <header className="section-head">
        <h3>{t.spells.title}</h3>
        <span className="muted">
          {selection.length
            ? t.spells.counts(selection.length - assumed, assumed)
            : t.spells.optional}
        </span>
      </header>
      <p className="muted">{t.spells.intro}</p>
      <div className="spell-actions">
        {training.available && (
          <button
            type="button"
            className="button quiet"
            onClick={() =>
              onChange(
                suggestSpellSelections(
                  selection,
                  catalog.spells,
                  character.level,
                  coreTrainingTargets(training),
                ),
              )
            }
          >
            {t.spells.suggest}
          </button>
        )}
        {selection.length > 0 && (
          <button
            type="button"
            className="button quiet"
            onClick={() => onChange([])}
          >
            {t.spells.clear}
          </button>
        )}
      </div>
      {groupSpells(
        catalog.spells,
        catalog.tabs,
        training,
        character.level,
        t.spells.groups,
      ).map((group) => (
        <details className="spell-group" key={group.id} open={group.open}>
          <summary>
            {group.label} <span>{group.spells.length}</span>
            <ChevronDown size={16} aria-hidden="true" />
          </summary>
          {group.spells.map((spell) => {
            const picked = selection.find((entry) => entry.key === spell.key);
            const priority = training.spells.find(
              (entry) => entry.key === spell.key,
            );
            const detailRank =
              spell.ranks.find((rank) => rank.rank === picked?.rank) ??
              highestEligibleRank(spell, character.level) ??
              spell.ranks[0];
            return (
              <div className={`spell-row ${picked ? 'picked' : ''}`} key={spell.key}>
                <SpellDetailsButton
                  spell={spell}
                  rank={detailRank}
                  build={catalog.build}
                  icon
                />
                <div>
                  <span className="spell-name">
                    {spell.name}
                    {picked && (
                      <small>
                        {picked.source === 'level-suggestion'
                          ? t.spells.assumed
                          : t.spells.reported}
                      </small>
                    )}
                  </span>
                  {priority?.reason && group.id !== 'locked' && (
                    <p className="spell-reason">
                      {policyReason(lang, priority.reason)}
                    </p>
                  )}
                  <div className="spell-ranks">
                    {spell.ranks.map((rank) => (
                      <SpellDetailsButton
                        key={rank.rank}
                        spell={spell}
                        rank={rank}
                        build={catalog.build}
                        locked={rank.level > character.level}
                        selected={picked?.rank === rank.rank}
                        assumed={picked?.source === 'level-suggestion'}
                        onSelect={() =>
                          onChange(selectSpellRank(selection, spell, rank))
                        }
                      />
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </details>
      ))}
      <p className="hint">
        {t.spells.note(catalog.build ?? t.spells.unknownBuild)}
        {catalog.updatedAt && ` ${t.dataFrom(dataDate(lang, catalog.updatedAt))}`}
      </p>
    </section>
  );
}
