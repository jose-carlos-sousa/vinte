import { randomHex, randomId } from '../shared/battle-crypto';
import {
  battlePlayerFromGlicko,
  selectBattleQuestions,
} from '../shared/battle-engine';
import {
  findMatch,
  pruneMatched,
  pruneQueue,
  type MatchedEntry,
  type QueueEntry,
} from '../shared/battle-matchmaking';
import {
  BATTLE_FORMAT,
  BATTLE_MATCHED_TTL_MS,
  BATTLE_PRIVATE_CODE_PATTERN,
  BATTLE_PRIVATE_INVITE_TTL_MS,
  BATTLE_QUESTION_COUNT,
  BattleHttpError,
  type BattleFormat,
  type BattlePrivateInviteResponse,
  type BattleQueueResponse,
  type BattleSlot,
} from '../shared/battle-types';
import type { PlayerRecord } from '../shared/battle-store';
import type { QuickItem } from '../shared/types';
import type { BattleInitPayload } from './battle-room';
import { D1BattleStore } from './d1-battle-store';
import type { Env } from './env';

interface QuickRow {
  payload: string;
}

interface PrivateInviteRecord {
  code: string;
  hostId: string;
  guestId?: string;
  battleId?: string;
  createdAt: number;
  expiresAt: number;
}

function parseQuestions(rows: readonly QuickRow[]): QuickItem[] {
  const questions: QuickItem[] = [];
  for (const row of rows) {
    try {
      const parsed = JSON.parse(row.payload) as QuickItem;
      if (parsed && typeof parsed.id === 'string') questions.push(parsed);
    } catch {
      // Ignore malformed cached quick items.
    }
  }
  return questions;
}

export class Matchmaker {
  private readonly store: D1BattleStore;
  private queue = new Map<string, QueueEntry>();
  private matched = new Map<string, MatchedEntry>();
  private privateInvites = new Map<string, PrivateInviteRecord>();
  private loaded = false;
  private loading: Promise<void> | null = null;
  private matching = false;
  private rate = new Map<string, { start: number; count: number }>();

  constructor(
    private readonly ctx: DurableObjectState,
    private readonly env: Env,
  ) {
    this.store = new D1BattleStore(env.DB);
  }

  async fetch(request: Request): Promise<Response> {
    await this.ensureLoaded();
    const url = new URL(request.url);
    const now = Date.now();
    this.cleanup(now);

    try {
      if (url.pathname === '/private' && request.method === 'POST') {
        const body = (await request.json()) as { userId?: unknown };
        const userId = typeof body.userId === 'string' ? body.userId : '';
        if (!userId) return json({ error: 'invalid_user' }, 400);
        return json(await this.handleCreatePrivate(userId, now));
      }
      const privateJoinMatch = /^\/private\/([^/]+)\/join$/.exec(url.pathname);
      if (privateJoinMatch && request.method === 'POST') {
        const body = (await request.json()) as { userId?: unknown };
        const userId = typeof body.userId === 'string' ? body.userId : '';
        if (!userId) return json({ error: 'invalid_user' }, 400);
        return json(await this.handleJoinPrivate(userId, privateJoinMatch[1] ?? '', now));
      }
      const privateMatch = /^\/private\/([^/]+)$/.exec(url.pathname);
      if (privateMatch && request.method === 'GET') {
        const userId = url.searchParams.get('userId') ?? '';
        if (!userId) return json({ error: 'invalid_user' }, 400);
        return json(await this.handleGetPrivate(userId, privateMatch[1] ?? '', now));
      }
      if (privateMatch && request.method === 'DELETE') {
        const userId = url.searchParams.get('userId') ?? '';
        if (!userId) return json({ error: 'invalid_user' }, 400);
        return json(this.handleCancelPrivate(userId, privateMatch[1] ?? ''));
      }
      if (url.pathname === '/queue' && request.method === 'POST') {
        const body = (await request.json()) as { userId?: unknown };
        const userId = typeof body.userId === 'string' ? body.userId : '';
        if (!userId) return json({ error: 'invalid_user' }, 400);
        if (!this.allowRequest(userId, now)) return rateLimited();
        return json(await this.handleJoin(userId, now));
      }
      if (url.pathname === '/queue' && request.method === 'GET') {
        const userId = url.searchParams.get('userId') ?? '';
        if (!userId) return json({ error: 'invalid_user' }, 400);
        if (!this.allowRequest(userId, now)) return rateLimited();
        return json(await this.handleGet(userId, now));
      }
      if (url.pathname === '/queue' && request.method === 'DELETE') {
        const userId = url.searchParams.get('userId') ?? '';
        if (!userId) return json({ error: 'invalid_user' }, 400);
        if (!this.allowRequest(userId, now)) return rateLimited();
        return json(this.handleLeave(userId));
      }
      return json({ error: 'not_found' }, 404);
    } catch (error) {
      if (error instanceof BattleHttpError) {
        return json({ error: error.code, message: error.message }, error.status as 400 | 401 | 403 | 404 | 409 | 410 | 429);
      }
      throw error;
    } finally {
      this.cleanup(now);
      await this.persist();
      await this.scheduleAlarm(now);
    }
  }

