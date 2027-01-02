import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ChevronDown, Compass, Crown, Flame, LoaderCircle, Shield, Sparkles, Swords } from 'lucide-react';
import { buildName } from '../../shared/build-names';
import { openGoals } from '../../shared/gear-goals';
import { normalizeSpellSelections } from '../../shared/spell-selections';
import { chosenPlaystyle, plannedPlaystyle, playstylesFor } from '../../shared/playstyles';
import {
  applyTrainingPriorities,
  trainingPrioritiesFor,
  upcomingCoreRanks,
} from '../../shared/training-priorities';
import type {
  Character,
  Goal,
  Guide,
  SelectedSpell,
  SpellCatalogResponse,
  SpellTrainingPlan,
} from '../../shared/types';
import { errorText, formatWait, useI18n } from '../i18n';
import { ApiError, request } from '../lib/api';
import { goalsFor, initialGoal } from '../lib/goals';
import { carryChoices, planChoices } from '../lib/plan-choices';
import { readCollected, readGoals, readQuota, writeQuota, type SavedPlan } from '../lib/storage';
import type { NextTalents } from '../../shared/talent-plan';
import { useNow } from '../lib/use-now';
import { useSpellCatalog } from '../lib/use-spell-catalog';
import { EndgamePanel } from './EndgamePanel';
import { NextTalentsPanel } from './NextTalents';
import { PlanView } from './PlanView';
import { SpellDetailsButton } from './SpellDetailsButton';
import { SpellPicker } from './SpellPicker';

const GOAL_ICONS: Record<Goal, typeof Flame> = {
  leveling: Flame,
  raids: Crown,
  dungeons: Shield,
  pvp: Swords,
};

