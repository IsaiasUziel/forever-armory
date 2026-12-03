import { ChevronDown, ExternalLink, MapPin } from 'lucide-react';
import type { Character, QuestSummary } from '../../shared/types';
import { formatCopper, useI18n } from '../i18n';

// Quests added after Classic have no page in the Classic database.
const CLASSIC_QUEST_LIMIT = 10_000;

function Quest({ quest }: { quest: QuestSummary }) {
  const { t, lang } = useI18n();
  const rewards = [
    quest.experience ? t.quests.xp(quest.experience.toLocaleString(lang)) : '',
    quest.moneyCopper ? formatCopper(quest.moneyCopper) : '',
  ].filter(Boolean);
  return (
    <details className="quest">
      <summary>
        <span className="quest-name">{quest.name}</span>
        {rewards.length > 0 && (
          <span className="quest-reward">{rewards.join(' · ')}</span>
        )}
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <div className="quest-body">
        <p lang={quest.description ? 'en' : undefined}>
          {quest.description ?? t.quests.noDetail}
        </p>
        {quest.id < CLASSIC_QUEST_LIMIT && (
          <a
            className="text-link"
            href={`https://www.wowhead.com/classic/quest=${quest.id}`}
            target="_blank"
            rel="noreferrer"
          >
            {t.quests.open} <ExternalLink size={14} />
          </a>
        )}
      </div>
    </details>
  );
}

export function QuestsTab({ character }: { character: Character }) {
  const { t } = useI18n();
  const groups = new Map<string, QuestSummary[]>();
  for (const quest of character.questsInProgress) {
    const area = quest.area ?? '';
    groups.set(area, [...(groups.get(area) ?? []), quest]);
  }
  // Busiest zones first: that is where the next session pays off most.
  const sorted = [...groups].sort(
    ([a, x], [b, y]) =>
      Number(!a) - Number(!b) || y.length - x.length || a.localeCompare(b),
  );
  return (
    <section className="panel padded">
      <header className="section-head">
        <h2>{t.quests.title}</h2>
        {character.questsInProgress.length > 0 && (
          <span className="muted">
            {t.quests.count(character.questsInProgress.length)}
          </span>
        )}
      </header>
      {sorted.length ? (
        <>
          <p className="muted">{t.quests.openNote}</p>
          <div className="quest-groups">
            {sorted.map(([area, quests]) => (
              <section key={area}>
                <h3 className="quest-area">
                  <MapPin size={16} aria-hidden="true" />
                  {area || t.quests.noArea} <span>{quests.length}</span>
                </h3>
                {quests.map((quest) => (
                  <Quest key={quest.id} quest={quest} />
                ))}
              </section>
            ))}
          </div>
        </>
      ) : (
        <p className="muted">{t.quests.none}</p>
      )}
    </section>
  );
}