  async alarm(): Promise<void> {
    await this.ensureLoaded();
    const now = Date.now();
    this.cleanup(now);
    await this.matchNow(now);
    await this.persist();
    await this.scheduleAlarm(now);
  }

  private allowRequest(userId: string, now: number): boolean {
    const windowMs = 10_000;
    const limit = 40;
    if (this.rate.size > 500) {
      for (const [key, entry] of this.rate) {
        if (now - entry.start > windowMs) this.rate.delete(key);
      }
    }
    const entry = this.rate.get(userId);
    if (!entry || now - entry.start >= windowMs) {
      this.rate.set(userId, { start: now, count: 1 });
      return true;
    }
    if (entry.count >= limit) return false;
    entry.count += 1;
    return true;
  }

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    if (!this.loading) {
      this.loading = (async () => {
        const storedQueue = await this.ctx.storage.get<QueueEntry[]>('queue');
        const storedMatched = await this.ctx.storage.get<Array<[string, MatchedEntry]>>('matched');
        const storedInvites = await this.ctx.storage.get<Array<[string, PrivateInviteRecord]>>('invites');
        this.queue = new Map((storedQueue ?? []).map((entry) => [entry.userId, entry]));
        this.matched = new Map(storedMatched ?? []);
        this.privateInvites = new Map(storedInvites ?? []);
        this.loaded = true;
      })();
    }
    await this.loading;
  }

  private async persist(): Promise<void> {
    await this.ctx.storage.put({
      queue: [...this.queue.values()],
      matched: [...this.matched.entries()],
      invites: [...this.privateInvites.entries()],
    });
  }

  private cleanup(now: number): void {
    pruneQueue(this.queue, now);
    pruneMatched(this.matched, now, BATTLE_MATCHED_TTL_MS);
    for (const [code, invite] of this.privateInvites) {
      if (now > invite.expiresAt) this.privateInvites.delete(code);
    }
  }

  private normalizePrivateCode(code: string): string {
    const value = code.trim().toUpperCase();
    if (!BATTLE_PRIVATE_CODE_PATTERN.test(value)) {
      throw new BattleHttpError(404, 'invite_not_found', 'Convite não encontrado.');
    }
    return value;
  }

  private findPrivateInvite(code: string, now: number): PrivateInviteRecord {
    const normalized = this.normalizePrivateCode(code);
    const invite = this.privateInvites.get(normalized);
    if (!invite) throw new BattleHttpError(404, 'invite_not_found', 'Convite não encontrado.');
    if (now > invite.expiresAt) {
      this.privateInvites.delete(normalized);
      throw new BattleHttpError(410, 'invite_expired', 'Este convite já expirou.');
    }
    return invite;
  }

  private privateResponse(invite: PrivateInviteRecord): BattlePrivateInviteResponse {
    return invite.battleId
      ? { status: 'matched', code: invite.code, battleId: invite.battleId, expiresAt: invite.expiresAt }
      : { status: 'waiting', code: invite.code, expiresAt: invite.expiresAt };
  }

  private async handleCreatePrivate(
    userId: string,
    now: number,
  ): Promise<BattlePrivateInviteResponse> {
    await this.store.findOrCreatePlayer(userId, now);
    let code = '';
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const candidate = randomHex(4).toUpperCase();
      if (!this.privateInvites.has(candidate)) {
        code = candidate;
        break;
      }
    }
    if (!code) throw new BattleHttpError(503, 'invite_unavailable', 'Não foi possível criar o convite.');
    const invite: PrivateInviteRecord = {
      code,
      hostId: userId,
      createdAt: now,
      expiresAt: now + BATTLE_PRIVATE_INVITE_TTL_MS,
    };
    this.privateInvites.set(code, invite);
    return this.privateResponse(invite);
  }

  private async handleGetPrivate(
    userId: string,
    code: string,
    now: number,
  ): Promise<BattlePrivateInviteResponse> {
    const invite = this.findPrivateInvite(code, now);
    if (invite.hostId !== userId && invite.guestId !== userId) {
      throw new BattleHttpError(404, 'invite_not_found', 'Convite não encontrado.');
    }
    return this.privateResponse(invite);
  }

  private async handleJoinPrivate(
    userId: string,
    code: string,
    now: number,
  ): Promise<BattlePrivateInviteResponse> {
    const invite = this.findPrivateInvite(code, now);
    if (invite.hostId === userId) {
      throw new BattleHttpError(409, 'cannot_join_own', 'Não podes entrar no teu próprio convite.');
    }
    if (invite.battleId) {
      if (invite.guestId === userId) return this.privateResponse(invite);
      throw new BattleHttpError(409, 'invite_used', 'Este convite já foi usado.');
    }
    const host = await this.store.getPlayerById(invite.hostId);
    const guest = await this.store.findOrCreatePlayer(userId, now);
    if (!host || !guest) throw new BattleHttpError(404, 'invite_not_found', 'Convite não encontrado.');
    const battleId = await this.createBattle(
      this.entryForPlayer(host, now),
      this.entryForPlayer(guest, now),
      now,
    );
    invite.guestId = userId;
    invite.battleId = battleId;
    return this.privateResponse(invite);
  }

  private handleCancelPrivate(userId: string, code: string): { ok: boolean } {
    const normalized = code.trim().toUpperCase();
    const invite = this.privateInvites.get(normalized);
    if (!invite) return { ok: true };
    if (invite.hostId !== userId) {
      throw new BattleHttpError(403, 'forbidden', 'Sem permissão para cancelar este convite.');
    }
    if (!invite.battleId) this.privateInvites.delete(normalized);
    return { ok: true };
  }

  private entryForPlayer(player: PlayerRecord, now: number): QueueEntry {
    return {
      userId: player.id,
      rating: player.rating,
      ratingDeviation: player.ratingDeviation,
      ratedGames: player.ratedGames,
      enqueuedAt: now,
      lastSeenAt: now,
    };
  }

  private validMatched(userId: string, now: number): MatchedEntry | null {
    const matched = this.matched.get(userId);
    if (!matched) return null;
    if (now - matched.matchedAt > BATTLE_MATCHED_TTL_MS) {
      this.matched.delete(userId);
      return null;
    }
    return matched;
  }

  private async handleJoin(userId: string, now: number): Promise<BattleQueueResponse> {
    const matched = this.validMatched(userId, now);
    if (matched) {
      return { status: 'matched', battleId: matched.battleId, matchedAt: matched.matchedAt };
    }
    const player = await this.store.findOrCreatePlayer(userId, now);
    const existing = this.queue.get(userId);
    this.queue.set(userId, {
      userId,
      rating: player.rating,
      ratingDeviation: player.ratingDeviation,
      ratedGames: player.ratedGames,
      enqueuedAt: existing?.enqueuedAt ?? now,
      lastSeenAt: now,
    });
    await this.matchNow(now);
    const fresh = this.validMatched(userId, now);
    if (fresh) {
      return { status: 'matched', battleId: fresh.battleId, matchedAt: fresh.matchedAt };
    }
    return { status: 'queued', queueSize: this.queue.size };
  }

  private async handleGet(userId: string, now: number): Promise<BattleQueueResponse> {
    const matched = this.validMatched(userId, now);
    if (matched) {
      return { status: 'matched', battleId: matched.battleId, matchedAt: matched.matchedAt };
    }
    const entry = this.queue.get(userId);
    if (entry) {
      entry.lastSeenAt = now;
      return { status: 'queued', queueSize: this.queue.size };
    }
    return { status: 'idle' };
  }

  private handleLeave(userId: string): BattleQueueResponse {
    this.queue.delete(userId);
    return { status: 'idle' };
  }

  private async matchNow(now: number): Promise<void> {
    if (this.matching) return;
    this.matching = true;
    try {
      for (;;) {
        const pair = findMatch([...this.queue.values()], now);
        if (!pair) break;
        const [first, second] = pair;
        this.queue.delete(first.userId);
        this.queue.delete(second.userId);
        try {
          await this.createBattle(first, second, now);
        } catch (error) {
          console.error('Matchmaker failed to create a battle.', error);
          this.queue.set(first.userId, first);
          this.queue.set(second.userId, second);
          break;
        }
      }
    } finally {
      this.matching = false;
    }
  }

  private async createBattle(first: QueueEntry, second: QueueEntry, now: number): Promise<string> {
    const playerA = await this.store.getPlayerById(first.userId);
    const playerB = await this.store.getPlayerById(second.userId);
    if (!playerA || !playerB) throw new Error('Queued player record was not found.');

    const quickResult = await this.env.DB.prepare(
      `SELECT qi.payload FROM quick_items qi
       JOIN exams e ON e.id = qi.exam_id
       WHERE e.content_status = ?
       ORDER BY qi.year DESC, qi.id ASC`,
    )
      .bind('validated')
      .all<QuickRow>();
    const questions = selectBattleQuestions(parseQuestions(quickResult.results), BATTLE_QUESTION_COUNT);
    if (questions.length === 0) throw new Error('No Quick questions are available.');

    const battleId = randomId('b');
    const payload: BattleInitPayload = {
      battleId,
      format: BATTLE_FORMAT as BattleFormat,
      questions,
      createdAt: now,
      playerA: battlePlayerFromGlicko(playerA.id, playerA),
      playerB: battlePlayerFromGlicko(playerB.id, playerB),
      players: { a: playerA, b: playerB } satisfies Record<BattleSlot, PlayerRecord>,
    };

    const stub = this.env.BATTLE_ROOM.get(this.env.BATTLE_ROOM.idFromName(battleId));
    const response = await stub.fetch('https://battle-room/init', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      throw new Error(`Battle room initialization failed (${response.status}).`);
    }

    this.matched.set(first.userId, {
      battleId,
      matchedAt: now,
      opponentId: playerB.id,
      opponentRating: playerB.rating,
    });
    this.matched.set(second.userId, {
      battleId,
      matchedAt: now,
      opponentId: playerA.id,
      opponentRating: playerA.rating,
    });
    await this.ctx.storage.put('matched', [...this.matched.entries()]);
    return battleId;
  }

  private async scheduleAlarm(now: number): Promise<void> {
    let next: number | null = null;
    if (this.queue.size > 0) {
      next = now + 1000;
    }
    for (const entry of this.matched.values()) {
      const expiry = entry.matchedAt + BATTLE_MATCHED_TTL_MS;
      if (expiry > now && (next === null || expiry < next)) next = expiry;
    }
    for (const invite of this.privateInvites.values()) {
      if (invite.expiresAt > now && (next === null || invite.expiresAt < next)) {
        next = invite.expiresAt;
      }
    }
    if (next === null) {
      await this.ctx.storage.deleteAlarm();
    } else {
      await this.ctx.storage.setAlarm(Math.max(now + 50, next));
    }
  }
}

function rateLimited(): Response {
  return json(
    {
      error: 'rate_limited',
      message: 'Demasiados pedidos. Tenta novamente dentro de momentos.',
    },
    429,
  );
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}
