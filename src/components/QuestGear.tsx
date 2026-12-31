import { useMemo } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  QUEST_REWARDS_FILE,
  rewardsInLog,
  type GearCatalog,
} from '../../shared/gear-upgrades';
import { gearPlaystyle, type Playstyle } from '../../shared/playstyles';
import type { Character } from '../../shared/types';
import { useI18n } from '../i18n';
import { useGearCatalogs } from '../lib/use-gear-catalog';
import type { GoalMarks } from './GoalToggle';
import { UpgradeGroup } from './SlotUpgrades';

export interface QuestGearProps extends GoalMarks {
  character: Character;
  playstyle: string | null;
  collected: ReadonlySet<number>;
}

export function QuestGearList({
  collected,
  ...props
}: Omit<QuestGearProps, 'playstyle'> & { catalog: GearCatalog; style: Playstyle }) {
  const { t } = useI18n();
  const { catalog, character, style } = props;
  const upgrades = useMemo(
    () => rewardsInLog(catalog, character, style, collected),
    [catalog, character, style, collected],
  );
  return upgrades.length ? (
    <UpgradeGroup title={t.quests.gear} upgrades={upgrades} fromLog {...props} />
  ) : null;
}

export function QuestGear({ playstyle, active, ...props }: QuestGearProps & { active: boolean }) {
  const { t } = useI18n();
  const { character } = props;
  const style = gearPlaystyle(character, playstyle);
  const isWanted = active && style !== undefined && character.questsInProgress.length > 0;
  const { catalogs, failed, retry } = useGearCatalogs(isWanted ? [QUEST_REWARDS_FILE] : []);
  if (failed)
    return (
      <div role="alert">
        <p>{t.quests.gearFailed}</p>
        <button className="button quiet" onClick={retry}>
          <RefreshCw size={16} aria-hidden="true" /> {t.dungeons.retry}
        </button>
      </div>
    );
  const catalog = catalogs?.get(QUEST_REWARDS_FILE);
  return catalog && style ? <QuestGearList catalog={catalog} style={style} {...props} /> : null;
}
