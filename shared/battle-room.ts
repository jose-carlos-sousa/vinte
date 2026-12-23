import {
  buildBattleSnapshot,
  connectPlayerToBattle,
  disconnectPlayerFromBattle,
  forfeitBattle,
  submitBattleAnswer,
  tickBattle,
  type BattleEngineEvent,
  type BattleState,
} from './battle-engine';
import type { BattleClientMessage, BattleServerMessage, BattleSlot } from './battle-types';
import type { BattleStore, PlayerRecord } from './battle-store';

export interface BattleClient {
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export interface BattleRoomControllerOptions {
  state: BattleState;
  store: BattleStore;
  players: { a: PlayerRecord; b: PlayerRecord };
}

function toServerMessage(event: BattleEngineEvent): BattleServerMessage {
  switch (event.type) {
    case 'question_start':
      return { type: 'question_start', payload: event.payload };
    case 'answer_ack':
      return { type: 'answer_ack', payload: event.payload };
    case 'progress':
      return { type: 'progress', payload: event.payload };
    case 'presence':
      return { type: 'presence', payload: event.payload };
    case 'battle_end':
      return { type: 'battle_end', payload: event.payload };
    case 'error':
      return { type: 'error', payload: event.payload };
  }
}

function isSlotTargeted(event: BattleEngineEvent): event is Extract<BattleEngineEvent, { slot: BattleSlot }> {
  return (
    event.type === 'question_start' ||
    event.type === 'answer_ack' ||
    event.type === 'battle_end' ||
    event.type === 'error'
  );
}

export class BattleRoomController {
  readonly state: BattleState;
  private readonly store: BattleStore;
  private readonly players: { a: PlayerRecord; b: PlayerRecord };
  private readonly clients = new Map<BattleSlot, BattleClient>();
  private persisted = false;

  constructor(options: BattleRoomControllerOptions) {
    this.state = options.state;
    this.store = options.store;
    this.players = options.players;
  }

  slotForUserId(userId: string): BattleSlot | null {
    if (this.players.a.id === userId) return 'a';
    if (this.players.b.id === userId) return 'b';
    return null;
  }

  addClient(slot: BattleSlot, client: BattleClient, now: number): void {
    const previous = this.clients.get(slot);
    this.clients.set(slot, client);
    if (previous && previous !== client) {
      previous.close(4000, 'Sessão substituída.');
    }
    if (this.state.status === 'finished') {
      this.sendSnapshot(slot, now);
      return;
    }
    const events = connectPlayerToBattle(this.state, slot, now);
    this.dispatch(events);
    this.sendSnapshot(slot, now);
    this.persistIfFinished();
  }

  removeClient(slot: BattleSlot, client: BattleClient, now: number): void {
    if (this.clients.get(slot) !== client) return;
    this.clients.delete(slot);
    if (this.state.status === 'finished') return;
    const events = disconnectPlayerFromBattle(this.state, slot, now);
    this.dispatch(events);
  }

  receive(slot: BattleSlot, raw: string, now: number): void {
    let message: BattleClientMessage;
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== 'object' || typeof (parsed as { type?: unknown }).type !== 'string') {
        throw new Error('invalid');
      }
      message = parsed as BattleClientMessage;
    } catch {
      this.sendTo(slot, {
        type: 'error',
        payload: { code: 'invalid_message', message: 'Mensagem inválida.' },
      });
      return;
    }

    if (message.type === 'ping') return;
    let events: BattleEngineEvent[] = [];
    if (message.type === 'forfeit') {
      events = forfeitBattle(this.state, slot, now);
    } else if (message.type === 'submit') {
      events = submitBattleAnswer(this.state, slot, message, now);
    } else {
      this.sendTo(slot, {
        type: 'error',
        payload: { code: 'unknown_message', message: 'Ação desconhecida.' },
      });
      return;
    }
    this.dispatch(events);
    this.persistIfFinished();
  }

  tick(now: number): void {
    if (this.state.status === 'finished') return;
    const events = tickBattle(this.state, now);
    if (events.length > 0) {
      this.dispatch(events);
      this.persistIfFinished();
    }
  }

  private dispatch(events: readonly BattleEngineEvent[]): void {
    for (const event of events) {
      const message = toServerMessage(event);
      if (isSlotTargeted(event)) {
        this.sendTo(event.slot, message);
      } else {
        for (const client of this.clients.values()) {
          this.safeSend(client, message);
        }
      }
    }
  }

  private sendSnapshot(slot: BattleSlot, now: number): void {
    const snapshot = buildBattleSnapshot(this.state, slot, now);
    this.sendTo(slot, { type: 'state', snapshot });
  }

  private sendTo(slot: BattleSlot, message: BattleServerMessage): void {
    const client = this.clients.get(slot);
    if (client) this.safeSend(client, message);
  }

  private safeSend(client: BattleClient, message: BattleServerMessage): void {
    try {
      client.send(JSON.stringify(message));
    } catch {
      // A dead socket is cleaned up by its close/error handler.
    }
  }

  private persistIfFinished(): void {
    if (this.persisted || this.state.status !== 'finished') return;
    const record = this.state.finishedRecord;
    if (!record) return;
    this.persisted = true;
    const updates = this.state.ratingUpdates;
    void this.store.finishBattle(record, updates).catch((error: unknown) => {
      console.error('Failed to persist finished battle.', error);
    });
  }
}
