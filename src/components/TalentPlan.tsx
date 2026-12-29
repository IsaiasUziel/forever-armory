import { useEffect, useRef } from 'react';
import { ArrowDown, ArrowUp, Check, Eraser, RefreshCw, RotateCcw, Sparkles, Undo2, X } from 'lucide-react';
import type { Character } from '../../shared/types';
import { useI18n } from '../i18n';
import type { Messages } from '../locales/en';
import {
  canMove,
  isRemovable,
  MAX_POINTS,
  pointBudget,
  type MoveDirection,
  type PlanStep,
  type PlanView,
  type Refusal,
} from '../../shared/talent-plan';
import type { PlanMessage, TalentPlanner } from '../lib/use-talent-plan';
import { CopyLinkButton } from './CopyLinkButton';

function refusalText(t: Messages, refusal: Refusal): string {
  switch (refusal.reason) {
    case 'max':
      return t.talents.plan.atMax;
    case 'points':
      return t.talents.plan.allPlaced(MAX_POINTS);
    case 'learned':
      return t.talents.plan.alreadyLearned;
    case 'row':
      return t.talents.rowGate(refusal.points, refusal.tree.name);
    case 'requires':
      return refusal.talents.map(({ name }) => t.talents.requires(name)).join('. ');
    case 'needed':
      return t.talents.plan.needed(refusal.step.node.name, refusal.step.level);
    case 'order':
      return t.talents.plan.neededBefore(refusal.step.node.name, refusal.step.level);
  }
}

export function messageText(t: Messages, message: PlanMessage): string {
  switch (message.kind) {
    case 'added':
      return `${t.character.level(message.level)}: ${message.node.name}, ${t.talents.plan.rank(message.rank, message.node.ranks.length)}.`;
    case 'removed':
      return t.talents.plan.removed(message.node.name, message.moved);
    case 'moved':
      return t.talents.plan.moved(message.node.name, message.level);
    case 'refused':
      return `${message.node.name}: ${refusalText(t, message.refusal)}`;
    case 'fitted':
      return t.talents.plan.fitted(message.dropped);
    case 'frozen':
      return t.talents.plan.frozen;
    case 'adopted':
      return t.talents.plan.shared.saved;
    case 'cleared':
      return t.talents.plan.cleared;
    case 'restored':
      return t.talents.plan.restored;
  }
}

export function PlanNotices({ view, character }: { view: PlanView; character: Character }) {
  const { t } = useI18n();
  const text = t.talents.plan;
  const estimated =
    view.status === 'ready' &&
    view.plan.start === 'current' &&
    character.specialization?.unspentPoints === null;
  return (
    <>
      {view.status === 'unknown' && <p className="notice">{text.unknown}</p>}
      {estimated && <p className="notice">{text.estimated}</p>}
      {view.status === 'respec' && (
        <p className="notice">{text.respec(character.level, pointBudget(character.level))}</p>
      )}
    </>
  );
}

export function PlanIntro({
  planner: { view, current, chooseStart, fit },
  character,
}: {
  planner: Pick<TalentPlanner, 'view' | 'current' | 'chooseStart' | 'fit'>;
  character: Character;
}) {
  const { t } = useI18n();
  const text = t.talents.plan;
  const isEmpty = view.plan.order.length === 0;
  return (
    <div className="plan-intro">
      <p className="muted">{text.hint}</p>
      {current && current.total > 0 && (
        <div className="plan-start" role="group" aria-label={text.startFrom}>
          <span className="muted" aria-hidden="true">
            {text.startFrom}
          </span>
          <button
            type="button"
            className="button quiet"
            aria-pressed={view.plan.start === 'current'}
            onClick={() => chooseStart('current')}
          >
            {text.startCurrent}
          </button>
          <button
            type="button"
            className="button quiet"
            aria-pressed={view.plan.start === 'empty'}
            onClick={() => chooseStart('empty')}
          >
            {text.startEmpty}
          </button>
        </div>
      )}
      {isEmpty && view.plan.start === 'current' && view.known.total >= MAX_POINTS && (
        <p className="notice">{text.allSpent}</p>
      )}
      <PlanNotices view={view} character={character} />
      {view.status === 'changed' && (
        <div className="notice plan-changed" role="alert">
          {view.plan.start === 'current' && view.differences.length > 0 && (
            <>
              <p>
                <strong>{text.changed}</strong>
              </p>
              <ul>
                {view.differences.map(({ node, learned, planned }) => (
                  <li key={node.id}>
                    <span lang="en">{node.name}</span>: {text.difference(learned, planned)}
                  </li>
                ))}
              </ul>
            </>
          )}
          {view.unfit.length > 0 && (
            <p>
              <strong>{text.unfit(view.unfit.length)}</strong>
            </p>
          )}
          <p>{text.changedHint}</p>
          <button type="button" className="button quiet" onClick={fit}>
            <RefreshCw size={16} aria-hidden="true" /> {text.fit}
          </button>
        </div>
      )}
    </div>
  );
}

