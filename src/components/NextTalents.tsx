import { ArrowRight, Sparkles } from 'lucide-react';
import { characterPath } from '../../shared/character-path';
import type { Character, GuideAction } from '../../shared/types';
import { useI18n } from '../i18n';
import type { NextTalents, PlanStep } from '../../shared/talent-plan';
import type { Messages } from '../locales/en';
import { Link } from './Link';

const SHOWN = 6;

const rankText = (t: Messages, { rank, node }: PlanStep) =>
  t.talents.plan.rank(rank, node.ranks.length);

const levelText = (t: Messages, { level }: PlanStep) =>
  level === null ? '' : t.character.level(level);

function TalentRow({ step, label }: { step: PlanStep; label?: string }) {
  const { t } = useI18n();
  return (
    <>
      <span className="item-icon">
        {step.node.icon ? (
          <img src={step.node.icon} alt="" loading="lazy" />
        ) : (
          <Sparkles size={16} aria-hidden="true" />
        )}
      </span>
      <span>
        {label && <small>{label}</small>}
        <span lang="en">{step.node.name}</span>
        <small>
          {rankText(t, step)} · <span lang="en">{step.tree.name}</span>
        </small>
      </span>
    </>
  );
}

export function NextTalent({ talents }: { talents: NextTalents }) {
  const { t } = useI18n();
  const text = t.talents.next;
  if (talents.status !== 'ready') return <p className="next-talent-note">{text[talents.status]}</p>;
  const [step] = [...talents.now, ...talents.later];
  const label = [
    step.state === 'now' ? text.now : text.planned,
    levelText(t, step),
  ].filter(Boolean).join(' · ');
  return (
    <div className="next-talent">
      <TalentRow step={step} label={label} />
    </div>
  );
}

export function NextTalentsPanel({
  talents,
  character,
}: {
  talents: NextTalents;
  character: Character;
}) {
  const { t } = useI18n();
  const text = t.talents.next;
  const steps = talents.status === 'ready' ? [...talents.now, ...talents.later] : [];
  return (
    <section className="panel padded" aria-labelledby="next-talents-title">
      <header className="section-head">
        <h2 id="next-talents-title">{text.title}</h2>
      </header>
      {talents.status === 'ready' ? (
        <>
          <p className="muted">
            {[talents.planName ? text.introNamed(talents.planName) : text.intro, steps.length > SHOWN && text.shown(SHOWN, steps.length)]
              .filter(Boolean)
              .join(' ')}
          </p>
          <ol className="unlock-list next-talents">
            {steps.slice(0, SHOWN).map((step) => (
              <li key={step.index}>
                <h3>
                  {[levelText(t, step), step.state === 'now' && text.now]
                    .filter(Boolean)
                    .join(' · ')}
                </h3>
                <div className="next-talent">
                  <TalentRow step={step} />
                </div>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <p className="muted">{text[talents.status]}</p>
      )}
      <Link className="text-link spec-link" href={characterPath(character, 'talents')}>
        {t.guide.openTab.talents} <ArrowRight size={15} aria-hidden="true" />
      </Link>
    </section>
  );
}

export function withPlannedTalents(
  action: GuideAction,
  talents: NextTalents | null,
  t: Messages,
): GuideAction {
  if (
    !action.computed ||
    action.category !== 'talents' ||
    talents?.status !== 'ready' ||
    !talents.now.length
  )
    return action;
  const text = t.talents.next;
  const { now, unplanned } = talents;
  const note = [
    now.length > SHOWN && text.shownNow(SHOWN, now.length),
    unplanned > 0 && text.unplanned(unplanned),
    text.estimate,
  ]
    .filter(Boolean)
    .join(' ');
  const shown = now.slice(0, SHOWN);
  return {
    ...action,
    groups: [
      {
        title: text.group,
        entries: shown.map((step) => ({
          name: step.node.name,
          icon: step.node.icon,
          label: levelText(t, step),
          detail: `${rankText(t, step)} · ${step.tree.name}`,
        })),
      },
    ],
    note,
    nextStep: [
      ...shown.map((step) => `${levelText(t, step)}: ${step.node.name}, ${rankText(t, step)}.`),
      note,
    ].join(' '),
  };
}
