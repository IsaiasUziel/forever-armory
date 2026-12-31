import type { ReactNode } from 'react';

export function LootNote({ warns = false, children }: { warns?: boolean; children: ReactNode }) {
  return (
    <>
      {' '}
      <span className={`loot-level${warns ? ' is-loss' : ''}`}>{children}</span>
    </>
  );
}
