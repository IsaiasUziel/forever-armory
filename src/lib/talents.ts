import type { Specialization, TalentBranch } from '../../shared/types';

/** The tree holding most points, or undefined before the first point. */
export function leadBranch(
  build: Specialization | null | undefined,
): TalentBranch | undefined {
  if (!build?.spentPoints) return undefined;
  return build.branches.reduce((best, branch) =>
    branch.spentPoints > best.spentPoints ? branch : best,
  );
}
