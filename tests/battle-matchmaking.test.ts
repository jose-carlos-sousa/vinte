import { describe, expect, it } from 'vitest';
import {
  findMatch,
  pruneMatched,
  pruneQueue,
  ratingBandFor,
  type MatchedEntry,
  type QueueEntry,
} from '../shared/battle-matchmaking';
import { BATTLE_QUEUE_TTL_MS } from '../shared/battle-types';

function entry(overrides: Partial<QueueEntry> = {}): QueueEntry {
  return {
    userId: 'user-a',
    rating: 1200,
    ratingDeviation: 350,
    ratedGames: 0,
    enqueuedAt: 1_000_000,
    lastSeenAt: 1_000_000,
    ...overrides,
  };
}

describe('battle matchmaking', () => {
  it('uses a wider initial band for provisional players', () => {
    const now = 1_000_000;
    expect(ratingBandFor(entry({ ratedGames: 20, ratingDeviation: 60 }), now)).toBe(150);
    expect(ratingBandFor(entry({ ratedGames: 0 }), now)).toBe(300);
    expect(ratingBandFor(entry({ ratedGames: 20, ratingDeviation: 200 }), now)).toBe(300);
  });

  it('widens the band over waiting time up to the cap', () => {
    const base = entry({ ratedGames: 20, ratingDeviation: 60 });
    expect(ratingBandFor(base, base.enqueuedAt + 4_999)).toBe(150);
    expect(ratingBandFor(base, base.enqueuedAt + 5_000)).toBe(225);
    expect(ratingBandFor(base, base.enqueuedAt + 10_000)).toBe(300);
    expect(ratingBandFor(base, base.enqueuedAt + 10 * 60_000)).toBe(600);
  });

  it('pairs nearby ratings immediately', () => {
    const now = 1_000_000;
    const first = entry({ userId: 'a', rating: 1200 });
    const second = entry({ userId: 'b', rating: 1300 });
    const pair = findMatch([first, second], now);
    expect(pair?.map((item) => item.userId).sort()).toEqual(['a', 'b']);
  });

  it('does not pair players outside both rating bands', () => {
    const now = 1_000_000;
    const first = entry({ userId: 'a', rating: 1200 });
    const second = entry({
      userId: 'b',
            rating: 1900,
      ratedGames: 20,
      ratingDeviation: 60,
    });
    expect(findMatch([first, second], now)).toBeNull();
  });

  it('pairs distant ratings once both have waited long enough', () => {
    const now = 2_100_000;
    const first = entry({
      userId: 'a',
            rating: 1200,
      ratedGames: 20,
      ratingDeviation: 60,
      enqueuedAt: now - 60_000,
      lastSeenAt: now,
    });
    const second = entry({
      userId: 'b',
            rating: 1700,
      ratedGames: 20,
      ratingDeviation: 60,
      enqueuedAt: now - 30_000,
      lastSeenAt: now,
    });
    expect(findMatch([first, second], now - 20_000)).toBeNull();
    // After 20s, both bands are capped at 600 and the pair qualifies.
    expect(findMatch([first, second], now)).not.toBeNull();
  });

  it('ignores stale queue entries', () => {
    const now = 5_000_000;
    const first = entry({
      userId: 'a',
            enqueuedAt: now - 2_000_000,
      lastSeenAt: now - BATTLE_QUEUE_TTL_MS - 1,
    });
    const second = entry({
      userId: 'b',
            enqueuedAt: now - 1_000,
      lastSeenAt: now,
    });
    expect(findMatch([first, second], now)).toBeNull();
  });

  it('prunes stale queue entries and expired matches', () => {
    const now = 5_000_000;
    const queue = new Map<string, QueueEntry>([
      ['live', entry({ userId: 'live', lastSeenAt: now })],
      ['stale', entry({ userId: 'stale', lastSeenAt: now - BATTLE_QUEUE_TTL_MS - 10 })],
    ]);
    expect(pruneQueue(queue, now)).toBe(true);
    expect([...queue.keys()]).toEqual(['live']);

    const matched = new Map<string, MatchedEntry>([
      ['a', { battleId: 'b1', matchedAt: now - 100_000, opponentId: 'x', opponentRating: 1200 }],
      ['b', { battleId: 'b2', matchedAt: now - 10_000, opponentId: 'y', opponentRating: 1200 }],
    ]);
    expect(pruneMatched(matched, now, 60_000)).toBe(true);
    expect([...matched.keys()]).toEqual(['b']);
  });
});
