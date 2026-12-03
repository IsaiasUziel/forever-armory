import { useEffect, useState } from 'react';
import { ChevronDown, LoaderCircle, Sparkles } from 'lucide-react';
import type {
  Character,
  Goal,
  SelectedSpell,
  SpellCatalogResponse,
} from '../../shared/types';
import { highestEligibleRank, normalizeSpellSelections, selectSpellRank, suggestSpellSelections } from '../../shared/spell-selections';
import { applyTrainingPriorities, coreTrainingTargets, trainingPrioritiesFor } from '../../shared/training-priorities';
import { SpellDetailsButton } from './SpellDetailsButton';

const STORAGE_KEY = 'forever-armory.spells.v1';

type StoredSelections = Record<string, SelectedSpell[]>;

function isSelectedSpell(value: unknown): value is Omit<SelectedSpell, 'source'> & { source?: SelectedSpell['source'] } {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.key === 'string' &&
    entry.key.length > 0 &&
    typeof entry.name === 'string' &&
    entry.name.length > 0 &&
    typeof entry.rank === 'number' &&
    Number.isInteger(entry.rank) &&
    entry.rank > 0 &&
    (entry.source === undefined || entry.source === 'player-reported' || entry.source === 'level-suggestion')
  );
}

function readStore(): StoredSelections {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const store: StoredSelections = {};
    for (const [slug, value] of Object.entries(parsed)) {
      if (Array.isArray(value)) {
        store[slug] = value.filter(isSelectedSpell).slice(0, 60).map((picked) => ({
          ...picked,
          source: picked.source ?? 'player-reported',
        }));
      }
    }
    return store;
  } catch {
    return {};
  }
}

const storeKey = (character: Character) => `${character.region}|${character.slug}`;

function readSelection(character: Character): SelectedSpell[] {
  const store = readStore();
  // Selections saved before regions were part of the key.
  return store[storeKey(character)] ?? store[character.slug] ?? [];
}

function writeSelection(character: Character, spells: SelectedSpell[]) {
  try {
    const store = readStore();
    store[storeKey(character)] = spells;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    /* Storage can be unavailable in private windows. */
  }
}

