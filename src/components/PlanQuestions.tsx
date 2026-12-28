import { useI18n } from '../i18n';
import type { PlanAnswer, PlanQuestion } from '../lib/account-sync';
import { characterNameOf, parsePlan, parseSaveId } from '../lib/saves';

export function PlanQuestions({
  questions,
  onAnswer,
}: {
  questions: PlanQuestion[];
  onAnswer: (id: string, keep: PlanAnswer) => void;
}) {
  const { t } = useI18n();
  const text = t.account;
  const summary = (value: string) => {
    const plan = parsePlan(value);
    return (
      plan &&
      [plan.name, text.points(plan.order.length), text.from[plan.start]].filter(Boolean).join(', ')
    );
  };
  return questions.map(({ id, local, remote }) => {
    const name = characterNameOf(parseSaveId(id).key);
    return (
      <section key={id} className="notice plan-question" aria-label={text.question(name)}>
        <p>
          <strong>{text.question(name)}</strong>
        </p>
        <p>{text.questionText}</p>
        <dl>
          <div>
            <dt>{text.here}</dt>
            <dd>{summary(local)}</dd>
          </div>
          <div>
            <dt>{text.there}</dt>
            <dd>{summary(remote)}</dd>
          </div>
        </dl>
        <div className="account-actions">
          <button type="button" className="button quiet" onClick={() => onAnswer(id, 'both')}>
            {text.keepBoth}
          </button>
          <button type="button" className="button quiet" onClick={() => onAnswer(id, 'local')}>
            {text.keepHere}
          </button>
          <button type="button" className="button quiet" onClick={() => onAnswer(id, 'remote')}>
            {text.keepThere}
          </button>
        </div>
      </section>
    );
  });
}
