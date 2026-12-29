import { useState, type RefObject } from 'react';
import { Check, ChevronDown, Copy, ExternalLink, Sparkles, Undo2 } from 'lucide-react';
import type { Character, EquipmentItem, GuideAction, SpellCatalogResponse } from '../../shared/types';
import { locales, useI18n } from '../i18n';
import { dismissStep, restoreStep, togglePinned } from '../lib/plan-choices';
import { planProgress } from '../lib/plan-progress';
import { splitLead } from '../lib/step-line';
import type { SavedPlan } from '../lib/storage';
import type { NextTalents } from '../../shared/talent-plan';
import { ItemDialog } from './ItemDialog';
import { withPlannedTalents } from './NextTalents';
import { PlanStep } from './PlanStep';

const MAX_SUMMARY_LEAD = 140;

function PlanSummary({ text }: { text: string }) {
  const { lead, rest } = splitLead(text, MAX_SUMMARY_LEAD);
  if (!rest) return <p className="plan-summary">{lead}</p>;
  return (
    <details className="plan-summary">
      <summary>
        <span>{lead}</span>
        <ChevronDown size={18} aria-hidden="true" />
      </summary>
      <p>{rest}</p>
    </details>
  );
}

export function PlanView({
  plan,
  character,
  talents,
  catalog,
  headingRef,
  onChange,
}: {
  plan: SavedPlan;
  character: Character;
  talents: NextTalents | null;
  catalog: SpellCatalogResponse | null;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onChange: (plan: SavedPlan) => void;
}) {
  const { t, lang } = useI18n();
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [opened, setOpened] = useState<EquipmentItem | null>(null);
  const { guide } = plan;
  const [justDismissed, setJustDismissed] = useState<number | null>(null);
  const { done, total, next } = planProgress(plan);
  const dismissed = plan.dismissed ?? [];
  const shown = (action: GuideAction) =>
    withPlannedTalents(
      action,
      talents,
      locales[action.keptFrom?.language ?? plan.language],
    );

  function toggle(index: number) {
    onChange({
      ...plan,
      done: plan.done.includes(index)
        ? plan.done.filter((entry) => entry !== index)
        : [...plan.done, index],
    });
  }

  async function copy() {
    const text = [
      `${character.name} ${character.surname} · ${t.guide.goals[plan.goal]}`,
      guide.summary,
      ...guide.actions
        .map((action, index) => ({ action, index }))
        .filter(({ index }) => !dismissed.includes(index))
        .map(
          ({ action, index }, position) =>
            `${plan.done.includes(index) ? '[x]' : '[ ]'} ${position + 1}. ${action.title}\n    ${shown(action).nextStep}`,
        ),
    ].join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
    window.setTimeout(() => setCopyState('idle'), 2500);
  }

  return (
    <article className="panel padded plan">
      <header className="plan-head">
        <div>
          <h2 ref={headingRef} tabIndex={-1}>
            {t.guide.steps}
          </h2>
          <p className="muted">
            {t.guide.meta(
              t.guide.goals[plan.goal],
              plan.level,
              new Date(plan.savedAt).toLocaleDateString(lang, {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              }),
            )}
          </p>
        </div>
        <div className="plan-actions">
        <a className="button quiet jump-to-setup" href="#plan-setup">
          <Sparkles size={16} /> {t.guide.another}
        </a>
        <button className="button quiet" onClick={() => void copy()}>
          {copyState === 'copied' ? <Check size={16} /> : <Copy size={16} />}
          <span aria-live="polite">
            {copyState === 'copied'
              ? t.guide.copied
              : copyState === 'failed'
                ? t.guide.copyFailed
                : t.guide.copy}
          </span>
        </button>
        </div>
      </header>
      {character.level > plan.level && (
        <p className="notice">{t.guide.outdated(plan.level, character.level)}</p>
      )}
      {plan.language !== lang && (
        <p className="notice">{t.guide.otherLanguage}</p>
      )}
      <div className="plan-progress">
        <div
          className="skill-bar"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
          aria-label={t.guide.done(done, total)}
        >
          <span style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
        </div>
        <span>{t.guide.done(done, total)}</span>
      </div>
      <div lang={plan.language}>
        <PlanSummary text={guide.summary} />
        <ol className="action-list">
          {guide.actions.map((action, index) =>
            !dismissed.includes(index) ? (
              <PlanStep
                key={index}
                action={shown(action)}
                language={action.keptFrom?.language ?? plan.language}
                character={character}
                catalog={catalog}
                sources={guide.sources}
                current={action === next}
                checked={plan.done.includes(index)}
                pinned={plan.pinned?.includes(index) ?? false}
                onToggle={() => toggle(index)}
                onPin={() => onChange(togglePinned(plan, index))}
                onDismiss={() => {
                  setJustDismissed(index);
                  onChange(dismissStep(plan, index));
                }}
                onOpenItem={setOpened}
              />
            ) : index === justDismissed ? (
              <li key={index} className="step-dismissed" lang={lang}>
                <span>{t.guide.dismissedNote}</span>
                <button
                  className="text-button"
                  autoFocus
                  onClick={() => onChange(restoreStep(plan, index))}
                >
                  <Undo2 size={15} aria-hidden="true" /> {t.guide.undo}
                </button>
              </li>
            ) : null,
          )}
        </ol>
      </div>
      {dismissed.length > 0 && (
        <details className="disclosure dismissed-steps">
          <summary>
            {t.guide.dismissed(dismissed.length)} <ChevronDown size={15} />
          </summary>
          <p className="muted">{t.guide.dismissedHint}</p>
          <ul>
            {dismissed.map((index) => (
              <li key={index}>
                <span lang={guide.actions[index]?.keptFrom?.language ?? plan.language}>
                  {guide.actions[index]?.title}
                </span>
                <button
                  className="text-button"
                  aria-label={`${t.guide.restore}: ${guide.actions[index]?.title}`}
                  onClick={() => onChange(restoreStep(plan, index))}
                >
                  {t.guide.restore}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      <details className="disclosure plan-about">
        <summary>
          {t.guide.about} <ChevronDown size={15} aria-hidden="true" />
        </summary>
        {guide.actions.some((action) => action.computed) && <p>{t.guide.computedTrust}</p>}
        <p>{t.guide.trust}</p>
        {guide.missingInformation.length > 0 && (
          <>
            <h3>{t.guide.missing}</h3>
            <ul lang={plan.language}>
              {guide.missingInformation.map((info) => (
                <li key={info}>{info}</li>
              ))}
            </ul>
          </>
        )}
        <h3>{t.guide.sources}</h3>
        <ul lang={plan.language}>
          {guide.sources.map((source) => (
            <li key={source.id}>
              <a
                className="text-link"
                href={source.url}
                target="_blank"
                rel="noreferrer"
              >
                {source.title} <ExternalLink size={13} aria-hidden="true" />
              </a>{' '}
              {source.note}
            </li>
          ))}
        </ul>
      </details>
      <ItemDialog item={opened} onClose={() => setOpened(null)} />
    </article>
  );
}
