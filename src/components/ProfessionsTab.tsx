import { useId, useState } from 'react';
import { ChevronDown, Hammer, Search } from 'lucide-react';
import { lessonText, nextRankOf } from '../../shared/profession-ranks';
import { skillOf } from '../../shared/profession-skill';
import type { Character, Profession, Region } from '../../shared/types';
import { useI18n } from '../i18n';
import { useRecipeIcons } from '../lib/use-recipe-icons';
import { ProfessionPlanner } from './ProfessionPlanner';

const FILTER_FROM = 12;

function RecipeList({
  profession,
  region,
}: {
  profession: Profession;
  region: Region;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const listId = useId();
  const recipes = profession.tiers.flatMap((tier) => tier.recipes);
  const icons = useRecipeIcons(
    region,
    recipes.flatMap((recipe) => (recipe.id === null ? [] : [recipe.id])),
    open,
  );
  if (!recipes.length)
    return <p className="profession-empty">{t.professions.noRecipes}</p>;
  const needle = query.trim().toLowerCase();
  const shown = needle
    ? recipes.filter((recipe) => recipe.name.toLowerCase().includes(needle))
    : recipes;
  return (
    <div className="recipes">
      <button
        className="recipes-toggle"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen(!open)}
      >
        <span>{t.professions.recipes(recipes.length)}</span>
        <span className="recipes-action">
          {open ? t.professions.hide : t.professions.show}
          <ChevronDown size={16} aria-hidden="true" />
        </span>
      </button>
      <div id={listId} className="recipes-body" hidden={!open}>
        {open && (
          <>
            {recipes.length > FILTER_FROM && (
              <label className="recipe-filter">
                <Search size={16} aria-hidden="true" />
                <span className="visually-hidden">
                  {t.professions.filter(profession.name)}
                </span>
                <input
                  type="search"
                  value={query}
                  placeholder={t.professions.filterPlaceholder}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
            )}
            {shown.length ? (
              <ul className="recipe-list">
                {shown.map((recipe) => {
                  const icon = recipe.id === null ? undefined : icons[recipe.id];
                  return (
                    <li key={`${recipe.id}-${recipe.name}`}>
                      <span className="recipe-icon" aria-hidden="true">
                        {icon && <img src={icon} alt="" loading="lazy" />}
                      </span>
                      <span>{recipe.name}</span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="profession-empty" role="status">
                {t.professions.noMatch}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function ProfessionCard({
  profession,
  character,
}: {
  profession: Profession;
  character: Character;
}) {
  const { t, lang } = useI18n();
  const { level, max } = skillOf(profession);
  const percent = max ? Math.min(100, (level / max) * 100) : 0;
  const rank = t.professions.rank(max);
  const next = nextRankOf(profession, character);
  return (
    <article className={`profession-card is-${profession.kind}`}>
      <header className="profession-head">
        <span className="profession-icon" aria-hidden="true">
          {profession.icon ? (
            <img src={profession.icon} alt="" />
          ) : (
            <Hammer size={20} />
          )}
        </span>
        <div className="profession-title">
          <h4>{profession.name}</h4>
          {rank && <small>{rank}</small>}
        </div>
        <strong className="profession-skill">
          {level}
          <span>/{max || '—'}</span>
        </strong>
      </header>
      <div
        className="skill-bar"
        role="progressbar"
        aria-label={t.professions.skill(profession.name)}
        aria-valuemin={0}
        aria-valuemax={max || 1}
        aria-valuenow={level}
      >
        <span style={{ width: `${percent}%` }} />
      </div>
      {next && (
        <p className={`profession-next ${next.capped ? 'is-capped' : ''}`}>
          {next.capped ? t.professions.capped(next.cap) : t.professions.canLearn(next.cap)}{' '}
          {next.unlocksAtLevel
            ? t.professions.learnAtLevel(next.unlocksAtLevel)
            : lessonText(next, lang)}
        </p>
      )}
      <RecipeList profession={profession} region={character.region} />
    </article>
  );
}

export function ProfessionsTab({ character }: { character: Character }) {
  const { t } = useI18n();
  const leatherworking = character.professions.find(
    (profession) =>
      profession.id === 165 || profession.name === 'Leatherworking',
  );
  const tiers = leatherworking?.tiers ?? [];
  const leatherworkingSkill = Math.max(0, ...tiers.map((tier) => tier.level));
  const groups = [
    {
      kind: 'primary' as const,
      title: t.professions.primary,
      list: character.professions.filter((entry) => entry.kind !== 'secondary'),
    },
    {
      kind: 'secondary' as const,
      title: t.professions.secondary,
      list: character.professions.filter((entry) => entry.kind === 'secondary'),
    },
  ].filter((group) => group.list.length);
  return (
    <div className="stack">
      <section className="panel padded" aria-labelledby="professions-title">
        <header className="section-head">
          <h2 id="professions-title">{t.professions.title}</h2>
        </header>
        {groups.length ? (
          groups.map((group) => (
            <section className={`profession-group is-${group.kind}`} key={group.kind}>
              <h3 className="group-title">{group.title}</h3>
              <div className="profession-grid">
                {group.list.map((profession) => (
                  <ProfessionCard
                    key={`${profession.name}-${profession.id}`}
                    profession={profession}
                    character={character}
                  />
                ))}
              </div>
            </section>
          ))
        ) : (
          <p className="muted">{t.professions.none}</p>
        )}
        {t.professions.english && <p className="hint">{t.professions.english}</p>}
      </section>
      {tiers.length > 0 && (
        <ProfessionPlanner
          key={`${character.region}-${character.slug}-${leatherworkingSkill}`}
          leatherworkingSkill={leatherworkingSkill}
          leatherworkingCap={Math.max(...tiers.map((tier) => tier.max))}
          characterLevel={character.level}
          faction={character.faction}
          hasSkinning={character.professions.some(
            (profession) =>
              profession.id === 393 || profession.name === 'Skinning',
          )}
        />
      )}
    </div>
  );
}
