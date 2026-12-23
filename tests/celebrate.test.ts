import { describe, expect, it } from 'vitest';
import { celebrationFor, nextCombo } from '../src/lib/celebrate';

describe('nextCombo', () => {
  it('grows on a correct answer and resets on a wrong one', () => {
    expect(nextCombo(2, true)).toBe(3);
    expect(nextCombo(7, false)).toBe(0);
  });
});

describe('celebrationFor', () => {
  const base = { combo: 1, xpBefore: 0, xpAfter: 10, goal: 30 };
  it('is quiet for an ordinary answer', () => {
    expect(celebrationFor(base)).toBeNull();
  });
  it('marks every fifth answer in a row', () => {
    expect(celebrationFor({ ...base, combo: 5 })).toBe('combo');
    expect(celebrationFor({ ...base, combo: 10 })).toBe('combo');
  });
  it('marks the daily goal only when crossing it, ahead of a combo', () => {
    expect(celebrationFor({ ...base, combo: 5, xpBefore: 20, xpAfter: 30 })).toBe('goal');
    expect(celebrationFor({ ...base, xpBefore: 30, xpAfter: 40 })).toBeNull();
  });
});
