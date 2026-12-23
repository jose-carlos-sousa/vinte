import type {
  BattleMeResponse,
  BattlePrivateInviteResponse,
  BattleQueueResponse,
  BattleResultResponse,
} from '../../shared/battle-types';

async function battleRequest<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  const response = await fetch(url, { ...init, headers, credentials: 'same-origin' });
  if (!response.ok) {
    let message = `Pedido falhou (${response.status})`;
    try {
      const body = (await response.json()) as { message?: string };
      if (body.message) message = body.message;
    } catch {
      // Keep the generic status message.
    }
    const error = new Error(message);
    (error as Error & { status?: number }).status = response.status;
    throw error;
  }
  return (await response.json()) as T;
}

export function fetchBattleMe(): Promise<BattleMeResponse> {
  return battleRequest<BattleMeResponse>('/api/battles/me');
}

export function fetchBattleQueue(): Promise<BattleQueueResponse> {
  return battleRequest<BattleQueueResponse>('/api/battles/queue');
}

export function joinBattleQueue(): Promise<BattleQueueResponse> {
  return battleRequest<BattleQueueResponse>('/api/battles/queue', { method: 'POST' });
}

export function leaveBattleQueue(): Promise<BattleQueueResponse> {
  return battleRequest<BattleQueueResponse>('/api/battles/queue', { method: 'DELETE' });
}

export function fetchBattleResult(battleId: string): Promise<BattleResultResponse> {
  return battleRequest<BattleResultResponse>(`/api/battles/${encodeURIComponent(battleId)}`);
}

export function createPrivateInvite(): Promise<BattlePrivateInviteResponse> {
  return battleRequest<BattlePrivateInviteResponse>('/api/battles/private', { method: 'POST' });
}

export function fetchPrivateInvite(code: string): Promise<BattlePrivateInviteResponse> {
  return battleRequest<BattlePrivateInviteResponse>(
    `/api/battles/private/${encodeURIComponent(code)}`,
  );
}

export function joinPrivateInvite(code: string): Promise<BattlePrivateInviteResponse> {
  return battleRequest<BattlePrivateInviteResponse>(
    `/api/battles/private/${encodeURIComponent(code)}/join`,
    { method: 'POST' },
  );
}

export function cancelPrivateInvite(code: string): Promise<{ ok: boolean }> {
  return battleRequest<{ ok: boolean }>(`/api/battles/private/${encodeURIComponent(code)}`, {
    method: 'DELETE',
  });
}

export function battleWebSocketUrl(battleId: string): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/api/battles/${encodeURIComponent(battleId)}/ws`;
}
