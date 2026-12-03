import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  CircleHelp,
  Compass,
  ExternalLink,
  Flame,
  Gem,
  Hammer,
  Heart,
  Info,
  LoaderCircle,
  MapPin,
  ScrollText,
  Search,
  Shield,
  Sparkles,
  Swords,
  X,
} from 'lucide-react';
import type {
  AppStatus,
  Character,
  EquipmentItem,
  Goal,
  Guide,
  Region,
  SelectedSpell,
} from '../shared/types';
import { CharacterViewer } from './components/CharacterViewer';
import { ProfessionPlanner } from './components/ProfessionPlanner';
import { SpellPicker } from './components/SpellPicker';
import './styles.css';

async function request<T>(
  path: string,
  options?: RequestInit,
  timeoutMs = 25000,
): Promise<T> {
  // A dropped connection (for example a dev server restarting mid-request)
  // otherwise leaves the UI waiting forever: fetch has no default timeout.
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = options?.signal
    ? AbortSignal.any([options.signal, timeout])
    : timeout;
  try {
    const response = await fetch(path, { ...options, signal });
    // The edge firewall and platform errors answer with plain text, not JSON.
    const data = await response.json().catch(() => null);
    if (!response.ok || data === null)
      throw new Error(
        (typeof data?.error === 'string' && data.error) ||
          (response.status === 429
            ? 'Too many requests. Wait a minute and try again.'
            : 'The request could not be completed. Please try again.'),
      );
    return data as T;
  } catch (error) {
    if (timeout.aborted && !options?.signal?.aborted)
      throw new Error('The server took too long to respond. Try again.');
    throw error;
  }
}

type RecentEntry = {
  region: Region;
  name: string;
  surname: string;
  level: number;
  characterClass: string;
  lastUsed: number;
};

const RECENT_KEY = 'forever-armory.recent.v1';
const RECENT_LIMIT = 8;
const recentKey = (entry: RecentEntry) =>
  `${entry.region}|${entry.name.toLowerCase()}|${entry.surname.toLowerCase()}`;

function readRecent(): RecentEntry[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry): entry is RecentEntry =>
          !!entry &&
          typeof entry === 'object' &&
          typeof entry.name === 'string' &&
          typeof entry.surname === 'string' &&
          ['us', 'eu', 'kr', 'tw'].includes(entry.region),
      )
      .slice(0, RECENT_LIMIT);
  } catch {
    return [];
  }
}

function writeRecent(entries: RecentEntry[]) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(entries));
  } catch {
    /* Storage can be unavailable in private windows. */
  }
}

const leftSlots = [
  'HEAD',
  'NECK',
  'SHOULDER',
  'BACK',
  'CHEST',
  'SHIRT',
  'TABARD',
  'WRIST',
];
const rightSlots = [
  'HANDS',
  'WAIST',
  'LEGS',
  'FEET',
  'FINGER_1',
  'FINGER_2',
  'TRINKET_1',
  'TRINKET_2',
];
const slotLabels: Record<string, string> = {
  HEAD: 'Head',
  NECK: 'Neck',
  SHOULDER: 'Shoulders',
  BACK: 'Back',
  CHEST: 'Chest',
  SHIRT: 'Shirt',
  TABARD: 'Tabard',
  WRIST: 'Wrists',
  HANDS: 'Hands',
  WAIST: 'Waist',
  LEGS: 'Legs',
  FEET: 'Feet',
  FINGER_1: 'Ring 1',
  FINGER_2: 'Ring 2',
  TRINKET_1: 'Trinket 1',
  TRINKET_2: 'Trinket 2',
  MAIN_HAND: 'Main hand',
  OFF_HAND: 'Off hand',
};
// Ranged weapons, wands, and relics only exist for some classes.
function weaponSlots(character: Character): string[] {
  const known = new Set([...leftSlots, ...rightSlots, 'MAIN_HAND', 'OFF_HAND']);
  return [
    'MAIN_HAND',
    'OFF_HAND',
    ...character.equipment
      .map((item) => item.slot)
      .filter((slot) => !known.has(slot)),
  ];
}