function NextUnlocks({
  character,
  catalog,
  training,
}: {
  character: Character;
  catalog: SpellCatalogResponse | null;
  training: SpellTrainingPlan;
}) {
  const { t, lang } = useI18n();
  const unlocks = upcomingCoreRanks(
    training,
    catalog?.spells ?? [],
    character.level,
  );
  if (!unlocks.length) return null;
  const levels = [...new Set(unlocks.map((unlock) => unlock.unlocksAtLevel))];
  return (
    <section className="panel padded">
      <header className="section-head">
        <h2>{t.unlocks.title}</h2>
      </header>
      <p className="muted">
        {t.unlocks.intro(`${buildName(training.build ?? '', lang)} ${character.class}`)}
      </p>
      <ol className="unlock-list">
        {levels.map((level) => (
          <li key={level}>
            <h3>{t.unlocks.atLevel(level)}</h3>
            <ul>
              {unlocks
                .filter((unlock) => unlock.unlocksAtLevel === level)
                .map((unlock) => {
                  const spell = catalog?.spells.find(
                    (entry) => entry.key === unlock.key,
                  );
                  const rank = spell?.ranks.find(
                    (entry) => entry.rank === unlock.rank,
                  );
                  return (
                    <li key={unlock.key}>
                      {spell && rank && (
                        <SpellDetailsButton
                          spell={spell}
                          rank={rank}
                          build={catalog?.build}
                          icon
                        />
                      )}
                      <span>
                        {unlock.name}
                        <small>{t.unlocks.rank(unlock.rank)}</small>
                      </span>
                    </li>
                  );
                })}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function GuideTab({
  character,
  plan,
  talents,
  playstyle,
  onPlaystyle,
  savedSpells,
  onSpells,
  aiConfigured,
  onPlan,
}: {
  character: Character;
  plan: SavedPlan | null;
  talents: NextTalents | null;
  playstyle: string | null;
  onPlaystyle: (playstyle: string | null) => void;
  savedSpells: SelectedSpell[];
  onSpells: (spells: SelectedSpell[]) => void;
  aiConfigured: boolean;
  onPlan: (plan: SavedPlan) => void;
}) {
  const { t, lang } = useI18n();
  const spells = useSpellCatalog(character);
  const [goal, setGoal] = useState<Goal>(() =>
    initialGoal(character.level, plan?.goal),
  );
  const [refining, setRefining] = useState(false);
  const [location, setLocation] = useState('');
  const [budget, setBudget] = useState('');
  const [question, setQuestion] = useState('');
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [quota, setQuota] = useState(readQuota);
  const [blockedUntil, setBlockedUntil] = useState(() =>
    quota?.remaining === 0 ? quota.resetAt : 0,
  );
  const [justBuilt, setJustBuilt] = useState(0);
  const abort = useRef<AbortController | null>(null);
  const result = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const problem = useRef<HTMLParagraphElement>(null);

  const planning = startedAt !== null;
  const [tickUntil, setTickUntil] = useState(() => quota?.resetAt ?? 0);
  const now = useNow(planning || Date.now() < Math.max(blockedUntil, tickUntil));
  const blocked = blockedUntil > now;
  const liveQuota = quota && quota.resetAt > now ? quota : null;

  const training = useMemo(
    () =>
      trainingPrioritiesFor(character, goal, spells.catalog?.spells ?? [], playstyle),
    [character, goal, spells.catalog, playstyle],
  );
  const spellRanks = useMemo(
    () =>
      spells.catalog?.available
        ? applyTrainingPriorities(
            normalizeSpellSelections(savedSpells, spells.catalog.spells, character.level),
            training,
          )
        : [],
    [savedSpells, spells.catalog, character.level, training],
  );
  const styles = goal === 'pvp' ? [] : playstylesFor(character.class);
  const byTalents = plannedPlaystyle(character)?.name[lang];

  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    if (planning)
      result.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [planning]);
  useEffect(() => {
    if (error !== null)
      problem.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [error]);
  useEffect(() => {
    if (justBuilt) heading.current?.focus({ preventScroll: true });
  }, [justBuilt]);

  async function build(event: FormEvent) {
    event.preventDefault();
    if (planning || blocked) return;
    const controller = new AbortController();
    abort.current = controller;
    setStartedAt(Date.now());
    setError(null);
    try {
      const { data, headers } = await request<Guide>(
        '/api/guide',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            character: {
              region: character.region,
              name: character.name,
              surname: character.surname,
            },
            goal,
            spellRanks,
            location,
            budgetGold: budget === '' ? null : Number(budget),
            question,
            playstyle,
            collectedLoot: readCollected(character),
            gearGoals: openGoals(readGoals(character), character),
            ...planChoices(plan),
            language: lang,
          }),
        },
        100000,
      );
      onPlan(
        carryChoices(plan, {
          guide: data,
          goal,
          language: lang,
          level: character.level,
          done: [],
          savedAt: Date.now(),
        }),
      );
      setJustBuilt(Date.now());
      const remaining = Number(headers.get('ratelimit-remaining') ?? NaN);
      const reset = Number(headers.get('ratelimit-reset') ?? NaN);
      if (Number.isFinite(remaining) && reset > 0) {
        const next = { remaining, resetAt: Date.now() + reset * 1000 };
        setQuota(next);
        writeQuota(next);
        setTickUntil(next.resetAt);
        if (remaining === 0) setBlockedUntil(next.resetAt);
      }
    } catch (cause) {
      if (controller.signal.aborted) return;
      setError(cause);
      if (cause instanceof ApiError && cause.retryAfterSeconds)
        setBlockedUntil(Date.now() + cause.retryAfterSeconds * 1000);
    } finally {
      if (!controller.signal.aborted) setStartedAt(null);
    }
  }

  const wait = formatWait((blockedUntil - now) / 1000);
  const limited = error instanceof ApiError && error.code === 'RATE_LIMITED';
  const paused = error instanceof ApiError && ['AI_PAUSED', 'AI_BUSY'].includes(error.code);
  const buildButton = (
    <button
      className="button primary plan-button"
      disabled={planning || blocked || !aiConfigured}
    >
      {planning ? (
        <LoaderCircle className="spin" size={18} />
      ) : (
        <Sparkles size={18} />
      )}
      {planning
        ? t.guide.building
        : blocked
          ? t.guide.waitButton(wait)
          : plan
            ? t.guide.rebuild
            : t.guide.build}
    </button>
  );

  return (
    <div className={`guide-layout ${plan || planning ? 'has-result' : ''}`}>
      <form
        id="plan-setup"
        className={`panel padded guide-setup ${refining ? '' : 'is-sticky'}`}
        onSubmit={(event) => void build(event)}
      >
        <h2>{t.guide.setup}</h2>
        <fieldset className="goal-field">
          <legend>{t.guide.goalLabel}</legend>
          <div className="goal-options">
            {goalsFor(character.level).map((value) => {
              const Icon = GOAL_ICONS[value];
              return (
                <label key={value} className={goal === value ? 'selected' : ''}>
                  <input
                    type="radio"
                    name="goal"
                    value={value}
                    checked={goal === value}
                    onChange={() => setGoal(value)}
                  />
                  <Icon size={17} aria-hidden="true" />
                  {t.guide.goals[value]}
                </label>
              );
            })}
          </div>
        </fieldset>
        {styles.length > 1 && (
          <label className="style-field">
            {t.dungeons.style}
            <select
              value={chosenPlaystyle(character, goal, playstyle)?.id ?? ''}
              onChange={(event) => onPlaystyle(event.target.value || null)}
            >
              <option value="">{t.guide.byTalents(byTalents)}</option>
              {styles.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name[lang]}
                </option>
              ))}
            </select>
          </label>
        )}
        {buildButton}
        <p className="quota">
          {!aiConfigured
            ? t.guide.notConfigured
            : liveQuota
              ? t.guide.quotaLeft(
                  liveQuota.remaining,
                  formatWait((liveQuota.resetAt - now) / 1000),
                )
              : t.guide.quotaDefault}
          {plan && aiConfigured && !blocked && ` ${t.guide.replaceNote}`}
        </p>
        {aiConfigured && <p className="quota">{t.guide.aiNote}</p>}
        {error !== null && (
          <p
            ref={problem}
            className={`plan-problem ${limited || paused ? 'notice' : 'error-message'}`}
            role="alert"
          >
            {errorText(t, error)}{' '}
            {blockedUntil > 0 &&
              limited &&
              (blocked ? t.retryIn(wait) : t.retryNow)}
          </p>
        )}
        <details
          className="refine"
          onToggle={(event) => {
            if (event.target === event.currentTarget)
              setRefining(event.currentTarget.open);
          }}
        >
          <summary>
            <span>
              {t.guide.refine}
              <small>{t.guide.refineHint}</small>
            </span>
            <ChevronDown size={18} aria-hidden="true" />
          </summary>
          <div className="refine-body">
            <p className="quota">{t.guide.refineNote}</p>
            <label>
              {t.guide.question}
              <textarea
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                rows={3}
                placeholder={t.guide.questionPlaceholder}
                maxLength={2000}
              />
            </label>
            <div className="refine-row">
              <label>
                {t.guide.location}
                <input
                  value={location}
                  onChange={(event) => setLocation(event.target.value)}
                  placeholder={t.guide.locationPlaceholder}
                  maxLength={200}
                />
              </label>
              <label>
                {t.guide.gold}
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="1000000"
                  step="0.01"
                  value={budget}
                  onChange={(event) => setBudget(event.target.value)}
                  placeholder="0.00"
                />
              </label>
            </div>
            <SpellPicker
              character={character}
              state={spells}
              training={training}
              selection={spellRanks}
              onChange={onSpells}
            />
            {buildButton}
          </div>
        </details>
      </form>
      <div className="guide-result" ref={result} aria-busy={planning}>
        <p className="visually-hidden" role="status">
          {planning ? t.guide.progressTitle : justBuilt ? t.guide.ready : ''}
        </p>
        {planning ? (
          <section className="panel padded plan-loading" aria-hidden="true">
            <h2>{t.guide.progressTitle}</h2>
            <p className="muted">
              {t.guide.progressText(
                Math.max(0, Math.floor((now - startedAt) / 1000)),
              )}
            </p>
            {[0, 1, 2].map((row) => (
              <div className="skeleton" key={row}>
                <span />
                <span />
                <span />
              </div>
            ))}
          </section>
        ) : plan ? (
          <PlanView
            key={plan.savedAt}
            plan={plan}
            character={character}
            talents={talents}
            catalog={spells.catalog}
            headingRef={heading}
            onChange={onPlan}
          />
        ) : (
          <section className="plan-empty">
            <Compass size={32} aria-hidden="true" />
            <h2>{t.guide.emptyTitle(character.name)}</h2>
            <p>{t.guide.emptyText}</p>
          </section>
        )}
        {talents && <NextTalentsPanel talents={talents} character={character} />}
        <EndgamePanel character={character} />
        <NextUnlocks
          character={character}
          catalog={spells.catalog}
          training={training}
        />
      </div>
    </div>
  );
}
