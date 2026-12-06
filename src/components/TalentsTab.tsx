import { useState, type CSSProperties } from 'react';
import { LoaderCircle, RefreshCw, Sparkles } from 'lucide-react';
import { treeArt } from '../../shared/game-art';
import type {
  Character,
  TalentNode,
  TalentRankDetail,
  TalentTree,
} from '../../shared/types';
import { errorText, useI18n } from '../i18n';
import { leadBranch } from '../lib/talents';
import { useTalentTrees } from '../lib/use-talent-trees';
import { HoverCard } from './HoverCard';

const COLUMNS = 4;
const POINTS_PER_ROW = 5;

type NodeState = 'maxed' | 'learned' | 'available' | 'locked';

interface TreeProgress {
  ranks: Map<number, number>;
  spent: number;
}

function progressFor(character: Character, tree: TalentTree): TreeProgress {
  const branches = character.specialization?.branches ?? [];
  const learned = new Map<number, number>();
  for (const branch of branches)
    for (const talent of branch.talents)
      if (talent.id !== null) learned.set(talent.id, talent.rank);
  const ranks = new Map<number, number>();
  let spent = 0;
  for (const node of tree.nodes) {
    const rank = Math.min(learned.get(node.talentId) ?? 0, node.ranks.length);
    ranks.set(node.id, rank);
    spent += rank;
  }
  const branch = branches.find((entry) => entry.name === tree.name);
  return { ranks, spent: branch?.spentPoints ?? spent };
}

function RankFacts({ rank }: { rank: TalentRankDetail }) {
  const facts = [rank.castTime, rank.powerCost, rank.range, rank.cooldown].filter(
    Boolean,
  );
  return facts.length ? <small>{facts.join(' · ')}</small> : null;
}

function TalentCell({
  node,
  tree,
  progress,
  byId,
  canSpend,
}: {
  node: TalentNode;
  tree: TalentTree;
  progress: TreeProgress;
  byId: Map<number, TalentNode>;
  canSpend: boolean;
}) {
  const { t } = useI18n();
  const max = node.ranks.length;
  const rank = progress.ranks.get(node.id) ?? 0;
  const gate = (node.row - 1) * POINTS_PER_ROW;
  const missing = node.requires
    .map((id) => byId.get(id))
    .filter(
      (required): required is TalentNode =>
        Boolean(required) &&
        (progress.ranks.get(required!.id) ?? 0) < required!.ranks.length,
    );
  const open = progress.spent >= gate && missing.length === 0;
  const state: NodeState =
    rank >= max
      ? 'maxed'
      : rank > 0
        ? 'learned'
        : canSpend && open
          ? 'available'
          : 'locked';
  const current = node.ranks[Math.max(0, rank - 1)];
  const next = rank > 0 && rank < max ? node.ranks[rank] : undefined;
  return (
    <div
      className="tree-cell"
      style={{ gridRow: node.row, gridColumn: node.col }}
    >
      <HoverCard
        className={`tree-node is-${state}`}
        label={`${node.name}, ${t.talents.rank(rank, max)}`}
        card={
          <>
            <strong>{node.name}</strong>
            <span className="card-meta">{t.talents.rank(rank, max)}</span>
            {current && <RankFacts rank={current} />}
            <p>{current?.description || t.talents.noDescription}</p>
            {next && (
              <>
                <span className="card-meta">{t.talents.nextRank}</span>
                <p>{next.description}</p>
              </>
            )}
            {rank === 0 && progress.spent < gate && (
              <p className="card-warning">{t.talents.rowGate(gate, tree.name)}</p>
            )}
            {rank === 0 &&
              missing.map((required) => (
                <p className="card-warning" key={required.id}>
                  {t.talents.requires(required.name)}
                </p>
              ))}
            {state === 'available' && (
              <p className="card-good">{t.talents.available}</p>
            )}
          </>
        }
      >
        <span className="node-icon">
          {node.icon ? (
            <img src={node.icon} alt="" loading="lazy" />
          ) : (
            <Sparkles size={20} />
          )}
          <span className="node-rank">
            {rank}/{max}
          </span>
        </span>
        <span className="node-name">{node.name}</span>
      </HoverCard>
    </div>
  );
}

// Arrows from each prerequisite to the talent it unlocks, drawn in grid
// units: straight down, sideways, or sideways then down.
function TreeLinks({
  tree,
  progress,
  rows,
}: {
  tree: TalentTree;
  progress: TreeProgress;
  rows: number;
}) {
  const byId = new Map(tree.nodes.map((node) => [node.id, node]));
  const links = tree.nodes.flatMap((node) =>
    node.requires
      .map((id) => byId.get(id))
      .filter((from): from is TalentNode => Boolean(from))
      .map((from) => ({
        from,
        to: node,
        active: (progress.ranks.get(from.id) ?? 0) >= from.ranks.length,
      })),
  );
  if (!links.length) return null;
  return (
    <div className="tree-links" aria-hidden="true">
      {links.map(({ from, to, active }) => {
        const sideways = from.col !== to.col;
        const down = to.row > from.row;
        const style = {
          '--from-row': from.row,
          '--to-row': to.row,
          '--from-col': Math.min(from.col, to.col),
          '--to-col': Math.max(from.col, to.col),
          '--link-col': to.col,
          '--rows': rows,
          '--cols': COLUMNS,
        } as CSSProperties;
        return (
          <span
            key={`${from.id}-${to.id}`}
            className={`tree-link${active ? ' is-active' : ''}`}
            style={style}
          >
            {sideways && (
              <span
                className={`link-across${down ? '' : ' has-head'}${to.col < from.col ? ' to-left' : ''}`}
              />
            )}
            {down && (
              <span className={`link-down${sideways ? ' from-row-middle' : ''}`} />
            )}
          </span>
        );
      })}
    </div>
  );
}