function GearSlot({
  slot,
  character,
  select,
}: {
  slot: string;
  character: Character;
  select: (item: EquipmentItem) => void;
}) {
  const item = character.equipment.find((i) => i.slot === slot);
  const equipped = !!item?.id;
  return (
    <button
      className={`gear-slot ${equipped ? `quality-${item.quality.toLowerCase()}` : 'empty-slot'}`}
      onClick={() => item && select(item)}
      disabled={!item}
      aria-label={`${slotLabels[slot] ?? item?.slotName ?? slot}: ${item?.name || 'No equipment data'}`}
    >
      <span className="item-icon">
        {item?.icon ? (
          <img
            src={item.icon}
            alt=""
            loading="lazy"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
        ) : slot.includes('HAND') ? (
          <Swords size={19} />
        ) : slot.includes('FINGER') || slot.includes('NECK') ? (
          <Gem size={18} />
        ) : (
          <Shield size={18} />
        )}
      </span>
      <span className="item-copy">
        <small>{slotLabels[slot] ?? item?.slotName ?? slot}</small>
        <span className="item-name">
          {equipped
            ? item.name
            : item?.name === 'Two-handed weapon'
              ? 'Two-handed weapon'
              : 'Empty slot'}
        </span>
        {equipped && item.itemLevel !== null && (
          <span className="item-level">Item level {item.itemLevel}</span>
        )}
      </span>
    </button>
  );
}

