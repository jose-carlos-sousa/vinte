import { describe, expect, it } from 'vitest';
import { createApi } from '../shared/api-app';
import {
  hashPassword,
  isValidEmail,
  MemoryAuthStore,
  validatePassword,
  verifyPassword,
} from '../shared/auth';
import type {
  BattleApi,
  BattleMeResponse,
  BattleQueueResponse,
  BattleResultResponse,
} from '../shared/battle-types';
import type { ContentRepository } from '../shared/repository';
import type { ExamPack, ExamSummary, QuickItem } from '../shared/types';

function fakeRepository(): ContentRepository {
  return {
    async listExams(): Promise<ExamSummary[]> {
      return [];
    },
    async listExamPacks(): Promise<ExamPack[]> {
      return [];
    },
    async getExam(): Promise<ExamPack | null> {
      return null;
    },
    async listQuickItems(): Promise<QuickItem[]> {
      return [];
    },
  };
}

function fakeBattleApi(calls: string[]): BattleApi {
  const profile: BattleMeResponse = {
    player: {
      id: 'ignored',
      rating: 1200,
      provisional: true,
      ratedGames: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      createdAt: new Date(0).toISOString(),
    },
    battles: [],
  };
  return {
    async getMe(userId: string): Promise<BattleMeResponse> {
      calls.push(`me:${userId}`);
      return profile;
    },
    async getQueue(userId: string): Promise<BattleQueueResponse> {
      calls.push(`getQueue:${userId}`);
      return { status: 'idle' };
    },
    async joinQueue(userId: string): Promise<BattleQueueResponse> {
      calls.push(`joinQueue:${userId}`);
      return { status: 'queued', queueSize: 1 };
    },
    async leaveQueue(userId: string): Promise<BattleQueueResponse> {
      calls.push(`leaveQueue:${userId}`);
      return { status: 'idle' };
    },
    async getBattle(userId: string, battleId: string): Promise<BattleResultResponse | null> {
      calls.push(`getBattle:${userId}:${battleId}`);
      return null;
    },
    async createPrivateInvite(userId: string) {
      calls.push(`createPrivate:${userId}`);
      return { status: 'waiting' as const, code: 'ABCDEF12', expiresAt: Date.now() + 60_000 };
    },
    async getPrivateInvite(userId: string, code: string) {
      calls.push(`getPrivate:${userId}:${code}`);
      return { status: 'waiting' as const, code, expiresAt: Date.now() + 60_000 };
    },
    async joinPrivateInvite(userId: string, code: string) {
      calls.push(`joinPrivate:${userId}:${code}`);
      return { status: 'matched' as const, code, battleId: 'b_private', expiresAt: Date.now() + 60_000 };
    },
    async cancelPrivateInvite(userId: string, code: string) {
      calls.push(`cancelPrivate:${userId}:${code}`);
      return { ok: true };
    },
  };
}

function cookieFrom(response: Response, name: string): string {
  const setCookie = response.headers.get('set-cookie') ?? '';
  const match = new RegExp(`${name}=([^;]+)`).exec(setCookie);
  if (!match) throw new Error(`Cookie ${name} was not set.`);
  return `${name}=${match[1]}`;
}

function makeApp(options: { googleClientId?: string; googleClientSecret?: string; appOrigin?: string } = {}) {
  const authStore = new MemoryAuthStore();
  const calls: string[] = [];
  const app = createApi(
    fakeRepository(),
    fakeBattleApi(calls),
    {
      store: authStore,
      config: {
        googleClientId: options.googleClientId,
        googleClientSecret: options.googleClientSecret,
        appOrigin: options.appOrigin ?? 'http://localhost:5173',
      },
    },
  );
  return { app, authStore, calls };
}

function jsonRequest(path: string, method: string, body: unknown, cookie?: string): Request {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    accept: 'application/json',
  };
  if (cookie) headers.cookie = cookie;
  return new Request(`http://localhost:8787${path}`, {
    method,
    headers,
    body: JSON.stringify(body),
  });
}

describe('password hashing and validation', () => {
  it('hashes and verifies passwords without storing plaintext', async () => {
    const { hash, salt } = await hashPassword('correct horse battery');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(salt).toMatch(/^[0-9a-f]{32}$/);
    expect(hash).not.toContain('correct horse');
    expect(await verifyPassword('correct horse battery', salt, hash)).toBe(true);
    expect(await verifyPassword('wrong password', salt, hash)).toBe(false);
  });

  it('validates emails and password strength', () => {
    expect(isValidEmail('Aluno@Exemplo.PT')).toBe(true);
    expect(isValidEmail('not-an-email')).toBe(false);
    expect(validatePassword('short')).toMatch(/8 caracteres/);
    expect(validatePassword('longenough')).toBeNull();
  });
});

