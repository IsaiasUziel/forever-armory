import { Sparkles } from 'lucide-react';
import type { Character, Talent } from '../../shared/types';
import { gameText, useI18n } from '../i18n';
import { HoverCard } from './HoverCard';

function TalentButton({ talent }: { talent: Talent }) {
  const { t } = useI18n();
  return (
    <HoverCard
      className={`talent ${talent.rank >= talent.maxRank ? 'is-maxed' : ''}`}
      label={`${talent.name}, ${t.talents.rank(talent.rank, talent.maxRank)}`}
      card={
        <>
          <strong>{talent.name}</strong>
          <span className="card-meta">
            {t.talents.rank(talent.rank, talent.maxRank)}
          </span>
          <p>{talent.description || t.talents.noDescription}</p>
        </>
      }
    >
      <span className="talent-icon">
        {talent.icon ? (
          <img src={talent.icon} alt="" loading="lazy" />
        ) : (
          <Sparkles size={18} />
        )}
      </span>
      <span className="talent-name">{talent.name}</span>
      <span className="talent-rank">
        {talent.rank}/{talent.maxRank}
      </span>
    </HoverCard>
  );
}

export function Talents({ character }: { character: Character }) {
  const { t } = useI18n();
  const build = character.specialization;
  const branches =
    build?.branches.filter((branch) => branch.talents.length > 0) ?? [];
  return (
    <section className="side-section">
      <header className="section-head">
        <h3>{t.talents.title}</h3>
        {build && (
          <span
            className={`talent-balance ${build.unspentPoints ? 'has-points' : ''}`}
          >
            {build.unspentPoints === null
              ? t.talents.unknown
              : build.unspentPoints > 0
                ? t.talents.unspent(build.unspentPoints)
                : t.talents.allSpent}
          </span>
        )}
      </header>
      {!build ? (
        <p className="muted">{t.talents.none}</p>
      ) : branches.length === 0 ? (
        <p className="muted">{gameText(t.game, build.name)}</p>
      ) : (
        <>
          {branches.map((branch) => (
            <div className="talent-branch" key={branch.name}>
              <h4>
                {branch.name} <span>{t.talents.points(branch.spentPoints)}</span>
              </h4>
              <div className="talent-grid">
                {branch.talents.map((talent) => (
                  <TalentButton
                    key={`${talent.id}-${talent.name}`}
                    talent={talent}
                  />
                ))}
              </div>
            </div>
          ))}
          <p className="hint">{t.talents.hint}</p>
        </>
      )}
    </section>
  );
}
