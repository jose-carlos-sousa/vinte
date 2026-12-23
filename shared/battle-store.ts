import {
  battleSlotForPlayer,
  type BattleFinishedRecord,
  type BattleHistoryItem,
  type BattleMeResponse,
  type BattlePlayerRatingUpdate,
  type BattleSlot,
} from './battle-types';
import { createInitialRating, isProvisionalRating, type GlickoRating } from './glicko2';

export interface PlayerRecord extends GlickoRating {
  id: string;
  wins: number;
  losses: number;
  draws: number;
  createdAt: string;
  lastSeenAt: string;
}

export interface FinishedBattleLookup {
  record: BattleFinishedRecord;
  slot: BattleSlot;
}

export interface BattleStore {
  findOrCreatePlayer(userId: string, now: number): Promise<PlayerRecord>;
  getPlayerById(id: string): Promise<PlayerRecord | null>;
  touchPlayer(id: string, now: number): Promise<void>;
  finishBattle(
    record: BattleFinishedRecord,
    updates?: Partial<Record<BattleSlot, BattlePlayerRatingUpdate>>,
  ): Promise<void>;
  getFinishedBattleForPlayer(userId: string, battleId: string): Promise<FinishedBattleLookup | null>;
  listPlayerBattles(playerId: string, limit: number): Promise<BattleFinishedRecord[]>;
}

function nowIso(now: number): string {
  return new Date(now).toISOString();
}

export function buildBattleMe(
  player: PlayerRecord,
  battles: readonly BattleFinishedRecord[],
): BattleMeResponse {
  const history: BattleHistoryItem[] = [];
  for (const record of battles) {
    const slot = battleSlotForPlayer(record, player.id);
    if (!slot) continue;
    const ownRating = slot === 'a' ? record.ratingA : record.ratingB;
    const opponentRating = slot === 'a' ? record.ratingB : record.ratingA;
    const opponentId = slot === 'a' ? record.playerBId : record.playerAId;
    const ownScore = slot === 'a' ? record.scoreA : record.scoreB;
    const opponentScore = slot === 'a' ? record.scoreB : record.scoreA;
    const outcome: BattleHistoryItem['outcome'] = record.isDraw
      ? 'draw'
      : record.winnerSlot === slot
        ? 'win'
        : 'loss';
    history.push({
      id: record.id,
      format: record.format,
      playedAt: record.endedAt,
      opponent: {
        id: opponentId,
        rating: opponentRating.after,
        provisional: opponentRating.provisionalAfter,
      },
      outcome,
      ownScore,
      opponentScore,
      ratingBefore: ownRating.before,
      ratingAfter: ownRating.after,
      ratingDelta: ownRating.delta,
      rated: record.rated,
      reason: record.reason,
    });
  }
  return {
    player: {
      id: player.id,
      rating: player.rating,
      provisional: isProvisionalRating(player),
      ratedGames: player.ratedGames,
      wins: player.wins,
      losses: player.losses,
      draws: player.draws,
      createdAt: player.createdAt,
    },
    battles: history,
  };
}

function clonePlayer(player: PlayerRecord): PlayerRecord {
  return { ...player };
}

export class MemoryBattleStore implements BattleStore {
  private readonly playersById = new Map<string, PlayerRecord>();
  private readonly battles = new Map<string, BattleFinishedRecord>();

  async findOrCreatePlayer(userId: string, now: number): Promise<PlayerRecord> {
    const existing = this.playersById.get(userId);
    if (existing) {
      existing.lastSeenAt = nowIso(now);
      return clonePlayer(existing);
    }
    const initial = createInitialRating();
    const player: PlayerRecord = {
      ...initial,
      id: userId,
      wins: 0,
      losses: 0,
      draws: 0,
      createdAt: nowIso(now),
      lastSeenAt: nowIso(now),
    };
    this.playersById.set(userId, player);
    return clonePlayer(player);
  }

  async getPlayerById(id: string): Promise<PlayerRecord | null> {
    const player = this.playersById.get(id);
    return player ? clonePlayer(player) : null;
  }

  async touchPlayer(id: string, now: number): Promise<void> {
    const player = this.playersById.get(id);
    if (player) player.lastSeenAt = nowIso(now);
  }

  async finishBattle(
    record: BattleFinishedRecord,
    updates?: Partial<Record<BattleSlot, BattlePlayerRatingUpdate>>,
  ): Promise<void> {
    if (!record.rated || this.battles.has(record.id)) return;
    for (const slot of ['a', 'b'] as const) {
      const playerId = slot === 'a' ? record.playerAId : record.playerBId;
      const player = this.playersById.get(playerId);
      if (!player) continue;
      const update = updates?.[slot];
      if (update) {
        player.rating = update.after;
        player.ratingDeviation = update.ratingDeviation;
        player.volatility = update.volatility;
        player.ratedGames = update.ratedGames;
        player.lastRatedAt = update.lastRatedAt;
      }
      if (record.isDraw) player.draws += 1;
      else if (record.winnerSlot === slot) player.wins += 1;
      else player.losses += 1;
    }
    this.battles.set(record.id, record);
  }

  async getFinishedBattleForPlayer(
    userId: string,
    battleId: string,
  ): Promise<FinishedBattleLookup | null> {
    const record = this.battles.get(battleId);
    if (!record) return null;
    const slot = battleSlotForPlayer(record, userId);
    return slot ? { record, slot } : null;
  }

  async listPlayerBattles(playerId: string, limit: number): Promise<BattleFinishedRecord[]> {
    return [...this.battles.values()]
      .filter((record) => record.playerAId === playerId || record.playerBId === playerId)
      .sort((a, b) => b.endedAt - a.endedAt)
      .slice(0, limit);
  }
}
