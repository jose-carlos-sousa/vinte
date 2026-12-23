import type { IncomingMessage, Server as HttpServer } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer } from 'ws';
import {
  hashSessionToken,
  parseCookieHeader,
  SESSION_COOKIE,
  type AuthStore,
} from '../shared/auth';
import { randomHex, randomId } from '../shared/battle-crypto';
import {
  battlePlayerFromGlicko,
  createBattleState,
  selectBattleQuestions,
  type BattleState,
} from '../shared/battle-engine';
import {
  findMatch,
  pruneMatched,
  pruneQueue,
  type MatchedEntry,
  type QueueEntry,
} from '../shared/battle-matchmaking';
import { BattleRoomController, type BattleClient } from '../shared/battle-room';
import { MemoryBattleStore, buildBattleMe, type PlayerRecord } from '../shared/battle-store';
import {
  BATTLE_FORMAT,
  BATTLE_MATCHED_TTL_MS,
  BATTLE_PRIVATE_CODE_PATTERN,
  BATTLE_PRIVATE_INVITE_TTL_MS,
  BATTLE_QUESTION_COUNT,
  BattleHttpError,
  battleResultForSlot,
  type BattleApi,
  type BattleMeResponse,
  type BattlePrivateInviteResponse,
  type BattleQueueResponse,
  type BattleResultResponse,
} from '../shared/battle-types';
import type { ContentRepository } from '../shared/repository';

interface PrivateInviteRecord {
  code: string;
  hostId: string;
  guestId?: string;
  battleId?: string;
  createdAt: number;
  expiresAt: number;
}

interface NodeBattleRoom {
  controller: BattleRoomController;
  timer: ReturnType<typeof setInterval>;
  players: { a: PlayerRecord; b: PlayerRecord };
  released: boolean;
}

export class NodeBattleHub implements BattleApi {
  readonly store = new MemoryBattleStore();
  private readonly rooms = new Map<string, NodeBattleRoom>();
  private readonly queue = new Map<string, QueueEntry>();
  private readonly matched = new Map<string, MatchedEntry>();
  private readonly privateInvites = new Map<string, PrivateInviteRecord>();
  private readonly playerRooms = new Map<string, string>();
  private readonly matchTimer: ReturnType<typeof setInterval>;
  private matching = false;

  constructor(
    private readonly repository: ContentRepository,
    private readonly authStore: AuthStore,
    options: { matchIntervalMs?: number } = {},
  ) {
    this.matchTimer = setInterval(() => {
      void this.matchNow(Date.now());
    }, options.matchIntervalMs ?? 500);
    this.matchTimer.unref?.();
  }

  dispose(): void {
    clearInterval(this.matchTimer);
    for (const room of this.rooms.values()) {
      clearInterval(room.timer);
      room.released = true;
    }
    this.rooms.clear();
    this.queue.clear();
    this.matched.clear();
    this.privateInvites.clear();
    this.playerRooms.clear();
  }

  async getMe(userId: string): Promise<BattleMeResponse> {
    const now = Date.now();
    const player = await this.store.findOrCreatePlayer(userId, now);
    const battles = await this.store.listPlayerBattles(userId, 10);
    return buildBattleMe(player, battles);
  }

