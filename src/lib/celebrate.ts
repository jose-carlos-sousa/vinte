export type Celebration = 'goal' | 'combo' | null;

export function nextCombo(combo: number, correct: boolean): number {
  return correct ? combo + 1 : 0;
}

export function celebrationFor({
  combo,
  xpBefore,
  xpAfter,
  goal,
}: {
  combo: number;
  xpBefore: number;
  xpAfter: number;
  goal: number;
}): Celebration {
  if (xpBefore < goal && xpAfter >= goal) return 'goal';
  return combo > 0 && combo % 5 === 0 ? 'combo' : null;
}
