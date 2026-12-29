import { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Compass,
  Flame,
  Github,
  Hammer,
  LoaderCircle,
  RefreshCw,
  ScrollText,
  Search,
  Shield,
  Sparkles,
  Star,
  Swords,
  X,
} from 'lucide-react';
import { Analytics } from '@vercel/analytics/react';
import {
  characterPath,
  parseCharacterPath,
  TABS,
  type Tab,
} from '../shared/character-path';
import { distinctPlaystyle } from '../shared/playstyles';
import type { AppStatus, Character, Language, SelectedSpell, TopSearch } from '../shared/types';
import { Account } from './components/Account';
import { CharacterTab } from './components/CharacterTab';
import { CopyLinkButton } from './components/CopyLinkButton';
import { DungeonsTab } from './components/DungeonsTab';
import { GuideTab } from './components/GuideTab';
import { InstallApp } from './components/InstallApp';
import { Link, navigate, NAVIGATE_EVENT } from './components/Link';
import { LookupForm, type LookupTarget } from './components/LookupForm';
import { MyCharacters } from './components/MyCharacters';
import { ProfessionsTab } from './components/ProfessionsTab';
import { QuestsTab } from './components/QuestsTab';
import { TalentsTab } from './components/TalentsTab';
import { errorText, gameText, identityText, useI18n } from './i18n';
import { ApiError, request } from './lib/api';
import { planLinkIn, withoutPlanLink, type PlanLink } from '../shared/plan-link';
import { planProgress } from './lib/plan-progress';
import { nextTalents, type TalentPlan } from '../shared/talent-plan';
import { followedEntry, planName, withPlan, type PlanEntry } from './lib/talent-plans';
import { isSignedInHere } from './lib/account-session';
import { useTalentTrees } from './lib/use-talent-trees';
import { publishTopSearches } from './lib/use-top-searches';
import {
  characterKey,
  ownCharacter,
  readCollected,
  readGoals,
  readOwnCharacters,
  readPlan,
  readPlaystyle,
  readRecent,
  readSelection,
  readFollowedPlan,
  readTalentPlansOf,
  RECENT_LIMIT,
  recentKey,
  writeCollected,
  writeGoals,
  writeOwnCharacters,
  writeFollowedPlan,
  writePlan,
  writePlaystyle,
  writeRecent,
  writeSelection,
  writeTalentPlan,
  type OwnCharacter,
  type RecentEntry,
  type SavedPlan,
} from './lib/storage';
import {
  dismissChanges,
  forgetVisits,
  recordVisit,
  type VisitChanges,
} from './lib/visits';

const REPOSITORY_URL = 'https://github.com/IsaiasUziel/forever-armory';

const TAB_ICONS = {
  character: Shield,
  talents: Sparkles,
  guide: Compass,
  dungeons: Swords,
  professions: Hammer,
  quests: ScrollText,
};

const sameCharacter = (a: LookupTarget, b: LookupTarget) =>
  a.region === b.region &&
  a.name.toLowerCase() === b.name.toLowerCase() &&
  a.surname.toLowerCase() === b.surname.toLowerCase();

function LanguageSwitch() {
  const { t, lang, setLang } = useI18n();
  return (
    <div className="language" role="group" aria-label={t.app.language}>
      {(
        [
          ['es', 'Español', 'ES'],
          ['en', 'English', 'EN'],
        ] as [Language, string, string][]
      ).map(([value, name, short]) => (
        <button
          key={value}
          lang={value}
          aria-label={name}
          aria-pressed={lang === value}
          onClick={() => setLang(value)}
        >
          {short}
        </button>
      ))}
    </div>
  );
}

function SaveButton({
  character,
  saved,
  onToggle,
}: {
  character: Character;
  saved: boolean;
  onToggle: () => void;
}) {
  const { t } = useI18n();
  const label = saved ? t.mine.unsave : t.mine.save;
  return (
    <button
      className={`button quiet save-character ${saved ? 'is-saved' : ''}`}
      onClick={onToggle}
      aria-label={`${label}: ${character.name} ${character.surname}`}
      title={label}
    >
      <Star size={17} aria-hidden="true" fill={saved ? 'currentColor' : 'none'} />
      <span>{saved ? t.mine.saved : t.mine.short}</span>
    </button>
  );
}

function countSearch(character: Character) {
  void request<{ counted: boolean; characters?: TopSearch[] }>('/api/searches', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      region: character.region,
      name: character.name,
      surname: character.surname,
    }),
  })
    .then(({ data }) => {
      if (data.characters) publishTopSearches(data.characters);
    })
    .catch(() => undefined);
}