  async getQueue(userId: string): Promise<BattleQueueResponse> {
    const now = Date.now();
    pruneMatched(this.matched, now, BATTLE_MATCHED_TTL_MS);
    const matched = this.validMatched(userId);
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

  async joinQueue(userId: string): Promise<BattleQueueResponse> {
    const now = Date.now();
    await this.cleanup(now);

    const matched = this.validMatched(userId);
    if (matched) {
      return { status: 'matched', battleId: matched.battleId, matchedAt: matched.matchedAt };
    }

    const activeBattleId = this.playerRooms.get(userId);
    if (activeBattleId) {
      const room = this.rooms.get(activeBattleId);
      if (room && room.controller.state.status !== 'finished') {
        return { status: 'matched', battleId: activeBattleId, matchedAt: now };
      }
      this.playerRooms.delete(userId);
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
    const freshMatch = this.validMatched(userId);
    if (freshMatch) {
      return { status: 'matched', battleId: freshMatch.battleId, matchedAt: freshMatch.matchedAt };
    }
    return { status: 'queued', queueSize: this.queue.size };
  }

  async leaveQueue(userId: string): Promise<BattleQueueResponse> {
    this.queue.delete(userId);
    return { status: 'idle' };
  }

  async getBattle(userId: string, battleId: string): Promise<BattleResultResponse | null> {
    const lookup = await this.store.getFinishedBattleForPlayer(userId, battleId);
    if (!lookup) return null;
    return battleResultForSlot(lookup.record, lookup.slot);
  }

  async createPrivateInvite(userId: string): Promise<BattlePrivateInviteResponse> {
    const now = Date.now();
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

  async getPrivateInvite(userId: string, code: string): Promise<BattlePrivateInviteResponse> {
    const invite = this.findPrivateInvite(code, Date.now());
    if (invite.hostId !== userId && invite.guestId !== userId) {
      throw new BattleHttpError(404, 'invite_not_found', 'Convite não encontrado.');
    }
    return this.privateResponse(invite);
  }

  async joinPrivateInvite(userId: string, code: string): Promise<BattlePrivateInviteResponse> {
    const now = Date.now();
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

  async cancelPrivateInvite(userId: string, code: string): Promise<{ ok: boolean }> {
    const normalized = code.trim().toUpperCase();
    const invite = this.privateInvites.get(normalized);
    if (!invite) return { ok: true };
    if (invite.hostId !== userId) {
      throw new BattleHttpError(403, 'forbidden', 'Sem permissão para cancelar este convite.');
    }
    if (!invite.battleId) this.privateInvites.delete(normalized);
    return { ok: true };
  }

  attach(server: HttpServer): void {
    const wss = new WebSocketServer({ noServer: true });
    server.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
      const url = new URL(request.url ?? '/', 'http://localhost');
      const match = /^\/api\/battles\/([A-Za-z0-9_-]+)\/ws$/.exec(url.pathname);
      if (!match) {
        socket.destroy();
        return;
      }
      const battleId = match[1] ?? '';
      void this.handleUpgrade(wss, request, socket, head, battleId);
    });
  }

  private async handleUpgrade(
    wss: WebSocketServer,
    request: IncomingMessage,
    socket: Duplex,
    head: Buffer,
    battleId: string,
  ): Promise<void> {
    const reject = (status: string) => {
      if (!socket.destroyed) {
        socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
        socket.destroy();
      }
    };
    const cookies = parseCookieHeader(request.headers.cookie ?? null);
    const sessionToken = cookies[SESSION_COOKIE];
    if (!sessionToken) {
      reject('401 Unauthorized');
      return;
    }
    const tokenHash = await hashSessionToken(sessionToken);
    const session = await this.authStore.getSession(tokenHash, Date.now());
    if (!session) {
      reject('401 Unauthorized');
      return;
    }
    const room = this.rooms.get(battleId);
    if (!room) {
      reject('404 Not Found');
      return;
    }
    const slot = room.controller.slotForUserId(session.user.id);
    if (!slot) {
      reject('403 Forbidden');
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      const client: BattleClient = {
        send: (data) => {
          if (ws.readyState === 1) ws.send(data);
        },
        close: (code, reason) => {
          try {
            ws.close(code, reason);
          } catch {
            // Ignore sockets that are already closed.
          }
        },
      };
      ws.on('message', (data: unknown) => {
        room.controller.receive(slot, String(data), Date.now());
      });
      ws.on('close', () => {
        room.controller.removeClient(slot, client, Date.now());
      });
      ws.on('error', () => {
        room.controller.removeClient(slot, client, Date.now());
      });
      room.controller.addClient(slot, client, Date.now());
    });
  }

  private validMatched(userId: string): MatchedEntry | null {
    const matched = this.matched.get(userId);
    if (!matched) return null;
    if (!this.rooms.has(matched.battleId)) {
      this.matched.delete(userId);
      return null;
    }
    return matched;
  }

  private async cleanup(now: number): Promise<void> {
    pruneQueue(this.queue, now);
    pruneMatched(this.matched, now, BATTLE_MATCHED_TTL_MS);
    for (const [code, invite] of this.privateInvites) {
      if (now > invite.expiresAt) this.privateInvites.delete(code);
    }
    for (const [battleId, room] of this.rooms) {
      if (room.controller.state.status !== 'finished') continue;
      const endedAt = room.controller.state.endedAt ?? now;
      if (now - endedAt > BATTLE_MATCHED_TTL_MS && !room.released) {
        clearInterval(room.timer);
        room.released = true;
        this.rooms.delete(battleId);
      }
    }
  }

  private async matchNow(now: number): Promise<void> {
    if (this.matching) return;
    this.matching = true;
    try {
      await this.cleanup(now);
      for (;;) {
        const pair = findMatch([...this.queue.values()], now);
        if (!pair) break;
        const [first, second] = pair;
        this.queue.delete(first.userId);
        this.queue.delete(second.userId);
        try {
          await this.createBattle(first, second, now);
        } catch (error) {
          console.error('Battle match creation failed.', error);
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
    const items = await this.repository.listQuickItems();
    const questions = selectBattleQuestions(items, BATTLE_QUESTION_COUNT);
    if (questions.length === 0) throw new Error('No Quick questions are available for a battle.');

    const battleId = randomId('b', 12);
    const state: BattleState = createBattleState({
      id: battleId,
      format: BATTLE_FORMAT,
      playerA: battlePlayerFromGlicko(playerA.id, playerA),
      playerB: battlePlayerFromGlicko(playerB.id, playerB),
      questions,
      createdAt: now,
    });
    const players = { a: playerA, b: playerB };
    const controller = new BattleRoomController({
      state,
      store: this.store,
      players,
    });
    let room: NodeBattleRoom;
    const timer = setInterval(() => {
      controller.tick(Date.now());
      if (controller.state.status === 'finished' && !room.released) {
        room.released = true;
        clearInterval(room.timer);
        this.releasePlayerRooms(room);
      }
    }, 250);
    timer.unref?.();
    room = { controller, players, released: false, timer };

    this.rooms.set(battleId, room);
    this.playerRooms.set(first.userId, battleId);
    this.playerRooms.set(second.userId, battleId);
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
    return battleId;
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

  private releasePlayerRooms(room: NodeBattleRoom): void {
    for (const player of [room.players.a, room.players.b]) {
      const current = this.playerRooms.get(player.id);
      if (current === room.controller.state.id) this.playerRooms.delete(player.id);
    }
  }
}
