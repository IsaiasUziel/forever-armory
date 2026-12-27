import { useRef } from 'react';
import { Check, Eraser, RefreshCw, RotateCcw, Sparkles, Undo2, X } from 'lucide-react';
import type { Character } from '../../shared/types';
import { useI18n } from '../i18n';
import type { Messages } from '../locales/en';
import {
  isRemovable,
  MAX_POINTS,
  pointBudget,
  type PlanStep,
  type PlanView,
  type Refusal,
} from '../lib/talent-plan';
import type { PlanMessage, TalentPlanner } from '../lib/use-talent-plan';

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
  }
}

export function messageText(t: Messages, message: PlanMessage): string {
  switch (message.kind) {
    case 'added':
      return `${t.character.level(message.level)}: ${message.node.name}, ${t.talents.plan.rank(message.rank, message.node.ranks.length)}.`;
    case 'removed':
      return t.talents.plan.removed(message.node.name, message.moved);
    case 'refused':
      return `${message.node.name}: ${refusalText(t, message.refusal)}`;
    case 'fitted':
      return t.talents.plan.fitted(message.dropped);
    case 'frozen':
      return t.talents.plan.frozen;
    case 'cleared':
      return t.talents.plan.cleared;
    case 'restored':
      return t.talents.plan.restored;
  }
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
  const finished = !isEmpty && view.steps.every(({ state }) => state === 'learned');
  const estimated =
    view.status === 'ready' &&
    view.plan.start === 'current' &&
    character.specialization?.unspentPoints === null;
  return (
    <div className="plan-intro">
      <p className="muted">{text.hint}</p>
      {isEmpty && current && current.total > 0 && (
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
      {view.status === 'unknown' && (
        <p className="notice">{isEmpty ? text.unknownStart : text.unknown}</p>
      )}
      {estimated && <p className="notice">{text.estimated}</p>}
      {view.status === 'respec' && !isEmpty && (
        <p className="notice">
          {text.respec(character.level, pointBudget(character.level))}
        </p>
      )}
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
      {finished && view.status === 'ready' && <p className="notice">{text.finished}</p>}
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

function PlanRow({
  step,
  view,
  upcoming,
  onRemove,
}: {
  step: PlanStep;
  view: PlanView;
  upcoming: boolean;
  onRemove: () => void;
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
      </span>
      {isRemovable(view, step) && (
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
      )}
    </li>
  );
}

export function PlanOrder({
  planner: { view, remove },
}: {
  planner: Pick<TalentPlanner, 'view' | 'remove'>;
}) {
  const { t } = useI18n();
  const text = t.talents.plan;
  const heading = useRef<HTMLHeadingElement>(null);
  const upcoming = view.steps.find(({ state }) => state === 'now' || state === 'next');
  return (
    <section className="plan-order" aria-labelledby="plan-order-title">
      <h3 id="plan-order-title" ref={heading} tabIndex={-1}>
        {text.order}
      </h3>
      {view.plan.base.total > 0 && (
        <p className="muted">{text.spentBefore(view.plan.base.total)}</p>
      )}
      {view.steps.length > 0 ? (
        <ol>
          {view.steps.map((step, position) => (
            <PlanRow
              key={position}
              step={step}
              view={view}
              upcoming={step === upcoming}
              onRemove={() => {
                remove(step);
                if (position === view.steps.length - 1) heading.current?.focus();
              }}
            />
          ))}
        </ol>
      ) : (
        view.nextLevel !== null && <p className="muted">{text.empty(view.nextLevel)}</p>
      )}
    </section>
  );
}
