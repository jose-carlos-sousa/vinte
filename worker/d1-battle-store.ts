import {
  battleSlotForPlayer,
  type BattleFinishedRecord,
  type BattlePlayerRatingUpdate,
  type BattleReviewQuestion,
  type BattleSlot,
} from '../shared/battle-types';
import type {
  BattleStore,
  FinishedBattleLookup,
  PlayerRecord,
} from '../shared/battle-store';

interface PlayerRow {
  id: string;
  rating: number;
  rating_deviation: number;
  volatility: number;
  rated_games: number;
  wins: number;
  losses: number;
  draws: number;
  last_rated_at: string | null;
  created_at: string;
  last_seen_at: string | null;
}

interface BattleRow {
  id: string;
  format: string;
  player_a_id: string;
  player_b_id: string;
  score_a: number;
  score_b: number;
  winner_slot: string | null;
  is_draw: number;
  rated: number;
  reason: string;
  rating_a_before: number;
  rating_a_after: number;
  rating_a_delta: number;
  rating_a_provisional_before: number;
  rating_a_provisional_after: number;
  rating_a_rated_games: number;
  rating_b_before: number;
  rating_b_after: number;
  rating_b_delta: number;
  rating_b_provisional_before: number;
  rating_b_provisional_after: number;
  rating_b_rated_games: number;
  created_at: number;
  ended_at: number;
  review_json: string;
}

const PLAYER_COLUMNS =
  'id, rating, rating_deviation, volatility, rated_games, wins, losses, draws, last_rated_at, created_at, last_seen_at';

function iso(now: number): string {
  return new Date(now).toISOString();
}

function rowToPlayer(row: PlayerRow): PlayerRecord {
  return {
    id: row.id,
    rating: row.rating,
    ratingDeviation: row.rating_deviation,
    volatility: row.volatility,
    ratedGames: row.rated_games,
    wins: row.wins,
    losses: row.losses,
    draws: row.draws,
    lastRatedAt: row.last_rated_at ?? undefined,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at ?? row.created_at,
  };
}

function parseReview(value: string): BattleReviewQuestion[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? (parsed as BattleReviewQuestion[]) : [];
  } catch {
    return [];
  }
}

function rowToRecord(row: BattleRow): BattleFinishedRecord {
  return {
    id: row.id,
    format: row.format as BattleFinishedRecord['format'],
    playerAId: row.player_a_id,
    playerBId: row.player_b_id,
    scoreA: row.score_a,
    scoreB: row.score_b,
    winnerSlot:
      row.winner_slot === 'a' || row.winner_slot === 'b'
        ? (row.winner_slot as BattleSlot)
        : null,
    isDraw: row.is_draw === 1,
    rated: row.rated === 1,
    reason: row.reason as BattleFinishedRecord['reason'],
    createdAt: row.created_at,
    endedAt: row.ended_at,
    ratingA: {
      before: row.rating_a_before,
      after: row.rating_a_after,
      delta: row.rating_a_delta,
      provisionalBefore: row.rating_a_provisional_before === 1,
      provisionalAfter: row.rating_a_provisional_after === 1,
      ratedGames: row.rating_a_rated_games,
    },
    ratingB: {
      before: row.rating_b_before,
      after: row.rating_b_after,
      delta: row.rating_b_delta,
      provisionalBefore: row.rating_b_provisional_before === 1,
      provisionalAfter: row.rating_b_provisional_after === 1,
      ratedGames: row.rating_b_rated_games,
    },
    review: parseReview(row.review_json),
  };
}

export class D1BattleStore implements BattleStore {
  constructor(private readonly db: D1Database) {}

  async findOrCreatePlayer(userId: string, now: number): Promise<PlayerRecord> {
    const seenAt = iso(now);
    await this.db
      .prepare('UPDATE users SET last_seen_at = ? WHERE id = ?')
      .bind(seenAt, userId)
      .run();
    const row = await this.db
      .prepare(`SELECT ${PLAYER_COLUMNS} FROM users WHERE id = ? LIMIT 1`)
      .bind(userId)
      .first<PlayerRow>();
    if (!row) throw new Error('Battle user was not found.');
    return { ...rowToPlayer(row), lastSeenAt: seenAt };
  }

