import { Bookmark } from 'lucide-react';
import type { Rating } from '../../shared/dungeon-loot';
import { goalId, hasGoal, toggleGoal } from '../../shared/gear-goals';
import type { Character } from '../../shared/types';
import { useI18n } from '../i18n';

export interface GoalMarks {
  goals: string[];
  onGoals: (goals: string[]) => void;
}

export function GoalToggle({
  rating: { slot, item, piece },
  character,
  goals,
  onGoals,
}: GoalMarks & { rating: Pick<Rating, 'slot' | 'item' | 'piece'>; character: Character }) {
  const { t } = useI18n();
  const isGoal = hasGoal(goals, item);
  return (
    <button
      className="icon-button goal-toggle"
      aria-pressed={isGoal}
      aria-label={`${t.goals.add}: ${piece.name}`}
      title={isGoal ? t.goals.remove : t.goals.add}
      onClick={() => onGoals(toggleGoal(goals, goalId(slot, item), character))}
    >
      <Bookmark size={18} fill={isGoal ? 'currentColor' : 'none'} />
    </button>
  );
}