function TreePanel({
  tree,
  character,
  shown,
}: {
  tree: TalentTree;
  character: Character;
  shown: boolean;
}) {
  const { t } = useI18n();
  const progress = progressFor(character, tree);
  const rows = Math.max(7, ...tree.nodes.map((node) => node.row));
  const byId = new Map(tree.nodes.map((node) => [node.id, node]));
  const art = treeArt(character.class, tree.name);
  const canSpend = (character.specialization?.unspentPoints ?? 0) > 0;
  const headingId = `tree-${tree.id}`;
  return (
    <section
      className={`talent-tree${shown ? ' is-shown' : ''}${progress.spent ? ' has-points' : ''}`}
      aria-labelledby={headingId}
      style={art ? ({ '--tree-art': `url(${art})` } as CSSProperties) : undefined}
    >
      <header className="tree-head">
        <span className="tree-crest" aria-hidden="true" />
        <h3 id={headingId}>{tree.name}</h3>
        <span className="tree-points">{t.talents.points(progress.spent)}</span>
      </header>
      <div className="tree-body">
        <div
          className="tree-grid"
          style={{ '--rows': rows, '--cols': COLUMNS } as CSSProperties}
        >
          <TreeLinks tree={tree} progress={progress} rows={rows} />
          {tree.nodes.map((node) => (
            <TalentCell
              key={node.id}
              node={node}
              tree={tree}
              progress={progress}
              byId={byId}
              canSpend={canSpend}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

export function TalentsTab({
  character,
  active,
}: {
  character: Character;
  active: boolean;
}) {
  const { t } = useI18n();
  const { data, error, loading, retry } = useTalentTrees(character, active);
  const build = character.specialization;
  const trees =
    data && data.className.toLowerCase() === character.class.toLowerCase()
      ? data.trees
      : [];
  const dominant = leadBranch(build)?.name;
  const [picked, setPicked] = useState<string | null>(null);
  const shownTree =
    trees.find((tree) => tree.name === picked)?.name ??
    trees.find((tree) => tree.name === dominant)?.name ??
    trees[0]?.name;
  const pointsIn = (tree: TalentTree) => progressFor(character, tree).spent;
  return (
    <section className="talents-page" aria-labelledby="talents-title">
      <header className="talents-summary">
        <div>
          <h2 id="talents-title">{t.talents.trees}</h2>
          <p>
            {build
              ? `${t.talents.spent(build.spentPoints, build.totalPoints)}. ${t.talents.budget}`
              : t.talents.none}
          </p>
        </div>
        {build && (
          <span
            className={`talent-balance${build.unspentPoints ? ' has-points' : ''}`}
          >
            {build.unspentPoints === null
              ? t.talents.unknown
              : build.unspentPoints > 0
                ? t.talents.unspent(build.unspentPoints)
                : t.talents.allSpent}
          </span>
        )}
        <ul className="talent-legend" aria-label={t.talents.hint}>
          <li className="is-maxed">{t.talents.legendMaxed}</li>
          <li className="is-learned">{t.talents.legendLearned}</li>
          {build?.unspentPoints ? (
            <li className="is-available">{t.talents.legendAvailable}</li>
          ) : null}
          <li className="is-locked">{t.talents.legendLocked}</li>
        </ul>
      </header>
      {trees.length > 0 ? (
        <>
          <div className="tree-switch" role="group" aria-label={t.talents.choose}>
            {trees.map((tree) => {
              const art = treeArt(character.class, tree.name);
              return (
                <button
                  key={tree.id}
                  aria-pressed={tree.name === shownTree}
                  title={tree.name}
                  onClick={() => setPicked(tree.name)}
                  style={
                    art ? ({ '--tree-art': `url(${art})` } as CSSProperties) : undefined
                  }
                >
                  <span className="tree-crest" aria-hidden="true" />
                  <span className="switch-points" aria-hidden="true">
                    {pointsIn(tree)}
                  </span>
                  {/* The panel below names the tree, so the switch shows its
                      crest and points only. */}
                  <span className="visually-hidden">
                    {tree.name}, {t.talents.points(pointsIn(tree))}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="talent-trees">
            {trees.map((tree) => (
              <TreePanel
                key={tree.id}
                tree={tree}
                character={character}
                shown={tree.name === shownTree}
              />
            ))}
          </div>
          <p className="hint talents-note">
            {t.talents.hint} {t.talents.english} {t.talents.credit}
          </p>
        </>
      ) : loading || (!error && active) ? (
        <p className="talents-status" role="status">
          <LoaderCircle className="spin" size={18} /> {t.talents.loading}
        </p>
      ) : error ? (
        <div className="talents-status">
          <p role="alert">
            {t.talents.failed} {errorText(t, error)}
          </p>
          <button className="button quiet" onClick={retry}>
            <RefreshCw size={16} /> {t.talents.retry}
          </button>
        </div>
      ) : null}
    </section>
  );
}