function Loading() {
  const { t } = useI18n();
  return (
    <section className="plan-empty" role="status">
      <LoaderCircle className="spin" size={32} />
      <h2>{t.home.loadingTitle}</h2>
      <p>{t.home.loadingText}</p>
    </section>
  );
}

function Welcome() {
  const { t } = useI18n();
  return (
    <div className="welcome">
      <section>
        <h2>{t.home.getTitle}</h2>
        <dl>
          {t.home.gets.map(([title, text]) => (
            <div key={title}>
              <dt>{title}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section>
        <h2>{t.home.needTitle}</h2>
        <ul>
          {t.home.needs.map((need) => (
            <li key={need}>{need}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}

const openedFromLink = () => parseCharacterPath(window.location.pathname) !== null;

const without = (list: OwnCharacter[], { region, slug }: Pick<Character, 'region' | 'slug'>) =>
  list.filter((entry) => characterKey(entry) !== characterKey({ region, slug }));

export default function App() {
  const { t, lang } = useI18n();
  const [character, setCharacter] = useState<Character | null>(null);
  const [plan, setPlan] = useState<SavedPlan | null>(null);
  const [playstyle, setPlaystyle] = useState<string | null>(null);
  const [spells, setSpells] = useState<SelectedSpell[]>([]);
  const [collected, setCollected] = useState<ReadonlySet<number>>(new Set());
  const [goals, setGoals] = useState<string[]>([]);
  const [talentPlans, setTalentPlans] = useState<PlanEntry[]>([]);
  const [followedPlan, setFollowedPlan] = useState('');
  const [sharedPlan, setSharedPlan] = useState<PlanLink | null>(null);
  const [changes, setChanges] = useState<VisitChanges | null>(null);
  const [tab, setTab] = useState<Tab>('character');
  const [status, setStatus] = useState<AppStatus | null>(null);
  const [target, setTarget] = useState<LookupTarget | null>(null);
  const [searching, setSearching] = useState(openedFromLink);
  const [searchError, setSearchError] = useState<unknown>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [recent, setRecent] = useState<RecentEntry[]>(readRecent);
  const [own, setOwn] = useState<OwnCharacter[]>(readOwnCharacters);
  const talents = useTalentTrees(character, tab === 'talents' || talentPlans.length > 0);
  const searchAbort = useRef<AbortController | null>(null);
  const started = useRef(false);
  const tabBar = useRef<HTMLElement>(null);
  const shown = useRef<Character | null>(null);
  const [notices, setNotices] = useState<HTMLElement | null>(null);
  shown.current = character;

  function changeOwn(change: (previous: OwnCharacter[]) => OwnCharacter[]) {
    const updated = change(readOwnCharacters());
    writeOwnCharacters(updated);
    setOwn(updated);
  }

  async function lookup(
    next: LookupTarget,
    {
      nextTab = 'character' as Tab,
      keepTab = false,
      replace = false,
    } = {},
  ) {
    searchAbort.current?.abort();
    const controller = new AbortController();
    searchAbort.current = controller;
    setTarget(next);
    setSearching(true);
    setSearchError(null);
    try {
      const { data } = await request<Character>(
        `/api/character?${new URLSearchParams({
          region: next.region,
          name: next.name,
          surname: next.surname,
        })}`,
        { signal: controller.signal },
      );
      setCharacter(data);
      setPlan(readPlan(data));
      setPlaystyle(readPlaystyle(data));
      setSpells(readSelection(data));
      setCollected(new Set(readCollected(data)));
      setGoals(readGoals(data));
      setTalentPlans(readTalentPlansOf(data));
      setFollowedPlan(readFollowedPlan(data));
      const path = parseCharacterPath(window.location.pathname);
      const linked =
        path && sameCharacter(path, data) ? planLinkIn(window.location) : null;
      const refreshed = shown.current !== null && sameCharacter(shown.current, data);
      setSharedPlan((previous) => linked ?? (refreshed ? previous : null));
      countSearch(data);
      setSearchOpen(false);
      const visited = ownCharacter(data);
      const saved = readOwnCharacters().some(
        (entry) => characterKey(entry) === characterKey(visited),
      );
      if (saved) changeOwn((previous) => [visited, ...without(previous, visited)]);
      setChanges(saved ? recordVisit(data) : null);
      const entry: RecentEntry = {
        region: data.region,
        name: data.name,
        surname: data.surname,
        level: data.level,
        characterClass: data.class,
        lastUsed: Date.now(),
      };
      setRecent((previous) => {
        const updated = [
          entry,
          ...previous.filter((item) => recentKey(item) !== recentKey(entry)),
        ].slice(0, RECENT_LIMIT);
        writeRecent(updated);
        return updated;
      });
      shown.current = data;
      const openTab = keepTab
        ? parseCharacterPath(window.location.pathname)?.tab
        : undefined;
      const rest = replace ? window.location.search + window.location.hash : '';
      navigate(characterPath(data, openTab ?? nextTab) + rest, replace);
    } catch (error) {
      if (searchAbort.current === controller && !controller.signal.aborted)
        setSearchError(error);
    } finally {
      if (searchAbort.current === controller) setSearching(false);
    }
  }

  function followPath() {
    const path = parseCharacterPath(window.location.pathname);
    if (!path) {
      searchAbort.current?.abort();
      setSearching(false);
      setSearchError(null);
      setCharacter(null);
      setPlan(null);
      return;
    }
    if (shown.current && sameCharacter(shown.current, path)) {
      setTab(path.tab);
      const linked = planLinkIn(window.location);
      if (linked) setSharedPlan(linked);
      const top = tabBar.current?.offsetTop ?? 0;
      if (window.scrollY > top) window.scrollTo({ top });
    } else void lookup(path, { nextTab: path.tab, replace: true });
  }
  const follow = useRef(followPath);
  follow.current = followPath;

  useEffect(() => {
    if (!started.current) {
      started.current = true;
      request<AppStatus>('/api/status')
        .then(({ data }) => setStatus(data))
        .catch(() => setStatus(null));
      if (openedFromLink()) follow.current();
    }
    const onMove = () => follow.current();
    window.addEventListener('popstate', onMove);
    window.addEventListener(NAVIGATE_EVENT, onMove);
    return () => {
      window.removeEventListener('popstate', onMove);
      window.removeEventListener(NAVIGATE_EVENT, onMove);
    };
  }, []);

  useEffect(() => {
    document.title = character
      ? `${character.name} ${character.surname} · Forever Armory`
      : 'Forever Armory';
  }, [character]);

  function updatePlan(next: SavedPlan) {
    if (!character) return;
    setPlan(next);
    writePlan(character, next);
  }

  function updatePlaystyle(chosen: string | null) {
    if (!character) return;
    setPlaystyle(chosen);
    writePlaystyle(character, chosen);
  }

  function updateSpells(next: SelectedSpell[]) {
    if (!character) return;
    setSpells(next);
    writeSelection(character, next);
  }

  function updateCollected(items: ReadonlySet<number>) {
    if (!character) return;
    setCollected(items);
    writeCollected(character, items);
  }

  function updateGoals(next: string[]) {
    if (!character) return;
    setGoals(next);
    writeGoals(character, next);
  }

  function updateTalentPlan(id: string, next: TalentPlan | null) {
    if (!character) return;
    setTalentPlans((previous) => withPlan(previous, id, next));
    writeTalentPlan(character, id, next);
  }

  function followTalentPlan(id: string) {
    if (!character) return;
    setFollowedPlan(id);
    writeFollowedPlan(character, id);
  }

  function closeSharedPlan() {
    setSharedPlan(null);
    if (planLinkIn(window.location))
      window.history.replaceState(null, '', withoutPlanLink(window.location));
  }

  function showPulledSaves() {
    setOwn(readOwnCharacters());
    if (!shown.current) return;
    setPlan(readPlan(shown.current));
    setPlaystyle(readPlaystyle(shown.current));
    setSpells(readSelection(shown.current));
    setCollected(new Set(readCollected(shown.current)));
    setGoals(readGoals(shown.current));
    setTalentPlans(readTalentPlansOf(shown.current));
    setFollowedPlan(readFollowedPlan(shown.current));
  }

  function toggleOwn(current: Character) {
    changeOwn((previous) => [
      ...(isOwn ? [] : [ownCharacter(current)]),
      ...without(previous, current),
    ]);
    if (isOwn) forgetVisits(current);
    setChanges(isOwn ? null : recordVisit(current));
  }

  function saveRecent(entries: RecentEntry[]) {
    setRecent(entries);
    writeRecent(entries);
  }

  const errorMessage = searchError
    ? `${errorText(t, searchError)}${character ? ` ${t.lookup.unchanged}` : ''}`
    : '';
  const isOwn =
    character !== null &&
    own.some((entry) => characterKey(entry) === characterKey(character));
  const staysHere =
    character !== null &&
    !isOwn &&
    isSignedInHere() &&
    ((tab === 'character' && goals.length > 0) ||
      (tab === 'guide' && plan !== null) ||
      (tab === 'talents' && talentPlans.length > 0) ||
      (tab === 'dungeons' && (collected.size > 0 || goals.length > 0)));
  const myCharacters = (
    <MyCharacters
      characters={character ? without(own, character) : own}
      onRemove={(entry) => {
        changeOwn((previous) => without(previous, entry));
        forgetVisits(entry);
      }}
    />
  );
  const lookupForm = (autoFocus: boolean) => (
    <LookupForm
      initial={target}
      searching={searching}
      error={errorMessage}
      suggestions={searchError instanceof ApiError ? searchError.suggestions : []}
      recent={recent.filter((entry) => !own.some((mine) => sameCharacter(mine, entry)))}
      configured={status?.blizzardConfigured !== false}
      autoFocus={autoFocus}
      onLookup={(next) => void lookup(next)}
      onRemove={(entry) =>
        saveRecent(recent.filter((item) => recentKey(item) !== recentKey(entry)))
      }
      onClear={() => saveRecent([])}
    />
  );
  const progress = plan && planProgress(plan);
  const followed = followedEntry(talentPlans, followedPlan);
  const next = character && followed && nextTalents(followed.plan, talents.trees, character);
  const upcomingTalents =
    next && talentPlans.length > 1 ? { ...next, planName: planName(followed?.plan.name) } : next;

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        {t.app.skip}
      </a>
      <header className="topbar">
        <Link className="brand" href="/" aria-label={t.app.home}>
          <span className="brand-mark" aria-hidden="true">
            <Shield size={21} />
            <Flame size={12} />
          </span>
          <span>
            FOREVER<span className="brand-sub">{t.app.tagline}</span>
          </span>
        </Link>
        <span className="build-badge">
          {import.meta.env.DEV ? t.app.local : t.app.beta}
        </span>
        <a
          className="repo-link"
          href={REPOSITORY_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t.app.source}
          title={t.app.source}
        >
          <Github size={18} aria-hidden="true" />
          <span className="repo-name" aria-hidden="true">
            forever-armory
          </span>
        </a>
        <LanguageSwitch />
        <Account notices={notices} onPulled={showPulledSaves} />
      </header>
      <main id="main">
        <div ref={setNotices} />
        {!character && searching && openedFromLink() ? (
          <Loading />
        ) : !character ? (
          <>
            <section className="page-heading">
              <h1>{t.home.title}</h1>
              {!own.length && <p>{t.home.intro}</p>}
            </section>
            {myCharacters}
            {lookupForm(false)}
            <InstallApp />
            {searching ? <Loading /> : <Welcome />}
          </>
        ) : (
          <>
            <header className="character-header">
              {character.media.avatar ? (
                <img
                  className="character-avatar"
                  src={character.media.avatar}
                  alt=""
                  width={64}
                  height={64}
                />
              ) : (
                <span className="character-avatar" aria-hidden="true">
                  <Shield size={28} />
                </span>
              )}
              <div className="character-identity">
                <h1>
                  {character.name} {character.surname}
                </h1>
                <p>
                  <span
                    className="class-text"
                    data-class={character.class.toLowerCase()}
                  >
                    {identityText(t, character)}
                  </span>
                  <span>
                    {[
                      character.specialization?.spentPoints
                        ? (distinctPlaystyle(character, playstyle)?.name[lang] ??
                          character.specialization.name)
                        : '',
                      gameText(t.game, character.faction),
                      character.guild ? `<${character.guild}>` : '',
                      t.lookup.regions[character.region],
                      character.ruleset,
                      character.averageItemLevel !== null
                        ? `${t.character.itemLevel} ${character.averageItemLevel}`
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </p>
              </div>
              <SaveButton
                character={character}
                saved={isOwn}
                onToggle={() => toggleOwn(character)}
              />
              <div className="character-actions">
                <button
                  className="button quiet"
                  disabled={searching}
                  title={t.character.fetched(
                    new Date(character.fetchedAt).toLocaleTimeString(lang, {
                      hour: '2-digit',
                      minute: '2-digit',
                    }),
                  )}
                  onClick={() =>
                    void lookup(character, { keepTab: true, replace: true })
                  }
                >
                  <RefreshCw size={16} className={searching ? 'spin' : ''} />
                  {searching ? t.character.refreshing : t.character.refresh}
                </button>
                <CopyLinkButton
                  path={characterPath(character)}
                  label={t.character.share}
                  failed={t.character.copyFailed}
                />
                <button
                  className="button quiet"
                  aria-expanded={searchOpen}
                  onClick={() => {
                    setTarget(null);
                    setSearchError(null);
                    setSearchOpen(!searchOpen);
                  }}
                >
                  {searchOpen ? <X size={16} /> : <Search size={16} />}
                  {searchOpen ? t.lookup.close : t.lookup.another}
                </button>
              </div>
            </header>
            {searchOpen && myCharacters}
            {(searchOpen || errorMessage) && lookupForm(searchOpen)}
            {character.incomplete && (
              <p className="notice profile-incomplete" role="status">
                {t.character.incomplete}
              </p>
            )}
            <nav className="tabs" aria-label={t.tabs.label} ref={tabBar}>
              {TABS.map((value) => {
                const Icon = TAB_ICONS[value];
                return (
                  <Link
                    key={value}
                    href={characterPath(character, value)}
                    aria-current={tab === value ? 'page' : undefined}
                  >
                    <Icon size={17} aria-hidden="true" />
                    {t.tabs[value]}
                    {value === 'guide' && progress && (
                      <span className="tab-count">
                        {progress.done}/{progress.total}
                      </span>
                    )}
                    {value === 'quests' &&
                      character.questsInProgress.length > 0 && (
                        <span className="tab-count">
                          {character.questsInProgress.length}
                        </span>
                      )}
                  </Link>
                );
              })}
            </nav>
            {staysHere && (
              <p className="notice stays-here" role="status">
                {t.mine.onlyHere}{' '}
                <button className="text-button" onClick={() => toggleOwn(character)}>
                  {t.mine.save}
                </button>
              </p>
            )}
            <div hidden={tab !== 'character'}>
              <CharacterTab
                character={character}
                playstyle={playstyle}
                plan={plan}
                talents={upcomingTalents}
                changes={changes}
                collected={collected}
                goals={goals}
                onCollected={updateCollected}
                onGoals={updateGoals}
                onDismissChanges={() => {
                  dismissChanges(character);
                  setChanges(null);
                }}
              />
            </div>
            <div hidden={tab !== 'talents'}>
              <TalentsTab
                key={characterKey(character)}
                character={character}
                active={tab === 'talents'}
                talents={talents}
                plans={talentPlans}
                followedPlan={followedPlan}
                onPlan={updateTalentPlan}
                onFollow={followTalentPlan}
                sharedPlan={sharedPlan}
                onSharedPlanClosed={closeSharedPlan}
              />
            </div>
            <div hidden={tab !== 'guide'}>
              <GuideTab
                key={characterKey(character)}
                character={character}
                plan={plan}
                talents={upcomingTalents}
                playstyle={playstyle}
                onPlaystyle={updatePlaystyle}
                savedSpells={spells}
                onSpells={updateSpells}
                aiConfigured={status?.aiConfigured !== false}
                onPlan={updatePlan}
              />
            </div>
            <div hidden={tab !== 'dungeons'}>
              <DungeonsTab
                key={characterKey(character)}
                character={character}
                active={tab === 'dungeons'}
                collected={collected}
                goals={goals}
                onGoals={updateGoals}
                onCollected={updateCollected}
                playstyle={playstyle}
                onPlaystyle={updatePlaystyle}
              />
            </div>
            <div hidden={tab !== 'professions'}>
              <ProfessionsTab character={character} />
            </div>
            <div hidden={tab !== 'quests'}>
              <QuestsTab character={character} />
            </div>
            {tab !== 'guide' && (
              <div className="mobile-cta">
                <Link
                  className="button primary"
                  href={characterPath(character, 'guide')}
                >
                  <Compass size={18} />
                  {plan ? t.character.openPlan : t.character.buildPlan}
                </Link>
              </div>
            )}
          </>
        )}
        <footer>
          <p>{t.app.footer}</p>
          {character && (
            <button
              className="text-button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            >
              {t.app.backToTop} <ArrowUp size={15} />
            </button>
          )}
        </footer>
      </main>
      <Analytics beforeSend={(event) => ({ ...event, url: event.url.split(/[?#]/)[0] })} />
    </div>
  );
}
