import type { LostBonus } from '../../shared/set-bonuses';
import { useI18n } from '../i18n';
import { LootNote } from './LootNote';

interface Loss {
  lost: LostBonus[];
}

export function SetLossMark({ lost }: Loss) {
  const { t } = useI18n();
  return lost.length ? (
    <LootNote warns>{t.dungeons.losesSet}</LootNote>
  ) : null;
}

export function SetLossDetail({ lost }: Loss) {
  const { t } = useI18n();
  return lost.map(({ set, effects }) => (
    <p className="loot-capped" key={set}>
      {t.dungeons.lostBonus(set)} <span lang="en">{effects.join(' ')}</span>
    </p>
  ));
}
