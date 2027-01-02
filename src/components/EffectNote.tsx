import type { Rating } from '../../shared/dungeon-loot';
import type { StatKey } from '../../shared/item-stats';
import type { EffectGain } from '../../shared/temporary-effects';
import { useI18n } from '../i18n';
import { merged, useStatText } from './GearStats';

export function EffectNote({
  effect,
  wornEffects,
  className,
}: Pick<Rating, 'effect' | 'wornEffects'> & { className?: string }) {
  const { t } = useI18n();
  const statText = useStatText();
  const gainsOf = ({ stats, damage }: EffectGain) => [
    ...merged(
      Object.entries(stats)
        .filter(([key, value]) => key !== 'rangedAttackPower' || value !== stats.attackPower)
        .map(([key, value]) => ({ key: key as StatKey, value })),
    ).map(({ key, value }) => statText(key, value)),
    ...(damage ? [t.dungeons.effectDamage(damage)] : []),
  ];
  const notes = [
    ...(effect ? [t.dungeons.effect(gainsOf(effect))] : []),
    ...wornEffects.map(({ name, ...worn }) => t.dungeons.wornEffect(name, gainsOf(worn))),
  ];
  return notes.map((note) => (
    <p className={className} key={note}>
      {note}
    </p>
  ));
}
