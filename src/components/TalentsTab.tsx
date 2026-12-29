import { useEffect, useMemo, useState } from 'react';
import { ListOrdered, LoaderCircle, RefreshCw, Share2 } from 'lucide-react';
import type { Character, TalentTree } from '../../shared/types';
import { errorText, useI18n } from '../i18n';
import { planCode, planInLink, planPath, type PlanLink } from '../../shared/plan-link';
import { NO_POINTS, planView, treePoints, type TalentPlan } from '../../shared/talent-plan';
import { followedEntry, freeName, newPlanId, type PlanEntry } from '../lib/talent-plans';
import { leadBranch } from '../lib/talents';
import { useTalentPlan, type EditedPlan } from '../lib/use-talent-plan';
import type { useTalentTrees } from '../lib/use-talent-trees';
import { PlanPicker } from './PlanPicker';
import { BrokenPlanLink, SharedPlan } from './SharedPlan';
import { PlanBar, PlanIntro, PlanOrder } from './TalentPlan';
import { TalentTreePanel, treeStyle } from './TalentTreePanel';

export type TalentMode = 'current' | 'plan' | 'shared';

export function TalentsTab({
  character,
  active,
  talents: { trees, error, loading, retry },
  plans,
  followedPlan,
  onPlan,
  onFollow,
  sharedPlan,
  onSharedPlanClosed,
}: {
  character: Character;
  active: boolean;
  talents: ReturnType<typeof useTalentTrees>;
  plans: PlanEntry[];
  followedPlan: string;
  onPlan: (id: string, plan: TalentPlan | null) => void;
  onFollow: (id: string) => void;
  sharedPlan: PlanLink | null;
  onSharedPlanClosed: () => void;
}) {
  const { t } = useI18n();
  const { code: linkedCode, name: linkedName } = sharedPlan ?? {};
  const shared = useMemo(
    () => (linkedCode === undefined ? null : planInLink({ code: linkedCode, name: linkedName })),
    [linkedCode, linkedName],
  );
  const content = trees.length > 0 ? (
    <TalentTrees
      character={character}
      trees={trees}
      plans={plans}
      followedPlan={followedPlan}
      onPlan={onPlan}
      onFollow={onFollow}
      shared={shared}
      onSharedClosed={onSharedPlanClosed}
    />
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
  return (
    <>
      {sharedPlan && !shared && <BrokenPlanLink onDiscard={onSharedPlanClosed} />}
      {content}
    </>
  );
}

function TalentsSummary({
  character: { specialization: build },
  mode = 'current',
}: {
  character: Character;
  mode?: TalentMode;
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
        {mode !== 'current' && <li className="is-planned">{t.talents.legendPlanned}</li>}
        {mode === 'plan' || (mode === 'current' && build?.unspentPoints) ? (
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
  plans,
  followedPlan,
  onPlan,
  onFollow,
  shared,
  onSharedClosed,
  initialMode = 'current',
}: {
  character: Character;
  trees: TalentTree[];
  plans: PlanEntry[];
  followedPlan: string;
  onPlan: (id: string, plan: TalentPlan | null) => void;
  onFollow: (id: string) => void;
  shared: TalentPlan | null;
  onSharedClosed: () => void;
  initialMode?: TalentMode;
}) {
  const { t } = useI18n();
  const code = shared && planCode(shared);
  const own = plans.find(({ plan }) => planCode(plan) === code);
  const isOwn = own !== undefined;
  const linkedMode = isOwn ? 'plan' : 'shared';
  const [chosenMode, setMode] = useState<TalentMode>(shared ? linkedMode : initialMode);
  const followed = followedEntry(plans, followedPlan);
  const [selected, setSelected] = useState((own ?? followed)?.id ?? '');
  const [draft, setDraft] = useState<{ id: string; name?: string } | null>(null);
  const [seen, setSeen] = useState(shared);
  if (shared !== seen) {
    setSeen(shared);
    if (shared) setMode(linkedMode);
    if (own) setSelected(own.id);
  }
  useEffect(() => {
    if (isOwn) onSharedClosed();
  }, [isOwn, onSharedClosed]);
  const offered = isOwn ? null : shared;
  const mode = chosenMode === 'shared' && !offered ? 'current' : chosenMode;
  const [picked, setPicked] = useState<string | null>(null);
  const saved = plans.find(({ id }) => id === selected);
  const shownEntry = saved ?? (draft?.id === selected ? null : followed);
  const edited: EditedPlan = shownEntry
    ? { ...shownEntry, name: shownEntry.plan.name }
    : { id: selected, name: draft?.name, plan: null };
  const planner = useTalentPlan(character, trees, edited, (id, plan) => {
    if (!plan) setDraft({ id, name: edited.name });
    setSelected(id);
    onPlan(id, plan);
  });
  function createPlan() {
    const id = newPlanId();
    setDraft({ id, name: freeName(plans) });
    setSelected(id);
  }
  function renamePlan(name: string) {
    if (edited.plan) onPlan(edited.id, { ...edited.plan, name });
    else setDraft({ id: edited.id, name });
  }
  const planning = mode === 'plan';
  const { view } = planner;
  const sharedView = offered && planView(offered, trees, character);
  const shownView = planning ? view : mode === 'shared' ? sharedView : null;
  const points = shownView?.points ?? planner.current ?? NO_POINTS;
  const pending = view.steps.filter(({ state }) => state !== 'learned').length;
  const dominant = leadBranch(character.specialization)?.name;
  const shownTree =
    trees.find((tree) => tree.name === picked)?.name ??
    trees.find((tree) => tree.name === dominant)?.name ??
    trees[0]?.name;
  const canSpend = shownView
    ? planning && view.status !== 'changed'
    : (character.specialization?.unspentPoints ?? 0) > 0;
  return (
    <section className="talents-page" aria-labelledby="talents-title">
      <TalentsSummary character={character} mode={mode} />
      <div className="talent-modes" role="group" aria-label={t.talents.plan.mode}>
        <button
          type="button"
          className="button quiet"
          aria-pressed={mode === 'current'}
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
        {offered && (
          <button
            type="button"
            className="button quiet"
            aria-pressed={mode === 'shared'}
            onClick={() => setMode('shared')}
          >
            <Share2 size={16} aria-hidden="true" /> {t.talents.plan.shared.mode}
          </button>
        )}
      </div>
      {planning && followed && (
        <PlanPicker
          entries={plans}
          current={{ id: edited.id, name: edited.name, saved: edited.plan !== null }}
          followed={followed}
          onPick={setSelected}
          onCreate={createPlan}
          onRename={renamePlan}
          onFollow={() => onFollow(edited.id)}
        />
      )}
      {planning && <PlanIntro planner={planner} character={character} />}
      {mode === 'shared' && offered && sharedView && (
        <SharedPlan
          character={character}
          view={sharedView}
          ownPlans={plans.length}
          onSave={() => {
            planner.adopt(
              plans.length ? newPlanId() : '',
              plans.length
                ? { ...offered, name: freeName(plans, offered.name ?? t.talents.plan.shared.mode) }
                : offered,
            );
            setMode('plan');
            onSharedClosed();
          }}
          onDiscard={() => {
            setMode(plans.length ? 'plan' : 'current');
            onSharedClosed();
          }}
        />
      )}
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
              shownView
                ? {
                    view: shownView,
                    edit: planning
                      ? { add: planner.add, remove: planner.removeFrom }
                      : undefined,
                  }
                : undefined
            }
          />
        ))}
      </div>
      {planning && (
        <>
          <PlanBar planner={planner} />
          <PlanOrder
            planner={planner}
            sharePath={view.plan.order.length ? planPath(character, view.plan) : undefined}
          />
        </>
      )}
      {mode === 'shared' && sharedView && sharedView.steps.length > 0 && (
        <PlanOrder planner={{ view: sharedView }} />
      )}
      <p className="hint talents-note">
        {t.talents.hint} {t.talents.english} {t.talents.credit}
      </p>
    </section>
  );
}