export function SpellPicker({
  character,
  goal,
  onChange,
}: {
  character: Character;
  goal: Goal;
  onChange: (spells: SelectedSpell[]) => void;
}) {
  const [catalog, setCatalog] = useState<SpellCatalogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selection, setSelection] = useState<SelectedSpell[]>(() =>
    readSelection(character),
  );

  useEffect(() => {
    const stored = readSelection(character);
    setSelection(stored);
    onChange([]);
    let active = true;
    setLoading(true);
    setError('');
    setCatalog(null);
    fetch(
      `/api/spells?${new URLSearchParams({
        region: character.region,
        class: character.class,
        race: character.race,
      })}`,
    )
      .then(async (response) => {
        const data = await response.json().catch(() => null);
        if (!response.ok || !data)
          throw new Error(data?.error || 'The spell reference is unavailable.');
        if (active) {
          const catalog = data as SpellCatalogResponse;
          setCatalog(catalog);
          if (!catalog.available) return;
          const priorities = trainingPrioritiesFor(character, goal, catalog.spells);
          const next = applyTrainingPriorities(
            normalizeSpellSelections(stored, catalog.spells, character.level), priorities,
          );
          setSelection(next);
          writeSelection(character, next);
          onChange(next);
        }
      })
      .catch((cause: unknown) => {
        if (active)
          setError(
            cause instanceof Error
              ? cause.message
              : 'The spell reference is unavailable.',
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    character.slug,
    character.region,
    character.class,
    character.race,
    character.level,
    character.specialization,
    goal,
    onChange,
  ]);

  function update(next: SelectedSpell[]) {
    setSelection(next);
    writeSelection(character, next);
    onChange(next);
  }

  const assumedCount = selection.filter((entry) => entry.source === 'level-suggestion').length;
  const reportedCount = selection.length - assumedCount;
  const training = trainingPrioritiesFor(character, goal, catalog?.spells ?? []);

  return (
    <details className="spell-picker" open>
      <summary className="spell-picker-head">
        <span className="spell-picker-heading">
          <Sparkles size={13} />
          Spell ranks
        </span>
        <span
          className={`spell-picker-count ${selection.length ? 'has-selection' : ''}`}
        >
          {selection.length
            ? `${reportedCount} reported · ${assumedCount} assumed`
            : 'Optional'}
        </span>
        <ChevronDown size={14} />
      </summary>
      <div className="spell-picker-body">
        <p className="spell-picker-intro">
          {training.available
            ? `Priorities for ${training.build} ${character.class} · ${goal}. Suggest core ranks, then confirm only what ${character.name} has actually learned.`
            : 'Choose the ranks you have actually learned.'}
          {' '}Hover, focus or tap an icon for its selected rank (or highest level-eligible reference); each rank shows its own effects and mana cost.
        </p>
        {loading ? (
          <p className="spell-picker-status">
            <LoaderCircle className="spin" size={14} /> Loading spell
            reference…
          </p>
        ) : error ? (
          <p className="spell-picker-status">{error}</p>
        ) : catalog && !catalog.available ? (
          <p className="spell-picker-status">{catalog.note}</p>
        ) : catalog && catalog.spells.length === 0 ? (
          <p className="spell-picker-status">
            No reference spells match {character.race} {character.class}.
          </p>
        ) : catalog ? (
          <>
            <div className="spell-picker-actions">
              {training.available && <button
                type="button"
                className="text-button"
                onClick={() => update(suggestSpellSelections(selection, catalog.spells, character.level, coreTrainingTargets(training)))}
              >
                Suggest core ranks for {training.build} {character.class}
              </button>}
              {selection.length > 0 && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => update([])}
                >
                  Clear selection
                </button>
              )}
            </div>
            <div className="spell-groups">
              {catalog.tabs.map((tab) => {
                const spells = catalog.spells.filter(
                  (spell) => spell.category === tab.id,
                );
                if (!spells.length) return null;
                return (
                  <div className="spell-group" key={tab.id}>
                    <h4>{tab.label}</h4>
                    {spells.map((spell) => {
                      const picked = selection.find(
                        (entry) => entry.key === spell.key,
                      );
                      const locked = spell.ranks.every(
                        (rank) => rank.level > character.level,
                      );
                      const priority = training.spells.find((entry) => entry.key === spell.key);
                      const detailRank = spell.ranks.find((rank) => rank.rank === picked?.rank) ??
                        highestEligibleRank(spell, character.level) ?? spell.ranks[0];
                      return (
                        <div
                          className={`spell-row ${picked ? 'picked' : ''} ${locked ? 'locked' : ''}`}
                          key={spell.key}
                        >
                          <SpellDetailsButton spell={spell} rank={detailRank} build={catalog.build} icon />
                          <span className="spell-name">
                            {spell.name}
                            {priority && <small className={`spell-training-priority priority-${priority.priority}`}>
                              {priority.priority === 'core' ? 'Core' : priority.priority === 'defer' ? 'Can wait' : 'Situational'}
                              {' · '}{priority.reason}
                              {priority.priority === 'core' && priority.suggestedRank !== null ? ` Suggested rank ${priority.suggestedRank}.` : ''}
                            </small>}
                            {picked && (
                              <small className="spell-rank-source">
                                {picked.source === 'level-suggestion' ? 'Assumed · check in game' : 'Player-reported'}
                              </small>
                            )}
                          </span>
                          <span className="spell-ranks">
                            {spell.ranks.map((rank) => {
                              const locked = rank.level > character.level;
                              return (
                                <SpellDetailsButton
                                  key={rank.rank}
                                  spell={spell}
                                  rank={rank}
                                  build={catalog.build}
                                  locked={locked}
                                  selected={picked?.rank === rank.rank}
                                  assumed={picked?.source === 'level-suggestion'}
                                  onSelect={() => update(selectSpellRank(selection, spell, rank))}
                                />
                              );
                            })}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
            {training.available && (
              <p className="spell-picker-note">{training.note}</p>
            )}
            <p className="spell-picker-note">{catalog.note}</p>
          </>
        ) : null}
      </div>
    </details>
  );
}