describe('email accounts API', () => {
  it('registers, restores the session, logs in and logs out with cookies', async () => {
    const { app, calls } = makeApp();

    const register = await app.request(
      jsonRequest('/api/auth/register', 'POST', {
        email: 'Aluno@Exemplo.pt',
        password: 'segredo123',
        displayName: 'Aluno Teste',
      }),
    );
    expect(register.status).toBe(201);
    const registered = (await register.json()) as { user: { id: string; email: string; displayName: string } };
    expect(registered.user.email).toBe('aluno@exemplo.pt');
    expect(registered.user.displayName).toBe('Aluno Teste');
    const cookie = cookieFrom(register, 'vinte_session');
    const setCookie = register.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).not.toContain('Secure');

    const me = await app.request(
      new Request('http://localhost:8787/api/auth/me', { headers: { cookie } }),
    );
    expect(me.status).toBe(200);
    const meBody = (await me.json()) as { user: { id: string; displayName: string } };
    expect(meBody.user.id).toBe(registered.user.id);
    expect(meBody.user.displayName).toBe('Aluno Teste');

    const duplicate = await app.request(
      jsonRequest('/api/auth/register', 'POST', {
        email: 'aluno@exemplo.pt',
        password: 'outrasegredo',
      }),
    );
    expect(duplicate.status).toBe(409);

    const wrong = await app.request(
      jsonRequest('/api/auth/login', 'POST', { email: 'aluno@exemplo.pt', password: 'errada123' }),
    );
    expect(wrong.status).toBe(401);

    const login = await app.request(
      jsonRequest('/api/auth/login', 'POST', { email: 'aluno@exemplo.pt', password: 'segredo123' }),
    );
    expect(login.status).toBe(200);
    const loginCookie = cookieFrom(login, 'vinte_session');

    const battleMe = await app.request(
      new Request('http://localhost:8787/api/battles/me', { headers: { cookie: loginCookie } }),
    );
    expect(battleMe.status).toBe(200);
    expect(calls).toContain(`me:${registered.user.id}`);

    const logout = await app.request(
      new Request('http://localhost:8787/api/auth/logout', {
        method: 'POST',
        headers: { cookie: loginCookie },
      }),
    );
    expect(logout.status).toBe(200);
    const afterLogout = await app.request(
      new Request('http://localhost:8787/api/auth/me', { headers: { cookie: loginCookie } }),
    );
    const afterBody = (await afterLogout.json()) as { user: unknown };
    expect(afterBody.user).toBeNull();
  });

  it('requires a session for battle endpoints', async () => {
    const { app, calls } = makeApp();
    const unauthorized = await app.request(new Request('http://localhost:8787/api/battles/me'));
    expect(unauthorized.status).toBe(401);
    const joinUnauthorized = await app.request(
      new Request('http://localhost:8787/api/battles/queue', { method: 'POST' }),
    );
    expect(joinUnauthorized.status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it('exposes Google login only when configured and protects OAuth state', async () => {
    const unconfigured = makeApp();
    const config = await unconfigured.app.request(new Request('http://localhost:8787/api/auth/config'));
    expect(await config.json()).toEqual({ googleEnabled: false });
    const startUnavailable = await unconfigured.app.request(
      new Request('http://localhost:8787/api/auth/google/start'),
    );
    expect(startUnavailable.status).toBe(503);

    const configured = makeApp({
      googleClientId: 'client-123',
      googleClientSecret: 'secret-456',
      appOrigin: 'https://vinte.example',
    });
    const enabled = await configured.app.request(
      new Request('http://localhost:8787/api/auth/config'),
    );
    expect(await enabled.json()).toEqual({ googleEnabled: true });

    const start = await configured.app.request(
      new Request('http://localhost:8787/api/auth/google/start'),
    );
    expect(start.status).toBe(302);
    const location = start.headers.get('location') ?? '';
    expect(location).toContain('https://accounts.google.com/o/oauth2/v2/auth?');
    expect(location).toContain('client_id=client-123');
    expect(location).toContain(encodeURIComponent('https://vinte.example/api/auth/google/callback'));
    const stateCookie = cookieFrom(start, 'vinte_oauth_state');
    expect(start.headers.get('set-cookie')).toContain('HttpOnly');
    expect(start.headers.get('set-cookie')).toContain('Secure');

    const mismatch = await configured.app.request(
      new Request('http://localhost:8787/api/auth/google/callback?code=abc&state=wrong', {
        headers: { cookie: stateCookie },
      }),
    );
    expect(mismatch.status).toBe(302);
    expect(mismatch.headers.get('location')).toBe(
      'https://vinte.example/battles?auth=error&reason=state',
    );

    const stateValue = stateCookie.split('=')[1] ?? '';
    const cancelled = await configured.app.request(
      new Request(
        `http://localhost:8787/api/auth/google/callback?error=access_denied&state=${stateValue}`,
        { headers: { cookie: stateCookie } },
      ),
    );
    expect(cancelled.status).toBe(302);
    expect(cancelled.headers.get('location')).toContain('reason=cancelled');
  });
});
