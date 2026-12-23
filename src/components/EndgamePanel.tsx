import { ExternalLink } from 'lucide-react';
import {
  ENDGAME_CHECKED_AT,
  ENDGAME_REPUTATIONS,
  ENDGAME_SOURCES,
  isMaxLevel,
  nextPvpReward,
  RAID_RESET,
  RAIDS,
  reviewGear,
} from '../../shared/endgame';
import type { Character } from '../../shared/types';
import { gameText, useI18n } from '../i18n';

function OfficialLink({ href }: { href: string }) {
  const { t } = useI18n();
  return (
    <a className="text-link" href={href} target="_blank" rel="noreferrer">
      {t.endgame.official} <ExternalLink size={13} aria-hidden="true" />
    </a>
  );
}

function Raids({ character }: { character: Character }) {
  const { t, lang } = useI18n();
  const reset = RAID_RESET[character.region];
  const day = new Date(Date.UTC(2026, 0, 4 + reset.day)).toLocaleDateString(lang, {
    weekday: 'long',
    timeZone: 'UTC',
  });
  return (
    <section>
      <h3>{t.endgame.raids}</h3>
      <ul>
        {RAIDS.map((raid) => (
          <li key={raid.name}>
            <strong>{raid.name}</strong>
            <small>
              {t.endgame.raid(raid.players, raid.bosses)} · {raid.location}
              {raid.requires && ` · ${t.endgame.requires(raid.requires)}`}
            </small>
          </li>
        ))}
      </ul>
      <p className="muted">{t.endgame.reset(day, reset.time)}</p>
      <OfficialLink href={ENDGAME_SOURCES.raids} />
    </section>
  );
}

function Attunement({ character }: { character: Character }) {
  const { t } = useI18n();
  const progress = character.endgame?.attunement;
  return (
    <section>
      <h3>{t.endgame.attunement}</h3>
      {!progress ? (
        <p className="muted">{t.endgame.unknown}</p>
      ) : progress.status === 'done' ? (
        <p>{t.endgame.attuned}</p>
      ) : (
        <>
          <div
            className="skill-bar"
            role="progressbar"
            aria-label={t.endgame.attunement}
            aria-valuemin={0}
            aria-valuemax={progress.total}
            aria-valuenow={progress.done}
          >
            <span style={{ width: `${(progress.done / progress.total) * 100}%` }} />
          </div>
          <p className="muted">{t.endgame.steps(progress.done, progress.total)}</p>
          {progress.next && (
            <p>
              {progress.status === 'active'
                ? t.endgame.inLog
                : progress.status === 'started'
                  ? t.endgame.next
                  : t.endgame.start}{' '}
              <strong>{progress.next.quest}</strong>
              <small>{progress.next.place}</small>
            </p>
          )}
        </>
      )}
      <OfficialLink href={ENDGAME_SOURCES.onyxia} />
    </section>
  );
}

function Gear({ character }: { character: Character }) {
  const { t } = useI18n();
  if (!character.equipment.length)
    return (
      <section>
        <h3>{t.endgame.gear}</h3>
        <p className="muted">{t.endgame.unknown}</p>
      </section>
    );
  const review = reviewGear(character.equipment);
  const slotNames = (slots: string[]) =>
    slots.map((slot) => gameText(t.slots, slot)).join(', ');
  const rows: [string, string[]][] = [
    [t.endgame.unenchanted, review.unenchanted.map((item) => item.slot)],
    [t.endgame.upgradeFirst, review.upgradeFirst.map((item) => item.slot)],
    [t.endgame.emptySlots, review.emptySlots],
  ];
  const pending = rows.filter(([, slots]) => slots.length);
  return (
    <section>
      <h3>{t.endgame.gear}</h3>
      {pending.length ? (
        <ul>
          {pending.map(([label, slots]) => (
            <li key={label}>
              <strong>
                {label} ({slots.length})
              </strong>
              <small>{slotNames(slots)}</small>
            </li>
          ))}
        </ul>
      ) : (
        <p>{t.endgame.gearReady}</p>
      )}
    </section>
  );
}

function Standing({ character }: { character: Character }) {
  const { t, lang } = useI18n();
  const { pvp = null, reputations = null } = character.endgame ?? {};
  const reward = pvp && nextPvpReward(pvp.rank);
  const known = (reputations ?? []).filter((entry) =>
    ENDGAME_REPUTATIONS.includes(entry.name),
  );
  return (
    <section>
      <h3>{t.endgame.standing}</h3>
      <ul>
        <li>
          <strong>{t.endgame.pvp}</strong>
          <small>
            {pvp
              ? `${t.endgame.rank(pvp.rank)} · ${t.endgame.kills(
                  pvp.honorableKills,
                  pvp.honorableKills.toLocaleString(lang),
                )}`
              : t.endgame.unknown}
            {reward &&
              ` · ${t.endgame.reward(reward.rank, gameText(t.endgame.rewards, reward.reward))}`}
          </small>
        </li>
        {known.map((entry) => (
          <li key={entry.name}>
            <strong>{entry.name}</strong>
            <small>
              {gameText(t.endgame.standings, entry.standing)}
              {entry.max > 0 &&
                ` · ${entry.value.toLocaleString(lang)} / ${entry.max.toLocaleString(lang)}`}
            </small>
          </li>
        ))}
      </ul>
      {!known.length && (
        <p className="muted">
          {reputations ? t.endgame.noReputations : t.endgame.reputationsUnknown}
        </p>
      )}
      <OfficialLink href={ENDGAME_SOURCES.pvp} />
    </section>
  );
}

export function EndgamePanel({ character }: { character: Character }) {
  const { t, lang } = useI18n();
  if (!isMaxLevel(character.level)) return null;
  const checked = new Date(`${ENDGAME_CHECKED_AT}T12:00:00Z`).toLocaleDateString(
    lang,
    { day: 'numeric', month: 'short', year: 'numeric' },
  );
  return (
    <section className="panel padded" aria-labelledby="endgame-title">
      <header className="section-head">
        <h2 id="endgame-title">{t.endgame.title}</h2>
      </header>
      <p className="muted">{t.endgame.intro(checked)}</p>
      <div className="endgame-grid">
        <Raids character={character} />
        <Attunement character={character} />
        <Gear character={character} />
        <Standing character={character} />
      </div>
    </section>
  );
}
