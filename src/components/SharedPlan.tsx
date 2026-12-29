import { Save, X } from 'lucide-react';
import type { Character } from '../../shared/types';
import { useI18n } from '../i18n';
import type { PlanView } from '../../shared/talent-plan';
import { MAX_PLANS } from '../lib/talent-plans';
import { PlanNotices } from './TalentPlan';

export function SharedPlan({
  character,
  view,
  ownPlans,
  onSave,
  onDiscard,
}: {
  character: Character;
  view: PlanView;
  ownPlans: number;
  onSave: () => void;
  onDiscard: () => void;
}) {
  const { t } = useI18n();
  const text = t.talents.plan.shared;
  const isFull = ownPlans >= MAX_PLANS;
  return (
    <div className="plan-intro shared-view">
      <div className="notice shared-plan">
        <p>
          <strong>{text.title(`${character.name} ${character.surname}`)}</strong>
        </p>
        {view.plan.name && <p>{text.named(view.plan.name)}</p>}
        <p>{text.intro}</p>
        {isFull ? (
          <p>{text.full(MAX_PLANS)}</p>
        ) : (
          ownPlans > 0 && <p>{text.added}</p>
        )}
        <div className="plan-bar-actions">
          <button type="button" className="button primary" disabled={isFull} onClick={onSave}>
            <Save size={16} aria-hidden="true" /> {text.save}
          </button>
          <button type="button" className="button quiet" onClick={onDiscard}>
            <X size={16} aria-hidden="true" /> {text.discard}
          </button>
        </div>
      </div>
      <PlanNotices view={view} character={character} />
      {view.status === 'changed' && (
        <p className="notice">
          {text.changed}
          {view.unfit.length > 0 && ` ${t.talents.plan.unfit(view.unfit.length)}`}
        </p>
      )}
    </div>
  );
}

export function BrokenPlanLink({ onDiscard }: { onDiscard: () => void }) {
  const { t } = useI18n();
  const text = t.talents.plan.shared;
  return (
    <div className="notice shared-plan broken-plan" role="alert">
      <p>{text.broken}</p>
      <button type="button" className="button quiet" onClick={onDiscard}>
        <X size={16} aria-hidden="true" /> {text.close}
      </button>
    </div>
  );
}
