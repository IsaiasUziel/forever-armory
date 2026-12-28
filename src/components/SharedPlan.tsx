import { Save, X } from 'lucide-react';
import type { Character } from '../../shared/types';
import { useI18n } from '../i18n';
import type { PlanView } from '../lib/talent-plan';
import { PlanNotices } from './TalentPlan';

export function SharedPlan({
  character,
  view,
  ownPoints,
  onSave,
  onDiscard,
}: {
  character: Character;
  view: PlanView;
  ownPoints: number;
  onSave: () => void;
  onDiscard: () => void;
}) {
  const { t } = useI18n();
  const text = t.talents.plan.shared;
  return (
    <div className="plan-intro shared-view">
      <div className="notice shared-plan">
        <p>
          <strong>{text.title(`${character.name} ${character.surname}`)}</strong>
        </p>
        <p>{text.intro}</p>
        {ownPoints > 0 && <p>{text.replaces(ownPoints)}</p>}
        <div className="plan-bar-actions">
          <button type="button" className="button primary" onClick={onSave}>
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
