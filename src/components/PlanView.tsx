import { useState, type RefObject } from 'react';
import { ArrowRight, Check, ChevronDown, Copy, ExternalLink, MapPin, Sparkles } from 'lucide-react';
import type { Character } from '../../shared/types';
import { useI18n } from '../i18n';
import type { SavedPlan } from '../lib/storage';

export function PlanView({
  plan,
  character,
  headingRef,
  onChange,
}: {
  plan: SavedPlan;
  character: Character;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onChange: (plan: SavedPlan) => void;
}) {
  const { t, lang } = useI18n();
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const { guide } = plan;
  const total = guide.actions.length;
  const done = guide.actions.filter((_action, index) =>
    plan.done.includes(index),
  ).length;
  const startHere = guide.actions.findIndex((_action, index) => !plan.done.includes(index));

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
      `${character.name} ${character.surname} — ${t.guide.goals[plan.goal]}`,
      guide.summary,
      ...guide.actions.map(
        (action, index) =>
          `${plan.done.includes(index) ? '[x]' : '[ ]'} ${index + 1}. ${action.title}\n    ${action.nextStep}`,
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
        <p className="plan-summary">{guide.summary}</p>
        <ol className="action-list">
          {guide.actions.map((action, index) => {
            const checked = plan.done.includes(index);
            const priority =
              index === startHere ? 'high' : action.priority === 'low' ? 'low' : 'medium';
            const sources = guide.sources.filter(
              (source) =>
                source.id !== 'forever-api' &&
                action.sourceIds.includes(source.id),
            );
            return (
              <li className={`action ${checked ? 'is-done' : ''}`} key={index}>
                <label className="action-check">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggle(index)}
                    aria-label={t.guide.markDone(action.title)}
                  />
                </label>
                <div>
                  <div className="action-title">
                    <h3>{action.title}</h3>
                    <span className={`priority priority-${priority}`}>
                      {t.guide.priority[priority]}
                    </span>
                  </div>
                  <div className="next-step">
                    <ArrowRight size={17} aria-hidden="true" />
                    <p>{action.nextStep}</p>
                  </div>
                  <p className="action-reason">{action.reason}</p>
                  {(action.trainer || action.location) && (
                    <p className="action-place">
                      <MapPin size={15} aria-hidden="true" />
                      {[action.trainer, action.location]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                  <p className="action-evidence">
                    <span>{t.guide.evidence[action.evidence]}</span>
                    {action.computed && <span>{t.guide.computed}</span>}
                    {sources.map((source) => (
                      <a
                        className="text-link"
                        href={source.url}
                        target="_blank"
                        rel="noreferrer"
                        key={source.id}
                      >
                        {source.title} <ExternalLink size={13} />
                      </a>
                    ))}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
      {guide.missingInformation.length > 0 && (
        <details className="disclosure">
          <summary>
            {t.guide.missing} <ChevronDown size={15} />
          </summary>
          <ul lang={plan.language}>
            {guide.missingInformation.map((info) => (
              <li key={info}>{info}</li>
            ))}
          </ul>
        </details>
      )}
      <details className="disclosure">
        <summary>
          {t.guide.sources} <ChevronDown size={15} />
        </summary>
        <ul lang={plan.language}>
          {guide.sources.map((source) => (
            <li key={source.id}>
              <a
                className="text-link"
                href={source.url}
                target="_blank"
                rel="noreferrer"
              >
                {source.title} <ExternalLink size={13} />
              </a>{' '}
              {source.note}
            </li>
          ))}
        </ul>
      </details>
      {guide.actions.some((action) => action.computed) && (
        <p className="hint">{t.guide.computedTrust}</p>
      )}
      <p className="hint">{t.guide.trust}</p>
    </article>
  );
}
