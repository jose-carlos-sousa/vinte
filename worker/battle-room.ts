import {
  hashSessionToken,
  parseCookieHeader,
  SESSION_COOKIE,
} from '../shared/auth';
import {
  createBattleState,
  nextBattleTickAt,
  type BattlePlayerInfo,
} from '../shared/battle-engine';
import { BattleRoomController, type BattleClient } from '../shared/battle-room';
import type { PlayerRecord } from '../shared/battle-store';
import { BATTLE_FORMAT, type BattleFormat, type BattleSlot } from '../shared/battle-types';
import type { QuickItem } from '../shared/types';
import { D1AuthStore } from './d1-auth-store';
import { D1BattleStore } from './d1-battle-store';
import type { Env } from './env';

export interface BattleInitPayload {
  battleId: string;
  format: BattleFormat;
  questions: QuickItem[];
  createdAt: number;
  playerA: BattlePlayerInfo;
  playerB: BattlePlayerInfo;
  players: Record<BattleSlot, PlayerRecord>;
}

interface ClientEntry {
  slot: BattleSlot;
  client: BattleClient;
}

export class BattleRoom {
  private readonly store: D1BattleStore;
  private readonly authStore: D1AuthStore;
  private controller: BattleRoomController | null = null;
  private readonly sockets = new Map<WebSocket, ClientEntry>();

  constructor(
    private readonly ctx: DurableObjectState,
    env: Env,
  ) {
    this.store = new D1BattleStore(env.DB);
    this.authStore = new D1AuthStore(env.DB);
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname === '/init') {
      return this.handleInit(request);
    }
    if (
      url.pathname.endsWith('/ws') &&
      request.headers.get('Upgrade')?.toLowerCase() === 'websocket'
    ) {
      return this.handleWebSocket(request);
    }
    return json({ error: 'not_found' }, 404);
  }

  async alarm(): Promise<void> {
    this.controller?.tick(Date.now());
    await this.scheduleAlarm();
  }

  private async handleInit(request: Request): Promise<Response> {
    if (this.controller) return json({ ok: true });
    let payload: BattleInitPayload;
    try {
      payload = (await request.json()) as BattleInitPayload;
    } catch {
      return json({ error: 'invalid_payload' }, 400);
    }
    if (
      !payload ||
      typeof payload.battleId !== 'string' ||
      !Array.isArray(payload.questions) ||
      !payload.playerA ||
      !payload.playerB ||
      !payload.players?.a ||
      !payload.players?.b
    ) {
      return json({ error: 'invalid_payload' }, 400);
    }
    try {
      const state = createBattleState({
        id: payload.battleId,
        format: payload.format ?? BATTLE_FORMAT,
        playerA: payload.playerA,
        playerB: payload.playerB,
        questions: payload.questions,
        createdAt: payload.createdAt ?? Date.now(),
      });
      this.controller = new BattleRoomController({
        state,
        store: this.store,
        players: payload.players,
      });
    } catch (error) {
      console.error('Failed to initialize battle room.', error);
      return json({ error: 'invalid_payload' }, 400);
    }
    await this.scheduleAlarm();
    return json({ ok: true });
  }

  private async handleWebSocket(request: Request): Promise<Response> {
    const controller = this.controller;
    if (!controller) return json({ error: 'not_found' }, 404);
    const cookies = parseCookieHeader(request.headers.get('cookie'));
    const sessionToken = cookies[SESSION_COOKIE];
    if (!sessionToken) return json({ error: 'unauthorized' }, 401);
    const tokenHash = await hashSessionToken(sessionToken);
    const session = await this.authStore.getSession(tokenHash, Date.now());
    if (!session) return json({ error: 'unauthorized' }, 401);
    const slot = controller.slotForUserId(session.user.id);
    if (!slot) return json({ error: 'forbidden' }, 403);

    const pair = new WebSocketPair();
    const clientSocket = pair[0];
    const serverSocket = pair[1];
    serverSocket.accept();

    const client: BattleClient = {
      send: (data) => {
        try {
          serverSocket.send(data);
        } catch {
          // Ignore sends on a closing socket.
        }
      },
      close: (code, reason) => {
        try {
          serverSocket.close(code, reason);
        } catch {
          // Ignore sockets that are already closed.
        }
      },
    };
    const entry: ClientEntry = { slot, client };
    this.sockets.set(serverSocket, entry);

    serverSocket.addEventListener('message', (event) => {
      const raw =
        typeof event.data === 'string'
          ? event.data
          : new TextDecoder().decode(event.data as ArrayBuffer);
      this.controller?.receive(slot, raw, Date.now());
      void this.scheduleAlarm();
    });
    const cleanup = (): void => {
      if (this.sockets.get(serverSocket) !== entry) return;
      this.sockets.delete(serverSocket);
      this.controller?.removeClient(slot, client, Date.now());
      void this.scheduleAlarm();
    };
    serverSocket.addEventListener('close', cleanup);
    serverSocket.addEventListener('error', cleanup);

    controller.addClient(slot, client, Date.now());
    await this.scheduleAlarm();
    return new Response(null, { status: 101, webSocket: clientSocket });
  }

  private async scheduleAlarm(): Promise<void> {
    if (!this.controller || this.controller.state.status === 'finished') {
      await this.ctx.storage.deleteAlarm();
      return;
    }
    const next = nextBattleTickAt(this.controller.state);
    if (next === null) {
      await this.ctx.storage.deleteAlarm();
      return;
    }
    await this.ctx.storage.setAlarm(Math.max(Date.now(), next));
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}
