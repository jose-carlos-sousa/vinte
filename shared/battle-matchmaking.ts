import { BATTLE_QUEUE_TTL_MS } from './battle-types';

export interface QueueEntry {
  userId: string;
  rating: number;
  ratingDeviation: number;
  ratedGames: number;
  enqueuedAt: number;
  lastSeenAt: number;
}

export interface MatchedEntry {
  battleId: string;
  matchedAt: number;
  opponentId: string;
  opponentRating: number;
}

export function ratingBandFor(entry: QueueEntry, now: number): number {
  const waited = Math.max(0, now - entry.enqueuedAt);
  const provisional = entry.ratedGames < 10 || entry.ratingDeviation > 100;
  const base = provisional ? 300 : 150;
  const widened = Math.floor(waited / 5000) * 75;
  return Math.min(600, base + widened);
}

export function pruneQueue(queue: Map<string, QueueEntry>, now: number): boolean {
  let changed = false;
  for (const [userId, entry] of queue) {
    if (now - entry.lastSeenAt > BATTLE_QUEUE_TTL_MS) {
      queue.delete(userId);
      changed = true;
    }
  }
  return changed;
}

export function pruneMatched(
  matched: Map<string, MatchedEntry>,
  now: number,
  ttlMs: number,
): boolean {
  let changed = false;
  for (const [userId, entry] of matched) {
    if (now - entry.matchedAt > ttlMs) {
      matched.delete(userId);
      changed = true;
    }
  }
  return changed;
}

export function findMatch(
  entries: readonly QueueEntry[],
  now: number,
): [QueueEntry, QueueEntry] | null {
  const candidates = entries
    .filter((entry) => now - entry.lastSeenAt <= BATTLE_QUEUE_TTL_MS)
    .sort((a, b) => a.enqueuedAt - b.enqueuedAt || a.userId.localeCompare(b.userId));
  for (let i = 0; i < candidates.length; i += 1) {
    const first = candidates[i];
    if (!first) continue;
    for (let j = i + 1; j < candidates.length; j += 1) {
      const second = candidates[j];
      if (!second) continue;
      const band = Math.min(ratingBandFor(first, now), ratingBandFor(second, now));
      if (Math.abs(first.rating - second.rating) <= band) {
        return [first, second];
      }
    }
  }
  return null;
}
