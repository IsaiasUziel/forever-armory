import { ChevronDown, ExternalLink, MapPin } from 'lucide-react';
import { questExperience, questText } from '../../shared/quest-experience';
import type { Character, QuestSummary } from '../../shared/types';
import { formatCopper, useI18n } from '../i18n';
import { QuestGear, type QuestGearProps } from './QuestGear';

const QUEST_PAGES = 'https://wowforever.wclbox.com/en/renwu';

function Quest({ quest, character }: { quest: QuestSummary; character: Character }) {
  const { t, lang } = useI18n();
  const experience = questExperience(quest, character.level);
  const reduced = experience !== null && experience.atLevel < experience.full;
  const amount = (value: number) => value.toLocaleString(lang);
  const rewards = [
    experience
      ? (reduced ? t.quests.reducedXp : t.quests.xp)(amount(experience.atLevel))
      : '',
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
          {quest.description ? questText(quest.description, character) : t.quests.noDetail}
        </p>
        {reduced && (
          <p className="muted">
            {t.quests.reducedNote(quest.level!, amount(experience.full))}
          </p>
        )}
        <a
          className="text-link"
          href={`${QUEST_PAGES}/${quest.id}`}
          target="_blank"
          rel="noreferrer"
        >
          {t.quests.open} <ExternalLink size={14} />
        </a>
      </div>
    </details>
  );
}

export function QuestsTab(props: QuestGearProps & { active: boolean }) {
  const { character } = props;
  const { t } = useI18n();
  const groups = new Map<string, QuestSummary[]>();
  for (const quest of character.questsInProgress) {
    const area = quest.area ?? '';
    groups.set(area, [...(groups.get(area) ?? []), quest]);
  }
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
          <QuestGear {...props} />
          <p className="muted">{t.quests.openNote}</p>
          <div className="quest-groups">
            {sorted.map(([area, quests]) => (
              <section key={area}>
                <h3 className="quest-area">
                  <MapPin size={16} aria-hidden="true" />
                  {area || t.quests.noArea} <span>{quests.length}</span>
                </h3>
                {quests.map((quest) => (
                  <Quest key={quest.id} quest={quest} character={character} />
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
