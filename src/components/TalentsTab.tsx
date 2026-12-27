import { useState } from 'react';
import { ListOrdered, LoaderCircle, RefreshCw } from 'lucide-react';
import type { Character, TalentTree } from '../../shared/types';
import { errorText, useI18n } from '../i18n';
import { NO_POINTS, treePoints, type TalentPlan } from '../lib/talent-plan';
import { leadBranch } from '../lib/talents';
import { useTalentPlan } from '../lib/use-talent-plan';
import type { useTalentTrees } from '../lib/use-talent-trees';
import { PlanBar, PlanIntro, PlanOrder } from './TalentPlan';
import { TalentTreePanel, treeStyle } from './TalentTreePanel';

export type TalentMode = 'current' | 'plan';

export function TalentsTab({
  character,
  active,
  talents: { trees, error, loading, retry },
  plan,
  onPlan,
}: {
  character: Character;
  active: boolean;
  talents: ReturnType<typeof useTalentTrees>;
  plan: TalentPlan | null;
  onPlan: (plan: TalentPlan | null) => void;
}) {
  const { t } = useI18n();
  return trees.length > 0 ? (
    <TalentTrees character={character} trees={trees} plan={plan} onPlan={onPlan} />
  ) : (
    <section className="talents-page" aria-labelledby="talents-title">
      <TalentsSummary character={character} />
      {loading || (!error && active) ? (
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

function TalentsSummary({
  character: { specialization: build },
  planning = false,
}: {
  character: Character;
  planning?: boolean;
}) {
  const { t } = useI18n();
  return (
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
        <span className={`talent-balance${build.unspentPoints ? ' has-points' : ''}`}>
          {build.unspentPoints === null
            ? t.talents.unknown
            : build.unspentPoints > 0
              ? t.talents.unspent(build.unspentPoints)
              : t.talents.allSpent}
        </span>
      )}
      <ul className="talent-legend" aria-label={t.talents.legend}>
        <li className="is-maxed">{t.talents.legendMaxed}</li>
        <li className="is-learned">{t.talents.legendLearned}</li>
        {planning && <li className="is-planned">{t.talents.legendPlanned}</li>}
        {planning || build?.unspentPoints ? (
          <li className="is-available">{t.talents.legendAvailable}</li>
        ) : null}
        <li className="is-locked">{t.talents.legendLocked}</li>
      </ul>
    </header>
  );
}

export function TalentTrees({
  character,
  trees,
  plan,
  onPlan,
  initialMode = 'current',
}: {
  character: Character;
  trees: TalentTree[];
  plan: TalentPlan | null;
  onPlan: (plan: TalentPlan | null) => void;
  initialMode?: TalentMode;
}) {
  const { t } = useI18n();
  const [mode, setMode] = useState<TalentMode>(initialMode);
  const [picked, setPicked] = useState<string | null>(null);
  const planner = useTalentPlan(character, trees, plan, onPlan);
  const planning = mode === 'plan';
  const { view } = planner;
  const points = planning ? view.points : (planner.current ?? NO_POINTS);
  const pending = view.steps.filter(({ state }) => state !== 'learned').length;
  const dominant = leadBranch(character.specialization)?.name;
  const shownTree =
    trees.find((tree) => tree.name === picked)?.name ??
    trees.find((tree) => tree.name === dominant)?.name ??
    trees[0]?.name;
  const canSpend = planning
    ? view.status !== 'changed'
    : (character.specialization?.unspentPoints ?? 0) > 0;
  return (
    <section className="talents-page" aria-labelledby="talents-title">
      <TalentsSummary character={character} planning={planning} />
      <div className="talent-modes" role="group" aria-label={t.talents.plan.mode}>
        <button
          type="button"
          className="button quiet"
          aria-pressed={!planning}
          onClick={() => setMode('current')}
        >
          {t.talents.plan.current}
        </button>
        <button
          type="button"
          className="button quiet"
          aria-pressed={planning}
          onClick={() => setMode('plan')}
        >
          <ListOrdered size={16} aria-hidden="true" /> {t.talents.plan.title}
          {pending > 0 && <span>{t.talents.plan.pending(pending)}</span>}
        </button>
      </div>
      {planning && <PlanIntro planner={planner} character={character} />}
      <div className="tree-switch" role="group" aria-label={t.talents.choose}>
        {trees.map((tree) => (
          <button
            key={tree.id}
            aria-pressed={tree.name === shownTree}
            title={tree.name}
            onClick={() => setPicked(tree.name)}
            style={treeStyle(character.class, tree)}
          >
            <span className="tree-crest" aria-hidden="true" />
            <span className="switch-points" aria-hidden="true">
              {treePoints(points, tree)}
            </span>
            <span className="visually-hidden">
              {tree.name}, {t.talents.points(treePoints(points, tree))}
            </span>
          </button>
        ))}
      </div>
      <div className="talent-trees">
        {trees.map((tree) => (
          <TalentTreePanel
            key={tree.id}
            tree={tree}
            characterClass={character.class}
            points={points}
            canSpend={canSpend}
            shown={tree.name === shownTree}
            plan={
              planning
                ? { view, onAdd: planner.add, onRemove: planner.removeFrom }
                : undefined
            }
          />
        ))}
      </div>
      {planning && (
        <>
          <PlanBar planner={planner} />
          <PlanOrder planner={planner} />
        </>
      )}
      <p className="hint talents-note">
        {t.talents.hint} {t.talents.english} {t.talents.credit}
      </p>
    </section>
  );
}