function Panorama({ character }: { character: Character }) {
  const specialization = character.specialization;
  const leatherworking = character.professions.find(
    (profession) =>
      profession.id === 165 || profession.name === 'Leatherworking',
  );
  const leatherworkingSkill = leatherworking?.tiers.length
    ? Math.max(...leatherworking.tiers.map((tier) => tier.level))
    : null;
  const leatherworkingCap = leatherworking?.tiers.length
    ? Math.max(...leatherworking.tiers.map((tier) => tier.max))
    : null;
  return (
    <section className="panorama" aria-label="Professions, talents and quests">
      <div className="section-label">
        <h3>Professions &amp; talents</h3>
        <span>FROM PROFILE</span>
      </div>
      <div className="panorama-grid">
        <div className="panorama-block">
          <h4>
            <Hammer size={13} /> Professions
          </h4>
          {character.professions.length ? (
            character.professions.map((profession) => (
              <div className="profession" key={`${profession.name}-${profession.id}`}>
                <div className="profession-row">
                  <span>{profession.name}</span>
                  <strong>
                    {profession.tiers
                      .map((tier) => `${tier.level}/${tier.max}`)
                      .join(' · ') || '—'}
                  </strong>
                </div>
                {profession.tiers.map((tier) => (
                  <div
                    className="skill-bar"
                    key={`${profession.name}-${tier.name}`}
                    aria-hidden="true"
                  >
                    <span
                      style={{
                        width: `${tier.max ? Math.min(100, (tier.level / tier.max) * 100) : 0}%`,
                      }}
                    />
                  </div>
                ))}
                {profession.tiers.flatMap((tier) => tier.recipes).length > 0 && (
                  <div className="recipe-list">
                    {profession.tiers
                      .flatMap((tier) => tier.recipes)
                      .map((recipe) => (
                        <span className="recipe-chip" key={`${recipe.id}-${recipe.name}`}>
                          {recipe.name}
                        </span>
                      ))}
                  </div>
                )}
              </div>
            ))
          ) : (
            <p className="muted">No professions were returned.</p>
          )}
        </div>
        <div className="panorama-block">
          <h4>
            <Sparkles size={13} /> Talents
          </h4>
          {specialization ? (
            <>
              <div className="profession-row talent-summary">
                <span>{specialization.name}</span>
                <strong>{specialization.spentPoints} spent</strong>
              </div>
              <p className="talent-desc" role="status">
                {specialization.unspentPoints === null
                  ? 'Unspent points unknown: check your in-game talents.'
                  : `${specialization.unspentPoints} unspent · ${specialization.totalPoints} expected from level ${character.level}`}
              </p>
              {specialization.branches.map((branch, index) => (
                <div key={`${branch.name}-${index}`}>
                  <div className="profession-row talent-summary">
                    <span>{branch.name}</span>
                    <strong>{branch.spentPoints} points</strong>
                  </div>
                  {branch.talents.map((talent) => (
                    <div className="talent" key={`${talent.name}-${talent.id}`}>
                      <div className="talent-row">
                        <span>{talent.name}</span>
                        <strong>
                          {talent.rank}/{talent.maxRank}
                        </strong>
                      </div>
                      {talent.description && (
                        <p className="talent-desc">{talent.description}</p>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </>
          ) : (
            <p className="muted">No talents were returned.</p>
          )}
        </div>
      </div>
      {leatherworkingSkill !== null && (
        <ProfessionPlanner
          key={`${character.region}-${character.slug}`}
          leatherworkingSkill={leatherworkingSkill}
          leatherworkingCap={leatherworkingCap}
          characterLevel={character.level}
          faction={character.faction}
          hasSkinning={character.professions.some(
            (profession) =>
              profession.id === 393 || profession.name === 'Skinning',
          )}
        />
      )}
      <div className="panorama-block quest-block">
        <h4>
          <ScrollText size={13} /> Quest log
          <span className="muted">
            {character.questsInProgress.length
              ? ` · ${character.questsInProgress.length} active`
              : ''}
          </span>
        </h4>
        {character.questsInProgress.length ? (
          <div className="quest-list">
            {character.questsInProgress.map((quest) => (
              <span className="quest-chip" key={quest.id}>
                {quest.name}
              </span>
            ))}
          </div>
        ) : (
          <p className="muted">No quests in progress were returned.</p>
        )}
      </div>
    </section>
  );
}

export default function App() {
  const [character, setCharacter] = useState<Character | null>(null);
  const [status, setStatus] = useState<AppStatus | null>(null);
  const [region, setRegion] = useState<Region>('us');
  const [name, setName] = useState('');
  const [surname, setSurname] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [recent, setRecent] = useState<RecentEntry[]>(() => readRecent());
  const [selectedItem, setSelectedItem] = useState<EquipmentItem | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [goal, setGoal] = useState<Goal>('leveling');
  const [spellRanks, setSpellRanks] = useState<SelectedSpell[]>([]);
  const [location, setLocation] = useState('');
  const [budget, setBudget] = useState('');
  const [question, setQuestion] = useState('');
  const [guide, setGuide] = useState<Guide | null>(null);
  const [planning, setPlanning] = useState(false);
  const [guideError, setGuideError] = useState('');
  const searchAbort = useRef<AbortController | null>(null);
  const guideAbort = useRef<AbortController | null>(null);
  const restored = useRef(false);

  useEffect(() => {
    request<AppStatus>('/api/status')
      .then(setStatus)
      .catch(() => setStatus(null));
    return () => {
      // Do not abort a search here: React StrictMode runs this cleanup right
      // after mount in development, which would kill the restored lookup that
      // the effect below starts on the same pass.
      guideAbort.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (selectedItem) dialogRef.current?.showModal();
  }, [selectedItem]);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const [last] = readRecent();
    if (!last) return;
    setRegion(last.region);
    setName(last.name);
    setSurname(last.surname);
    void runLookup(last.region, last.name, last.surname);
  }, []);

  async function runLookup(
    regionValue: Region,
    nameValue: string,
    surnameValue: string,
  ) {
    searchAbort.current?.abort();
    const controller = new AbortController();
    searchAbort.current = controller;
    setSearching(true);
    setSearchError('');
    try {
      const next = await request<Character>(
        `/api/character?${new URLSearchParams({
          region: regionValue,
          name: nameValue.trim(),
          surname: surnameValue.trim(),
        })}`,
        { signal: controller.signal },
      );
      guideAbort.current?.abort();
      setPlanning(false);
      setSpellRanks([]);
      setCharacter(next);
      setGuide(null);
      setGuideError('');
      const entry: RecentEntry = {
        region: regionValue,
        name: next.name,
        surname: next.surname,
        level: next.level,
        characterClass: next.class,
        lastUsed: Date.now(),
      };
      setRecent((previous) => {
        const nextRecent = [
          entry,
          ...previous.filter((item) => recentKey(item) !== recentKey(entry)),
        ].slice(0, RECENT_LIMIT);
        writeRecent(nextRecent);
        return nextRecent;
      });
    } catch (error) {
      // A request replaced by a newer lookup must not surface its abort as an
      // error, and it must not clear the newer lookup's loading state.
      if (searchAbort.current === controller)
        setSearchError(
          error instanceof Error ? error.message : 'Lookup failed. Try again.',
        );
    } finally {
      if (searchAbort.current === controller) setSearching(false);
    }
  }

  function lookup(event: FormEvent) {
    event.preventDefault();
    void runLookup(region, name, surname);
  }

  function openRecent(entry: RecentEntry) {
    setRegion(entry.region);
    setName(entry.name);
    setSurname(entry.surname);
    void runLookup(entry.region, entry.name, entry.surname);
  }

  function removeRecent(entry: RecentEntry) {
    setRecent((previous) => {
      const nextRecent = previous.filter(
        (item) => recentKey(item) !== recentKey(entry),
      );
      writeRecent(nextRecent);
      return nextRecent;
    });
  }

  function clearRecent() {
    setRecent([]);
    writeRecent([]);
  }

  async function plan(event: FormEvent) {
    event.preventDefault();
    if (!character) return;
    guideAbort.current?.abort();
    const controller = new AbortController();
    guideAbort.current = controller;
    setPlanning(true);
    setGuideError('');
    try {
      setGuide(
        await request<Guide>(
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
            }),
          },
          60000,
        ),
      );
    } catch (error) {
      if (!controller.signal.aborted)
        setGuideError(
          error instanceof Error
            ? error.message
            : 'Could not create a guide. Try again.',
        );
    } finally {
      if (!controller.signal.aborted) setPlanning(false);
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#armory" aria-label="Forever Armory home">
          <span className="brand-mark">
            <Shield size={21} />
            <Flame size={12} />
          </span>
          <span>
            FOREVER<span className="brand-sub">ARMORY &amp; FIELD GUIDE</span>
          </span>
        </a>
        <nav aria-label="Main navigation">
          <a className="nav-active" href="#armory">
            <Shield size={15} />
            Armory
          </a>
          <a href="#field-guide">
            <Compass size={15} />
            Field guide
          </a>
        </nav>
        <span className="build-badge">
          {import.meta.env.DEV ? 'LOCAL PREVIEW' : 'BETA'} <span />
        </span>
      </header>
      <main id="armory">
        <section className="page-heading">
          <div>
            <p className="eyebrow">YOUR NEXT CHAPTER</p>
            <h1>
              Know your character.
              <br className="mobile-break" /> Find your path.
            </h1>
            <p className="page-description">
              Your equipment, your next upgrade, your way through Azeroth.
            </p>
          </div>
          <div className="edition">
            <span className="edition-symbol">✦</span>
            <span>
              WORLD OF WARCRAFT<small>Forever companion</small>
            </span>
          </div>
        </section>
        <section className="lookup-panel" aria-label="Character lookup">
          <form className="lookup-form" onSubmit={lookup}>
            <label>
              Region
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value as Region)}
              >
                <option value="us">Americas</option>
                <option value="eu">Europe</option>
                <option value="kr">Korea</option>
                <option value="tw">Taiwan</option>
              </select>
            </label>
            <label>
              Character name
              <input
                required
                maxLength={40}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="First name"
                autoComplete="off"
              />
            </label>
            <label>
              Surname
              <input
                required
                maxLength={40}
                value={surname}
                onChange={(e) => setSurname(e.target.value)}
                placeholder="Surname"
                autoComplete="off"
              />
            </label>
            <button className="button primary" disabled={searching}>
              {searching ? (
                <LoaderCircle className="spin" size={16} />
              ) : (
                <Search size={16} />
              )}
              {searching ? 'Searching…' : 'Look up character'}
            </button>
          </form>
          {recent.length > 0 && (
            <div className="recent-searches">
              <span className="recent-label">Recent</span>
              <div className="recent-list">
                {recent.map((entry) => {
                  const key = recentKey(entry);
                  return (
                    <span className="recent-chip" key={key}>
                      <button
                        className="recent-open"
                        onClick={() => openRecent(entry)}
                        disabled={searching}
                        aria-label={`Load ${entry.name} ${entry.surname}`}
                      >
                        <span>
                          {entry.name} {entry.surname}
                        </span>
                        <small>
                          {entry.region.toUpperCase()} · {entry.level}{' '}
                          {entry.characterClass}
                        </small>
                      </button>
                      <button
                        className="recent-remove"
                        onClick={() => removeRecent(entry)}
                        aria-label={`Remove ${entry.name} ${entry.surname}`}
                      >
                        <X size={11} />
                      </button>
                    </span>
                  );
                })}
              </div>
              <button className="text-button recent-clear" onClick={clearRecent}>
                Clear
              </button>
            </div>
          )}
          {status && !status.blizzardConfigured && (
            <p className="configuration-note">
              <Info size={14} /> Lookup needs Blizzard credentials on the
              server.
            </p>
          )}
          {searchError && (
            <p className="error-message" role="alert">
              {searchError}
              {character ? ' Your displayed character has not changed.' : ''}
            </p>
          )}
        </section>
        {character ? (
          <>
            <div className="workspace">
              <section className="armory-panel" aria-label="Character armory">
                <header className="character-header">
                  <div className="character-avatar">
                    <Shield size={25} />
                  </div>
                  <div className="character-identity">
                    <div className="character-title">
                      <h2>
                        {character.name} <span>{character.surname}</span>
                      </h2>
                      <span className="source-tag live-tag">LIVE PROFILE</span>
                    </div>
                    <p>
                      <span
                        className="class-text"
                        data-class={character.class.toLowerCase()}
                      >
                        Level {character.level} {character.race}{' '}
                        {character.class}
                      </span>
                      <span className="separator">·</span>
                      {character.faction}
                      {character.guild ? ` · <${character.guild}>` : ''}
                    </p>
                  </div>
                  <div className="item-average">
                    <strong>{character.averageItemLevel ?? '—'}</strong>
                    <small>AVG. ITEM LEVEL</small>
                  </div>
                </header>
                <div className="armory-subhead">
                  <span>
                    <span className="status-dot" />
                    {character.region.toUpperCase()}{' '}
                    <span className="separator">/</span> {character.ruleset}
                  </span>
                  <span>
                    Fetched{' '}
                    {new Date(character.fetchedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <div className="equipment-stage">
                  <div className="gear-column gear-left">
                    {leftSlots.map((slot) => (
                      <GearSlot
                        key={slot}
                        slot={slot}
                        character={character}
                        select={setSelectedItem}
                      />
                    ))}
                  </div>
                  <CharacterViewer
                    key={`${character.slug}-${character.fetchedAt}`}
                    character={character}
                  />
                  <div className="gear-column gear-right">
                    {rightSlots.map((slot) => (
                      <GearSlot
                        key={slot}
                        slot={slot}
                        character={character}
                        select={setSelectedItem}
                      />
                    ))}
                  </div>
                </div>
                <div className="weapon-row">
                  {weaponSlots(character).map((slot) => (
                    <GearSlot
                      key={slot}
                      slot={slot}
                      character={character}
                      select={setSelectedItem}
                    />
                  ))}
                  <span className="gear-hint">
                    <CircleHelp size={13} /> Select gear to inspect
                  </span>
                </div>
                <section className="stats-section">
                  <div className="section-label">
                    <h3>Character attributes</h3>
                    <span>FROM PROFILE</span>
                  </div>
                  <div className="stats-grid">
                    {character.stats.map((stat) => (
                      <div
                        className={`stat stat-${stat.label.toLowerCase()}`}
                        key={stat.label}
                      >
                        <span>
                          {stat.label === 'Health' ? (
                            <Heart size={13} />
                          ) : stat.label === 'Mana' ? (
                            <Gem size={13} />
                          ) : null}
                          {stat.label}
                        </span>
                        <strong>
                          {stat.value.toLocaleString()}
                          {stat.unit || ''}
                        </strong>
                      </div>
                    ))}
                  </div>
                  {!character.stats.length && (
                    <p className="muted">
                      No attributes were returned for this character.
                    </p>
                  )}
                </section>
                <Panorama character={character} />
                <details className="profile-notes">
                  <summary>
                    <Info size={14} /> Profile limitations{' '}
                    <ChevronDown size={13} />
                  </summary>
                  <ul>
                    {character.warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                    <li>
                      Items without model display IDs may be missing in the
                      experimental 3D view.
                    </li>
                  </ul>
                </details>
              </section>
              <aside className="guide-sidebar" id="field-guide">
                <div className="guide-heading">
                  <span className="guide-icon">
                    <Compass size={22} />
                  </span>
                  <div>
                    <p className="eyebrow">A LITTLE DIRECTION</p>
                    <h2>Your field guide</h2>
                  </div>
                  <Sparkles size={18} className="gold-icon" />
                </div>
                <p className="guide-intro">
                  Make the next level count. Turn your character into a
                  practical plan.
                </p>
                <div className="guide-character">
                  <span className="guide-character-mark">
                    <Shield size={15} />
                  </span>
                  <div>
                    <strong>
                      {character.name} {character.surname}
                    </strong>
                    <small>
                      Level {character.level} {character.race}{' '}
                      {character.class}
                    </small>
                  </div>
                  <span className="source-tag">FROM PROFILE</span>
                </div>
                <form onSubmit={plan}>
                  <fieldset className="goal-field">
                    <legend>What are you working toward?</legend>
                    <div className="goal-options">
                      {(
                        [
                          ['leveling', 'Leveling', Flame],
                          ['dungeons', 'Dungeons', Shield],
                          ['pvp', 'PvP', Swords],
                        ] as const
                      ).map(([value, label, Icon]) => (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={goal === value}
                          className={goal === value ? 'selected' : ''}
                          onClick={() => setGoal(value)}
                        >
                          <Icon size={15} />
                          {label}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  <SpellPicker
                    key={`${character.region}-${character.slug}`}
                    character={character}
                    goal={goal}
                    onChange={setSpellRanks}
                  />
                  <details className="context-details" open>
                    <summary>
                      Give your guide some context <ChevronDown size={14} />
                    </summary>
                    <div className="context-row">
                      <label>
                        Current location
                        <input
                          value={location}
                          onChange={(e) => setLocation(e.target.value)}
                          placeholder="e.g. Loch Modan"
                          maxLength={200}
                        />
                      </label>
                      <label>
                        Gold budget
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={budget}
                          onChange={(e) => setBudget(e.target.value)}
                          placeholder="0.00"
                        />
                      </label>
                    </div>
                    <label>
                      Anything on your mind?
                      <textarea
                        value={question}
                        onChange={(e) => setQuestion(e.target.value)}
                        rows={2}
                        placeholder="What should I train before my next dungeon?"
                        maxLength={2000}
                      />
                    </label>
                  </details>
                  <button
                    className="button primary plan-button"
                    disabled={planning}
                  >
                    <Sparkles size={16} />
                    {planning ? 'Preparing your guide…' : 'Build my plan'}
                    {planning ? (
                      <LoaderCircle className="spin" size={16} />
                    ) : (
                      <ArrowRight size={16} />
                    )}
                  </button>
                  <p className="plan-footnote">
                    {status?.aiConfigured
                      ? 'OpenRouter + TanStack AI · based on your profile'
                      : 'Guidance needs an OpenRouter key on the server'}
                  </p>
                  {guideError && (
                    <p className="error-message" role="alert">
                      {guideError} Submit again to retry.
                    </p>
                  )}
                </form>
                <div className="guide-trust">
                  <BookOpen size={17} />
                  <p>
                    <strong>A guide, not a guess.</strong>Classic references are
                    labeled. Forever-specific training must be verified in game.
                  </p>
                </div>
              </aside>
            </div>
            <section
              className="plan-section"
              aria-live="polite"
              aria-busy={planning}
            >
              <header className="plan-header">
                <div>
                  <p className="eyebrow">FROM HERE, FORWARD</p>
                  <h2>
                    Your next steps{' '}
                    <span>
                      {guide ? String(guide.actions.length).padStart(2, '0') : '—'}
                    </span>
                  </h2>
                </div>
                {guide && (
                  <span className="source-tag">AI-GENERATED PLAN</span>
                )}
              </header>
              {guide ? (
                <>
                  <p className="plan-summary">{guide.summary}</p>
                  <div className="action-list">
                    {guide.actions.map((action, index) => (
                      <article
                        className="action"
                        key={`${index}-${action.title}`}
                      >
                        <div className="action-number">
                          {String(index + 1).padStart(2, '0')}
                        </div>
                        <div className="action-main">
                          <div className="action-title">
                            <h3>{action.title}</h3>
                            <span
                              className={`priority priority-${action.priority}`}
                            >
                              {action.priority === 'high'
                                ? 'Start here'
                                : action.priority === 'medium'
                                  ? 'Up next'
                                  : 'When ready'}
                            </span>
                          </div>
                          <p>{action.reason}</p>
                          <div className="next-step">
                            <ArrowRight size={15} />
                            <p>{action.nextStep}</p>
                          </div>
                          {(action.trainer || action.location) && (
                            <div className="trainer">
                              <MapPin size={14} />
                              <span>
                                {action.trainer && (
                                  <strong>
                                    {action.trainer} <span>· </span>
                                  </strong>
                                )}
                                {action.location}
                              </span>
                            </div>
                          )}
                        </div>
                        <div className="action-evidence">
                          <span>
                            {action.evidence === 'classic-reference'
                              ? 'Classic reference'
                              : action.evidence === 'character-data'
                                ? 'Profile data'
                                : 'Needs verification'}
                          </span>
                          {action.sourceIds.map((id) => {
                            const source = guide.sources.find(
                              (s) => s.id === id,
                            );
                            return source ? (
                              <a
                                href={source.url}
                                target="_blank"
                                rel="noreferrer"
                                key={id}
                              >
                                {source.title}
                                <ExternalLink size={11} />
                              </a>
                            ) : null;
                          })}
                        </div>
                      </article>
                    ))}
                  </div>
                  <details className="missing-info">
                    <summary>
                      <CircleHelp size={15} /> What would make this plan more
                      precise? <ChevronDown size={14} />
                    </summary>
                    <ul>
                      {guide.missingInformation.map((info) => (
                        <li key={info}>{info}</li>
                      ))}
                    </ul>
                  </details>
                  <details className="sources">
                    <summary>
                      <BookOpen size={15} /> Sources &amp; reference notes{' '}
                      <ChevronDown size={14} />
                    </summary>
                    {guide.sources.map((source) => (
                      <p key={source.id}>
                        <a
                          href={source.url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {source.title} <ExternalLink size={11} />
                        </a>
                        <span>{source.note}</span>
                      </p>
                    ))}
                  </details>
                </>
              ) : (
                <div className="plan-empty">
                  <Compass size={30} />
                  <h3>A new character. A new path.</h3>
                  <p>
                    Choose your goal and build a guide for {character.name}.
                  </p>
                  <a className="text-button" href="#field-guide">
                    Set up your field guide <ArrowRight size={14} />
                  </a>
                </div>
              )}
            </section>
          </>
        ) : (
          <section className="empty-state">
            {searching ? (
              <LoaderCircle className="spin" size={30} />
            ) : (
              <Shield size={30} />
            )}
            <h2>
              {searching ? 'Loading your character' : 'No character loaded'}
            </h2>
            <p>
              {searching
                ? 'Requesting the profile from Blizzard.'
                : 'Look up a Forever character to see equipment, professions, talents and the quest log.'}
            </p>
          </section>
        )}
        <footer>
          <span>
            <Shield size={13} /> FOREVER ARMORY
          </span>
          <p>
            Independent companion. Not affiliated with Blizzard Entertainment.
          </p>
          <a href="#armory">
            Back to character <ArrowDown size={13} className="arrow-up" />
          </a>
        </footer>
      </main>
      <dialog
        ref={dialogRef}
        className="item-dialog"
        onClose={() => setSelectedItem(null)}
        onClick={(event) => {
          if (event.target === event.currentTarget) dialogRef.current?.close();
        }}
      >
        {selectedItem && (
          <>
            <button
              className="dialog-close"
              aria-label="Close item details"
              onClick={() => dialogRef.current?.close()}
            >
              <X size={18} />
            </button>
            <div className="dialog-item-head">
              {selectedItem.icon ? (
                <img
                  className="dialog-icon"
                  src={selectedItem.icon}
                  alt=""
                  loading="lazy"
                  onError={(event) => {
                    event.currentTarget.style.display = 'none';
                  }}
                />
              ) : (
                <span className="dialog-icon dialog-icon-fallback">
                  <Shield size={22} />
                </span>
              )}
              <div>
                <span className="eyebrow">{selectedItem.slotName}</span>
                <h2
                  className={`quality-text-${selectedItem.quality.toLowerCase()}`}
                >
                  {selectedItem.name}
                </h2>
              </div>
            </div>
            {selectedItem.itemLevel !== null && (
              <p>Item level {selectedItem.itemLevel}</p>
            )}
            {selectedItem.modelMissing && (
              <p className="muted">
                This item&apos;s model is not available in the 3D viewer.
              </p>
            )}
            {selectedItem.stats.length ? (
              <ul>
                {selectedItem.stats.map((stat) => (
                  <li key={stat}>
                    <Check size={13} />
                    {stat}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">
                {selectedItem.id
                  ? 'No additional item stats were returned.'
                  : 'This slot has no equipped item.'}
              </p>
            )}
            {!!selectedItem.id && (
              <p className="muted">
                Item ID {selectedItem.id} · {selectedItem.quality.toLowerCase()}
              </p>
            )}
          </>
        )}
      </dialog>
    </div>
  );
}
