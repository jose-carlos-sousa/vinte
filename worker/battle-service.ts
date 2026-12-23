import { buildBattleMe } from '../shared/battle-store';
import {
  BattleHttpError,
  battleResultForSlot,
  type BattleApi,
  type BattleMeResponse,
  type BattlePrivateInviteResponse,
  type BattleQueueResponse,
  type BattleResultResponse,
} from '../shared/battle-types';
import { D1BattleStore } from './d1-battle-store';
import type { Env } from './env';

export class WorkerBattleApi implements BattleApi {
  private readonly store: D1BattleStore;

  constructor(private readonly env: Env) {
    this.store = new D1BattleStore(env.DB);
  }

  async getMe(userId: string): Promise<BattleMeResponse> {
    const now = Date.now();
    const player = await this.store.findOrCreatePlayer(userId, now);
    const battles = await this.store.listPlayerBattles(userId, 10);
    return buildBattleMe(player, battles);
  }

  async getQueue(userId: string): Promise<BattleQueueResponse> {
    return this.queueRequest('GET', userId);
  }

  async joinQueue(userId: string): Promise<BattleQueueResponse> {
    return this.queueRequest('POST', userId);
  }

  async leaveQueue(userId: string): Promise<BattleQueueResponse> {
    return this.queueRequest('DELETE', userId);
  }

  async getBattle(userId: string, battleId: string): Promise<BattleResultResponse | null> {
    const lookup = await this.store.getFinishedBattleForPlayer(userId, battleId);
    if (!lookup) return null;
    return battleResultForSlot(lookup.record, lookup.slot);
  }

  createPrivateInvite(userId: string): Promise<BattlePrivateInviteResponse> {
    return this.matchmakerRequest<BattlePrivateInviteResponse>('https://matchmaker/private', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userId }),
    });
  }

  getPrivateInvite(userId: string, code: string): Promise<BattlePrivateInviteResponse> {
    return this.matchmakerRequest<BattlePrivateInviteResponse>(
      `https://matchmaker/private/${encodeURIComponent(code)}?userId=${encodeURIComponent(userId)}`,
    );
  }

  joinPrivateInvite(userId: string, code: string): Promise<BattlePrivateInviteResponse> {
    return this.matchmakerRequest<BattlePrivateInviteResponse>(
      `https://matchmaker/private/${encodeURIComponent(code)}/join`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ userId }),
      },
    );
  }

  cancelPrivateInvite(userId: string, code: string): Promise<{ ok: boolean }> {
    return this.matchmakerRequest<{ ok: boolean }>(
      `https://matchmaker/private/${encodeURIComponent(code)}?userId=${encodeURIComponent(userId)}`,
      { method: 'DELETE' },
    );
  }

  private async matchmakerRequest<T>(url: string, init?: RequestInit): Promise<T> {
    const stub = this.env.MATCHMAKER.get(this.env.MATCHMAKER.idFromName('global'));
    const response = await stub.fetch(url, init);
    if (!response.ok) {
      let message = `Matchmaker request failed (${response.status}).`;
      let code = 'matchmaker_error';
      try {
        const body = (await response.json()) as { message?: string; error?: string };
        if (body.message) message = body.message;
        if (body.error) code = body.error;
      } catch {
        // Keep generic failure details.
      }
      throw new BattleHttpError(response.status, code, message);
    }
    return (await response.json()) as T;
  }

  private async queueRequest(
    method: 'GET' | 'POST' | 'DELETE',
    userId: string,
  ): Promise<BattleQueueResponse> {
    const url =
      method === 'POST'
        ? 'https://matchmaker/queue'
        : `https://matchmaker/queue?userId=${encodeURIComponent(userId)}`;
    return this.matchmakerRequest<BattleQueueResponse>(url, {
      method,
      headers: method === 'POST' ? { 'content-type': 'application/json' } : undefined,
      body: method === 'POST' ? JSON.stringify({ userId }) : undefined,
    });
  }
}