export function PlanBar({
  planner: { view, message, last, canRestore, remove, clear, restore },
}: {
  planner: Pick<
    TalentPlanner,
    'view' | 'message' | 'last' | 'canRestore' | 'remove' | 'clear' | 'restore'
  >;
}) {
  const { t } = useI18n();
  const text = t.talents.plan;
  const warning = message?.kind === 'refused' || message?.kind === 'frozen';
  return (
    <div className="plan-bar">
      <div className="plan-bar-copy">
        <p>
          <strong>{text.placed(view.points.total, MAX_POINTS)}</strong>{' '}
          {view.nextLevel !== null && text.nextPoint(view.nextLevel)}
        </p>
        <p className={`plan-message${warning ? ' is-warning' : ''}`} role="status">
          {message && messageText(t, message)}
        </p>
      </div>
      <div className="plan-bar-actions">
        {canRestore && (
          <button type="button" className="button quiet" onClick={restore}>
            <RotateCcw size={16} aria-hidden="true" /> {text.restore}
          </button>
        )}
        <button
          type="button"
          className="button quiet"
          disabled={!last}
          onClick={() => last && remove(last)}
        >
          <Undo2 size={16} aria-hidden="true" /> {text.removeLast}
        </button>
        <button
          type="button"
          className="button quiet"
          disabled={!view.plan.order.length}
          onClick={clear}
        >
          <Eraser size={16} aria-hidden="true" /> {text.clear}
        </button>
      </div>
    </div>
  );
}

const MOVES = [
  { direction: 'earlier', Icon: ArrowUp },
  { direction: 'later', Icon: ArrowDown },
] as const;

function PlanRow({
  step,
  view,
  upcoming,
  refusal,
  onRemove,
  onMove,
}: {
  step: PlanStep;
  view: PlanView;
  upcoming: boolean;
  refusal: Refusal | null;
  onRemove?: () => void;
  onMove?: (direction: MoveDirection) => void;
}) {
  const { t } = useI18n();
  const text = t.talents.plan;
  const mark =
    step.state === 'now' && view.status === 'respec'
      ? text.afterReset
      : step.state === 'later'
        ? null
        : text.marks[step.state];
  return (
    <li
      className={`plan-row is-${step.state}`}
      aria-current={upcoming ? 'step' : undefined}
    >
      <span className="plan-level">
        {step.level === null ? text.noLevel : t.character.level(step.level)}
      </span>
      <span className="item-icon">
        {step.node.icon ? (
          <img src={step.node.icon} alt="" loading="lazy" />
        ) : (
          <Sparkles size={16} aria-hidden="true" />
        )}
      </span>
      <span className="plan-row-copy">
        <span lang="en">{step.node.name}</span>
        <small>
          {text.rank(step.rank, step.node.ranks.length)} · <span lang="en">{step.tree.name}</span>
        </small>
        {mark && (
          <small className="plan-mark">
            {step.state === 'learned' && <Check size={13} aria-hidden="true" />}
            {mark}
          </small>
        )}
        {refusal && <small className="plan-refusal">{refusalText(t, refusal)}</small>}
      </span>
      {onRemove && onMove && isRemovable(view, step) && (
        <span className="plan-row-actions">
          {step.state !== 'learned' &&
            MOVES.map(({ direction, Icon }) => (
              <button
                key={direction}
                type="button"
                className="icon-button"
                data-move={direction}
                disabled={!canMove(view, step, direction)}
                title={text.move[direction]}
                aria-label={text.moveAt[direction](step.node.name, step.level)}
                onClick={() => onMove(direction)}
              >
                <Icon size={16} aria-hidden="true" />
              </button>
            ))}
          <button
            type="button"
            className="icon-button"
            aria-label={
              step.level === null
                ? text.removeOne(step.node.name)
                : text.removeAt(step.node.name, step.level)
            }
            onClick={onRemove}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </span>
      )}
    </li>
  );
}

export function PlanOrder({
  planner: { view, message, remove, move },
  sharePath,
}: {
  sharePath?: string;
  planner: Pick<TalentPlanner, 'view'> &
    Partial<Pick<TalentPlanner, 'message' | 'remove' | 'move'>>;
}) {
  const { t } = useI18n();
  const text = t.talents.plan;
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const moved = useRef<{ position: number; direction: MoveDirection } | null>(null);
  useEffect(() => {
    if (!moved.current) return;
    const { position, direction } = moved.current;
    moved.current = null;
    const row = list.current?.children[position];
    const button =
      row?.querySelector<HTMLButtonElement>(`[data-move=${direction}]:not(:disabled)`) ??
      row?.querySelector<HTMLButtonElement>('[data-move]:not(:disabled)');
    button?.focus();
  }, [view.plan]);
  const upcoming = view.steps.find(({ state }) => state === 'now' || state === 'next');
  const finished =
    view.status === 'ready' &&
    view.steps.length > 0 &&
    view.steps.every(({ state }) => state === 'learned');
  return (
    <section className="plan-order" aria-labelledby="plan-order-title">
      <header>
        <h3 id="plan-order-title" ref={heading} tabIndex={-1}>
          {text.order}
        </h3>
        {sharePath && (
          <CopyLinkButton
            path={sharePath}
            label={text.shared.share}
            failed={text.shared.shareFailed}
          />
        )}
      </header>
      {view.plan.base.total > 0 && (
        <p className="muted">{text.spentBefore(view.plan.base.total)}</p>
      )}
      {finished && <p className="muted">{text.finished}</p>}
      {view.steps.length > 0 ? (
        <ol ref={list}>
          {view.steps.map((step, position) => (
            <PlanRow
              key={position}
              step={step}
              view={view}
              upcoming={step === upcoming}
              refusal={
                message?.kind === 'refused' && message.index === step.index
                  ? message.refusal
                  : null
              }
              onRemove={
                remove &&
                (() => {
                  remove(step);
                  if (position === view.steps.length - 1) heading.current?.focus();
                })
              }
              onMove={
                move &&
                ((direction) => {
                  const next = move(step, direction);
                  if (next !== null) moved.current = { position: next, direction };
                })
              }
            />
          ))}
        </ol>
      ) : (
        view.nextLevel !== null && <p className="muted">{text.empty(view.nextLevel)}</p>
      )}
    </section>
  );
}
