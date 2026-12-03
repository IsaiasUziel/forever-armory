import { Hammer } from 'lucide-react';
import type { Character } from '../../shared/types';
import { useI18n } from '../i18n';
import { ProfessionPlanner } from './ProfessionPlanner';

export function ProfessionsTab({ character }: { character: Character }) {
  const { t } = useI18n();
  const leatherworking = character.professions.find(
    (profession) =>
      profession.id === 165 || profession.name === 'Leatherworking',
  );
  const tiers = leatherworking?.tiers ?? [];
  return (
    <div className="stack">
      <section className="panel padded">
        <header className="section-head">
          <h2>{t.professions.title}</h2>
        </header>
        {character.professions.length ? (
          <div className="profession-grid">
            {character.professions.map((profession) => {
              const recipes = profession.tiers.flatMap((tier) => tier.recipes);
              return (
                <article
                  className="profession"
                  key={`${profession.name}-${profession.id}`}
                >
                  <h3>
                    <Hammer size={16} aria-hidden="true" /> {profession.name}
                    <strong>
                      {profession.tiers
                        .map((tier) => `${tier.level}/${tier.max}`)
                        .join(' · ') || '—'}
                    </strong>
                  </h3>
                  {profession.tiers.map((tier) => (
                    <div className="skill-bar" key={tier.name} aria-hidden="true">
                      <span
                        style={{
                          width: `${tier.max ? Math.min(100, (tier.level / tier.max) * 100) : 0}%`,
                        }}
                      />
                    </div>
                  ))}
                  {recipes.length > 0 && (
                    <>
                      <p className="muted">
                        {t.professions.recipes(recipes.length)}
                      </p>
                      <ul className="chip-list">
                        {recipes.map((recipe) => (
                          <li key={`${recipe.id}-${recipe.name}`}>
                            {recipe.name}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <p className="muted">{t.professions.none}</p>
        )}
        <p className="hint">{t.professions.secondary}</p>
      </section>
      {tiers.length > 0 && (
        <ProfessionPlanner
          key={`${character.region}-${character.slug}`}
          leatherworkingSkill={Math.max(...tiers.map((tier) => tier.level))}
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
