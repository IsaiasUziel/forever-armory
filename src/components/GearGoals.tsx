import { useMemo } from 'react';
import { ChevronDown, LoaderCircle, RefreshCw } from 'lucide-react';
import {
  goalFiles,
  openGoals,
  planGoals,
  toggleGoal,
  type Goal,
  type GoalStop,
} from '../../shared/gear-goals';
import { gearFile, type GearCatalog } from '../../shared/gear-upgrades';
import { likelyPlaystyle, playstylesFor, type Playstyle } from '../../shared/playstyles';
import type { Character } from '../../shared/types';
import { useI18n } from '../i18n';
import { useGearCatalogs } from '../lib/use-gear-catalog';
import type { GoalMarks } from './GoalToggle';
import { UpgradeRow } from './SlotUpgrades';

export interface GoalsProps extends GoalMarks {
  character: Character;
  collected: ReadonlySet<number>;
  onCollected: (items: ReadonlySet<number>) => void;
}

export function GoalRoute({
  catalogs,
  style,
  character,
  goals,
  collected,
  onGoals,
  onCollected,
}: GoalsProps & { catalogs: ReadonlyMap<string, GearCatalog>; style: Playstyle }) {
  const { t } = useI18n();
  const { stops, done } = useMemo(
    () => planGoals(goals, catalogs, character, style, collected),
    [goals, catalogs, character, style, collected],
  );
  const mark = (item: number, isCollected: boolean) => {
    const marked = new Set(collected);
    if (isCollected) marked.add(item);
    else marked.delete(item);
    onCollected(marked);
  };
  const rows = (entries: Goal[], place: string | null = null, isDone = false) => (
    <ul className="loot-list">
      {entries.map(({ id, upgrade }) => {
        const { item, piece, slot } = upgrade.rating;
        return (
          <UpgradeRow
            key={id}
            upgrade={upgrade}
            catalog={catalogs.get(gearFile(slot)!)!}
            character={character}
            style={style}
            place={place}
            control={
              <label className="action-check">
                <input
                  type="checkbox"
                  checked={isDone}
                  aria-label={`${t.goals.got}: ${piece.name}`}
                  onChange={(event) => mark(item, event.target.checked)}
                />
              </label>
            }
            footer={
              !isDone && (
                <button
                  className="button quiet"
                  onClick={() => onGoals(toggleGoal(goals, id, character))}
                >
                  {t.goals.remove}
                </button>
              )
            }
          />
        );
      })}
    </ul>
  );
  const heading = ({ kind, place }: GoalStop) =>
    place ? (
      <span lang="en">{place}</span>
    ) : kind === 'world' || kind === 'pvp' || kind === 'quest' ? (
      t.goals.stops[kind]
    ) : (
      t.goals.stops.unknown
    );
  return (
    <>
      {stops.length > 0 && <p className="muted">{t.goals.hint}</p>}
      {stops.map((stop) => (
        <section className="upgrade-group" key={stop.place ?? stop.kind}>
          <h3>{heading(stop)}</h3>
          {rows(stop.goals, stop.place)}
        </section>
      ))}
      {done.length > 0 && (
        <details className="disclosure loot-more">
          <summary>
            {t.goals.done(done.length)} <ChevronDown size={15} aria-hidden="true" />
          </summary>
          {rows(done, null, true)}
        </details>
      )}
    </>
  );
}

export function GearGoals({ playstyle, ...props }: GoalsProps & { playstyle: string | null }) {
  const { t } = useI18n();
  const { character, goals } = props;
  const open = openGoals(goals, character);
  const { catalogs, failed, retry } = useGearCatalogs(goalFiles(open));
  const style =
    playstylesFor(character.class).find(({ id }) => id === playstyle) ??
    likelyPlaystyle(character);
  if (!open.length || !style) return null;
  return (
    <section className="panel padded gear-goals" aria-labelledby="goals-title">
      <h2 id="goals-title">{t.goals.title}</h2>
      {failed ? (
        <div role="alert">
          <p>{t.upgrades.failed}</p>
          <button className="button quiet" onClick={retry}>
            <RefreshCw size={16} aria-hidden="true" /> {t.dungeons.retry}
          </button>
        </div>
      ) : catalogs ? (
        <GoalRoute catalogs={catalogs} style={style} {...props} />
      ) : (
        <p className="muted" role="status">
          <LoaderCircle className="spin" size={16} aria-hidden="true" /> {t.goals.loading}
        </p>
      )}
    </section>
  );
}