  async getPlayerById(id: string): Promise<PlayerRecord | null> {
    const row = await this.db
      .prepare(`SELECT ${PLAYER_COLUMNS} FROM users WHERE id = ? LIMIT 1`)
      .bind(id)
      .first<PlayerRow>();
    return row ? rowToPlayer(row) : null;
  }

  async touchPlayer(id: string, now: number): Promise<void> {
    await this.db
      .prepare('UPDATE users SET last_seen_at = ? WHERE id = ?')
      .bind(iso(now), id)
      .run();
  }

  async finishBattle(
    record: BattleFinishedRecord,
    updates?: Partial<Record<BattleSlot, BattlePlayerRatingUpdate>>,
  ): Promise<void> {
    if (!record.rated) return;
    const existing = await this.db
      .prepare('SELECT id FROM battles WHERE id = ? LIMIT 1')
      .bind(record.id)
      .first<{ id: string }>();
    if (existing) return;

    const statements: D1PreparedStatement[] = [];
    for (const slot of ['a', 'b'] as const) {
      const update = updates?.[slot];
      if (!update) continue;
      const playerId = slot === 'a' ? record.playerAId : record.playerBId;
      const win = !record.isDraw && record.winnerSlot === slot ? 1 : 0;
      const loss = !record.isDraw && record.winnerSlot !== slot ? 1 : 0;
      const draw = record.isDraw ? 1 : 0;
      statements.push(
        this.db
          .prepare(
            `UPDATE users
             SET rating = ?, rating_deviation = ?, volatility = ?, rated_games = ?,
                 last_rated_at = ?, wins = wins + ?, losses = losses + ?, draws = draws + ?,
                 last_seen_at = ?
             WHERE id = ?`,
          )
          .bind(
            update.after,
            update.ratingDeviation,
            update.volatility,
            update.ratedGames,
            update.lastRatedAt,
            win,
            loss,
            draw,
            iso(record.endedAt),
            playerId,
          ),
      );
    }
    statements.push(
      this.db
        .prepare(
          `INSERT OR IGNORE INTO battles
            (id, format, player_a_id, player_b_id, score_a, score_b, winner_slot, is_draw, rated, reason,
             rating_a_before, rating_a_after, rating_a_delta, rating_a_provisional_before, rating_a_provisional_after, rating_a_rated_games,
             rating_b_before, rating_b_after, rating_b_delta, rating_b_provisional_before, rating_b_provisional_after, rating_b_rated_games,
             created_at, ended_at, review_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          record.id,
          record.format,
          record.playerAId,
          record.playerBId,
          record.scoreA,
          record.scoreB,
          record.winnerSlot,
          record.isDraw ? 1 : 0,
          record.rated ? 1 : 0,
          record.reason,
          record.ratingA.before,
          record.ratingA.after,
          record.ratingA.delta,
          record.ratingA.provisionalBefore ? 1 : 0,
          record.ratingA.provisionalAfter ? 1 : 0,
          record.ratingA.ratedGames,
          record.ratingB.before,
          record.ratingB.after,
          record.ratingB.delta,
          record.ratingB.provisionalBefore ? 1 : 0,
          record.ratingB.provisionalAfter ? 1 : 0,
          record.ratingB.ratedGames,
          record.createdAt,
          record.endedAt,
          JSON.stringify(record.review),
        ),
    );
    await this.db.batch(statements);
  }

  async getFinishedBattleForPlayer(
    userId: string,
    battleId: string,
  ): Promise<FinishedBattleLookup | null> {
    const row = await this.db
      .prepare(
        'SELECT * FROM battles WHERE id = ? AND (player_a_id = ? OR player_b_id = ?) LIMIT 1',
      )
      .bind(battleId, userId, userId)
      .first<BattleRow>();
    if (!row) return null;
    const record = rowToRecord(row);
    const slot = battleSlotForPlayer(record, userId);
    return slot ? { record, slot } : null;
  }

  async listPlayerBattles(playerId: string, limit: number): Promise<BattleFinishedRecord[]> {
    const result = await this.db
      .prepare(
        `SELECT * FROM battles
         WHERE player_a_id = ? OR player_b_id = ?
         ORDER BY ended_at DESC
         LIMIT ?`,
      )
      .bind(playerId, playerId, limit)
      .all<BattleRow>();
    return result.results.map(rowToRecord);
  }
}
