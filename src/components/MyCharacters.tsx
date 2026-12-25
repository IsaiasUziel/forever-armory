import { ArrowRight, Shield, X } from 'lucide-react';
import { characterPath } from '../../shared/character-path';
import { gameText, useI18n } from '../i18n';
import { planProgress } from '../lib/plan-progress';
import { characterKey, readPlan, type OwnCharacter } from '../lib/storage';
import { Link } from './Link';

function NextStep({ character }: { character: OwnCharacter }) {
  const { t } = useI18n();
  const plan = readPlan(character);
  const progress = plan && planProgress(plan);
  const outdated = plan && character.level > plan.level;
  return (
    <Link className="own-step" href={characterPath(character, 'guide')}>
      <span>
        {progress && <small>{t.mine.progress(progress.done, progress.total)}</small>}
        <strong>
          {!progress ? t.character.buildPlan : (progress.next?.title ?? t.mine.finished)}
        </strong>
        {outdated && <small>{t.mine.planLevel(plan.level)}</small>}
      </span>
      <ArrowRight size={17} aria-hidden="true" />
    </Link>
  );
}

export function MyCharacters({
  characters,
  onRemove,
}: {
  characters: OwnCharacter[];
  onRemove: (character: OwnCharacter) => void;
}) {
  const { t } = useI18n();
  if (!characters.length) return null;
  return (
    <section className="own" aria-labelledby="own-title">
      <h2 id="own-title">{t.mine.title}</h2>
      <ul>
        {characters.map((character) => {
          const full = `${character.name} ${character.surname}`;
          return (
            <li key={characterKey(character)} className="panel">
              <Link className="own-open" href={characterPath(character)}>
                <span className="own-avatar" aria-hidden="true">
                  {character.avatar ? (
                    <img src={character.avatar} alt="" width={48} height={48} />
                  ) : (
                    <Shield size={22} />
                  )}
                </span>
                <span className="top-name">
                  <span
                    className="class-text"
                    data-class={character.characterClass.toLowerCase()}
                  >
                    {full}
                  </span>
                  <small>
                    {t.character.level(character.level)} ·{' '}
                    {gameText(t.game, character.characterClass)} ·{' '}
                    {t.lookup.regions[character.region]}
                  </small>
                </span>
              </Link>
              <button
                className="own-remove"
                onClick={() => onRemove(character)}
                aria-label={t.lookup.remove(full)}
              >
                <X size={16} />
              </button>
              <NextStep character={character} />
            </li>
          );
        })}
      </ul>
      <p className="hint">{t.mine.hint}</p>
    </section>
  );
}
