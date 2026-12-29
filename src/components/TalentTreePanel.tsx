import { useRef, type CSSProperties, type KeyboardEvent, type MouseEvent } from 'react';
import { Minus, Sparkles } from 'lucide-react';
import { treeArt } from '../../shared/game-art';
import type { TalentNode, TalentRankDetail, TalentTree } from '../../shared/types';
import { useI18n } from '../i18n';
import {
  addRefusal,
  lastRemovable,
  MAX_POINTS,
  rankOf,
  talentLocks,
  treePoints,
  type PlanView,
  type TalentPoints,
} from '../../shared/talent-plan';
import { HoverCard } from './HoverCard';

const COLUMNS = 4;
const REMOVE_KEYS = ['Delete', 'Backspace', '-'];

type NodeState = 'maxed' | 'learned' | 'planned' | 'available' | 'locked';

export interface TreePlan {
  view: PlanView;
  edit?: {
    add: (tree: TalentTree, node: TalentNode) => void;
    remove: (node: TalentNode) => void;
  };
}

export const treeStyle = (characterClass: string, tree: TalentTree) => {
  const art = treeArt(characterClass, tree.name);
  return art ? ({ '--tree-art': `url(${art})` } as CSSProperties) : undefined;
};

function RankFacts({ rank }: { rank: TalentRankDetail }) {
  const facts = [rank.castTime, rank.powerCost, rank.range, rank.cooldown].filter(
    Boolean,
  );
  return facts.length ? <small>{facts.join(' · ')}</small> : null;
}

function TalentCell({
  node,
  tree,
  points,
  canSpend,
  plan,
}: {
  node: TalentNode;
  tree: TalentTree;
  points: TalentPoints;
  canSpend: boolean;
  plan?: TreePlan;
}) {
  const { t } = useI18n();
  const cell = useRef<HTMLDivElement>(null);
  const max = node.ranks.length;
  const rank = rankOf(points, node);
  const { gate, missing } = talentLocks(points, tree, node);
  const plannedLevels =
    plan?.view.steps.flatMap((step) =>
      step.node.id === node.id && step.state !== 'learned' && step.level !== null
        ? [step.level]
        : [],
    ) ?? [];
  const planned = plannedLevels.length;
  const edit = plan?.edit;
  const removable = edit && lastRemovable(plan.view, node);
  const open = canSpend && !addRefusal(points, tree, node);
  const state: NodeState = planned
    ? 'planned'
    : rank >= max
      ? 'maxed'
      : rank > 0
        ? 'learned'
        : open
          ? 'available'
          : 'locked';
  const current = node.ranks[Math.max(0, rank - 1)];
  const next = rank > 0 && rank < max ? node.ranks[rank] : undefined;
  const nextLevel = plan?.view.nextLevel;

  function removeOne() {
    edit?.remove(node);
    if (planned <= 1) cell.current?.querySelector<HTMLElement>('.tree-node')?.focus();
  }
  function onKeyDown(event: KeyboardEvent) {
    if (!REMOVE_KEYS.includes(event.key)) return;
    event.preventDefault();
    removeOne();
  }
  function onContextMenu(event: MouseEvent) {
    event.preventDefault();
    if ((event.nativeEvent as PointerEvent).pointerType !== 'touch') removeOne();
  }

  return (
    <div
      ref={cell}
      className="tree-cell"
      style={{ gridRow: node.row, gridColumn: node.col }}
      onKeyDown={edit && onKeyDown}
      onContextMenu={edit && onContextMenu}
    >
      <HoverCard
        className={`tree-node is-${state}`}
        label={[
          node.name,
          t.talents.rank(rank, max),
          ...(planned ? [t.talents.plan.plannedAt(plannedLevels)] : []),
        ].join(', ')}
        onSelect={edit && (() => edit.add(tree, node))}
        card={
          <>
            <strong>{node.name}</strong>
            <span className="card-meta">{t.talents.rank(rank, max)}</span>
            {planned > 0 && (
              <p className="card-planned">{t.talents.plan.plannedAt(plannedLevels)}</p>
            )}
            {current && <RankFacts rank={current} />}
            <p>{current?.description || t.talents.noDescription}</p>
            {next && (
              <>
                <span className="card-meta">{t.talents.nextRank}</span>
                <p>{next.description}</p>
              </>
            )}
            {rank === 0 && gate > 0 && (
              <p className="card-warning">{t.talents.rowGate(gate, tree.name)}</p>
            )}
            {rank === 0 &&
              missing.map((required) => (
                <p className="card-warning" key={required.id}>
                  {t.talents.requires(required.name)}
                </p>
              ))}
            {edit && rank < max && points.total >= MAX_POINTS && (
              <p className="card-warning">{t.talents.plan.allPlaced(MAX_POINTS)}</p>
            )}
            {open && edit && nextLevel ? (
              <p className="card-good">{t.talents.plan.canAdd(nextLevel)}</p>
            ) : (
              state === 'available' && <p className="card-good">{t.talents.available}</p>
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
          {planned > 0 && <span className="node-planned">+{planned}</span>}
          <span className="node-rank">
            {rank}/{max}
          </span>
        </span>
        <span className="node-name">{node.name}</span>
      </HoverCard>
      {removable && (
        <button
          type="button"
          className="node-remove"
          aria-label={t.talents.plan.removeOne(node.name)}
          onClick={removeOne}
        >
          <Minus size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

function TreeLinks({
  tree,
  points,
  rows,
}: {
  tree: TalentTree;
  points: TalentPoints;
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
        active: rankOf(points, from) >= from.ranks.length,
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

export function TalentTreePanel({
  tree,
  characterClass,
  points,
  canSpend,
  shown,
  plan,
}: {
  tree: TalentTree;
  characterClass: string;
  points: TalentPoints;
  canSpend: boolean;
  shown: boolean;
  plan?: TreePlan;
}) {
  const { t } = useI18n();
  const spent = treePoints(points, tree);
  const rows = Math.max(7, ...tree.nodes.map((node) => node.row));
  const headingId = `tree-${tree.id}`;
  return (
    <section
      className={`talent-tree${shown ? ' is-shown' : ''}${spent ? ' has-points' : ''}`}
      aria-labelledby={headingId}
      style={treeStyle(characterClass, tree)}
    >
      <header className="tree-head">
        <span className="tree-crest" aria-hidden="true" />
        <h3 id={headingId}>{tree.name}</h3>
        <span className="tree-points">{t.talents.points(spent)}</span>
      </header>
      <div className="tree-body">
        <div
          className="tree-grid"
          style={{ '--rows': rows, '--cols': COLUMNS } as CSSProperties}
        >
          <TreeLinks tree={tree} points={points} rows={rows} />
          {tree.nodes.map((node) => (
            <TalentCell
              key={node.id}
              node={node}
              tree={tree}
              points={points}
              canSpend={canSpend}
              plan={plan}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
