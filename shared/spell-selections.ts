import type { CatalogSpell, CatalogSpellRank, SelectedSpell } from './types';

export function highestEligibleRank(
  spell: CatalogSpell,
  level: number,
): CatalogSpellRank | undefined {
  return spell.ranks.reduce<CatalogSpellRank | undefined>(
    (best, rank) => rank.level <= level && (!best || rank.rank > best.rank) ? rank : best,
    undefined,
  );
}

/** Reconcile saved picks and validate guide input against the character's catalog. */
export function normalizeSpellSelections(
  current: SelectedSpell[],
  spells: CatalogSpell[],
  level: number,
): SelectedSpell[] {
  const next = new Map<string, SelectedSpell>();
  for (const picked of current) {
    const spell = spells.find((entry) => entry.key === picked.key) ??
      spells.find((entry) => entry.name.trim().toLowerCase() === picked.name.trim().toLowerCase());
    if (!spell) continue;
    // A lower suggested rank can be intentional (for example resurrection).
    // Validate it against the catalog; suggestions still never prove learning.
    const valid = spell.ranks.find((entry) => entry.rank === picked.rank && entry.level <= level);
    const rank = valid ?? (picked.source === 'level-suggestion' ? highestEligibleRank(spell, level) : undefined);
    if (!rank) continue;
    const selection = { key: spell.key, name: spell.name, rank: rank.rank, source: picked.source };
    if (next.get(spell.key)?.source !== 'player-reported') next.set(spell.key, selection);
  }
  return [...next.values()];
}

/** Fill eligible spells without overwriting a player's confirmed lower ranks. */
export function suggestSpellSelections(
  current: SelectedSpell[],
  spells: CatalogSpell[],
  level: number,
  targets?: ReadonlyMap<string, number>,
): SelectedSpell[] {
  const reported = new Map(
    normalizeSpellSelections(current, spells, level)
      .filter((picked) => picked.source === 'player-reported')
      .map((picked) => [picked.key, picked]),
  );
  return spells.flatMap((spell) => {
    const picked = reported.get(spell.key);
    if (picked) return [picked];
    const rank = targets
      ? spell.ranks.find((rank) => rank.rank === targets.get(spell.key) && rank.level <= level)
      : highestEligibleRank(spell, level);
    return rank ? [{ key: spell.key, name: spell.name, rank: rank.rank, source: 'level-suggestion' as const }] : [];
  });
}

/** Clicking a suggested rank confirms it; clicking a reported rank clears it. */
export function selectSpellRank(
  current: SelectedSpell[],
  spell: CatalogSpell,
  rank: CatalogSpellRank,
): SelectedSpell[] {
  const picked = current.find((entry) => entry.key === spell.key);
  const remaining = current.filter((entry) => entry.key !== spell.key);
  if (picked?.rank === rank.rank && picked.source === 'player-reported') return remaining;
  return [...remaining, { key: spell.key, name: spell.name, rank: rank.rank, source: 'player-reported' }];
}
