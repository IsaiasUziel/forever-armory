import type { TalentPlan } from './talent-plan';

export const MAX_PLANS = 5;
export const MAX_NAME_LENGTH = 30;

export interface PlanEntry {
  id: string;
  plan: TalentPlan;
}

const numbered = (number: number) => `Plan ${number}`;

export const planName = (name: string | undefined) => name ?? numbered(1);

export function freeName(entries: PlanEntry[], wanted?: string): string {
  const taken = new Set(entries.map(({ plan }) => planName(plan.name)));
  const candidate = (number: number) => {
    if (!wanted) return numbered(number);
    return number === 1 ? wanted : `${wanted} ${number}`;
  };
  let number = 1;
  while (taken.has(candidate(number))) number += 1;
  return candidate(number);
}

export const newPlanId = () =>
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5).padEnd(3, '0')}`;

const byId = (a: PlanEntry, b: PlanEntry) => (a.id < b.id ? -1 : 1);

export const sortedPlans = (entries: PlanEntry[]) => [...entries].sort(byId);

export const withPlan = (entries: PlanEntry[], id: string, plan: TalentPlan | null) =>
  sortedPlans([...entries.filter((entry) => entry.id !== id), ...(plan ? [{ id, plan }] : [])]);

export const followedEntry = (entries: PlanEntry[], choice: string): PlanEntry | null =>
  entries.find(({ id }) => id === choice) ?? entries[0] ?? null;
