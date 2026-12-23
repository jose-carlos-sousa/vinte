import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { ContentRepository } from './repository';
import {
  hashPassword,
  hashSessionToken,
  isValidEmail,
  normalizeEmail,
  OAUTH_STATE_COOKIE,
  OAUTH_STATE_TTL_SECONDS,
  publicUser,
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  validatePassword,
  verifyPassword,
  type AccountUser,
  type AuthConfig,
  type AuthStore,
} from './auth';
import { randomHex } from './battle-crypto';
import {
  buildQuestionSearchIndex,
  searchQuestionIndex,
  type QuestionSearchFilters,
} from './question-search';
import type { QuestionKind } from './types';
import {
  BattleHttpError,
  type BattleApi,
} from './battle-types';

export interface ApiEnv {
  Variables: {
    requestId: string;
  };
}

export interface AuthDependencies {
  store: AuthStore;
  config: AuthConfig;
}

export interface ApiDependencies {
  battleApi?: BattleApi;
  auth?: AuthDependencies;
}

function resolveAppOrigin(c: Context, auth: AuthDependencies | undefined): string {
  const configured = auth?.config.appOrigin?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  return new URL(c.req.url).origin;
}

function sessionCookieOptions(appOrigin: string) {
  return {
    httpOnly: true,
    sameSite: 'Lax' as const,
    secure: appOrigin.startsWith('https://'),
    path: '/',
  };
}

async function issueSession(
  auth: AuthDependencies,
  userId: string,
): Promise<string> {
  const token = randomHex(32);
  const tokenHash = await hashSessionToken(token);
  const now = Date.now();
  await auth.store.createSession({
    tokenHash,
    userId,
    createdAt: now,
    expiresAt: now + SESSION_TTL_SECONDS * 1000,
  });
  return token;
}

async function currentAccount(
  c: Context,
  auth: AuthDependencies | undefined,
): Promise<AccountUser | null> {
  if (!auth) return null;
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) return null;
  const tokenHash = await hashSessionToken(token);
  const session = await auth.store.getSession(tokenHash, Date.now());
  return session?.user ?? null;
}

function googleConfigured(auth: AuthDependencies | undefined): boolean {
  return Boolean(auth?.config.googleClientId && auth.config.googleClientSecret);
}

async function readJsonBody(c: Context): Promise<Record<string, unknown> | null> {
  try {
    const parsed = (await c.req.json()) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function createApi(
  repository: ContentRepository,
  battleApi?: BattleApi,
  auth?: AuthDependencies,
) {
  const app = new Hono<ApiEnv>();

  app.use('/api/*', async (c, next) => {
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  });

  app.get('/api/health', (c) =>
    c.json({
      status: 'ok',
      service: 'vinte-api',
      time: new Date().toISOString(),
    }),
  );

  app.get('/api/exams', async (c) => {
    const exams = await repository.listExams();
    c.header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    return c.json({ exams });
  });

  app.get('/api/exams/:id/pack', async (c) => {
    const id = c.req.param('id');
    const pack = await repository.getExam(id);
    if (!pack) {
      return c.json({ error: 'not_found', message: `Exam pack "${id}" was not found.` }, 404);
    }
    c.header('Cache-Control', 'public, max-age=300, stale-while-revalidate=3600');
    return c.json(pack);
  });

  app.get('/api/quick', async (c) => {
    const items = await repository.listQuickItems();
    c.header('Cache-Control', 'public, max-age=120, stale-while-revalidate=600');
    return c.json({ items });
  });

  app.get('/api/questions', async (c) => {
    const packs = await repository.listExamPacks();
    const index = buildQuestionSearchIndex(packs);
    const query = c.req.query('q') ?? '';
    const topic = c.req.query('topic')?.trim() || undefined;
    const examId = c.req.query('exam')?.trim() || undefined;
    const yearRaw = c.req.query('year')?.trim();
    const year = yearRaw && /^\d{4}$/.test(yearRaw) ? Number(yearRaw) : undefined;
    const kindRaw = c.req.query('kind')?.trim();
    const kindValues: QuestionKind[] = ['multiple-choice', 'multi-selection', 'short-answer', 'constructed'];
    const kind = kindValues.find((value) => value === kindRaw);
    const limitRaw = Number(c.req.query('limit'));
    const offsetRaw = Number(c.req.query('offset'));
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(50, Math.floor(limitRaw)) : 20;
    const offset = Number.isFinite(offsetRaw) && offsetRaw > 0 ? Math.floor(offsetRaw) : 0;
    const filters: QuestionSearchFilters = {
      topic,
      year,
      kind,
      examId,
      quickOnly: c.req.query('quick') === '1' || c.req.query('quick') === 'true',
    };
    c.header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    return c.json(searchQuestionIndex(index, query, filters, { limit, offset }));
  });

  app.get('/api/auth/config', (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json({ googleEnabled: googleConfigured(auth) });
  });

  app.get('/api/auth/me', async (c) => {
    if (!auth) {
      c.header('Cache-Control', 'no-store');
      return c.json({ user: null });
    }
    const user = await currentAccount(c, auth);
    c.header('Cache-Control', 'no-store');
    return c.json({ user: user ? publicUser(user) : null });
  });

  app.post('/api/auth/register', async (c) => {
    if (!auth) {
      return c.json({ error: 'auth_unavailable', message: 'As contas não estão disponíveis.' }, 503);
    }
    const body = await readJsonBody(c);
    if (!body) return c.json({ error: 'invalid_body', message: 'Dados inválidos.' }, 400);
    const email = typeof body.email === 'string' ? normalizeEmail(body.email) : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const displayNameInput = typeof body.displayName === 'string' ? body.displayName.trim() : '';
    if (!isValidEmail(email)) {
      return c.json({ error: 'invalid_email', message: 'Introduz um email válido.' }, 400);
    }
    const passwordError = validatePassword(password);
    if (passwordError) {
      return c.json({ error: 'weak_password', message: passwordError }, 400);
    }
    if (displayNameInput.length > 60) {
      return c.json({ error: 'invalid_name', message: 'O nome é demasiado longo.' }, 400);
    }
    const existing = await auth.store.findUserByEmail(email);
    if (existing) {
      return c.json({ error: 'email_taken', message: 'Já existe uma conta com este email.' }, 409);
    }
    const { hash, salt } = await hashPassword(password);
    let user: AccountUser;
    try {
      user = await auth.store.createUser({
        email,
        displayName: displayNameInput || email.split('@')[0] || 'Estudante',
        emailVerified: false,
        passwordHash: hash,
        passwordSalt: salt,
        now: Date.now(),
      });
    } catch (error) {
      if (error instanceof Error && error.message === 'EMAIL_TAKEN') {
        return c.json({ error: 'email_taken', message: 'Já existe uma conta com este email.' }, 409);
      }
      throw error;
    }
    const token = await issueSession(auth, user.id);
    const appOrigin = resolveAppOrigin(c, auth);
    setCookie(c, SESSION_COOKIE, token, {
      ...sessionCookieOptions(appOrigin),
      maxAge: SESSION_TTL_SECONDS,
    });
    c.header('Cache-Control', 'no-store');
    return c.json({ user: publicUser(user) }, 201);
  });

  app.post('/api/auth/login', async (c) => {
    if (!auth) {
      return c.json({ error: 'auth_unavailable', message: 'As contas não estão disponíveis.' }, 503);
    }
    const body = await readJsonBody(c);
    if (!body) return c.json({ error: 'invalid_body', message: 'Dados inválidos.' }, 400);
    const email = typeof body.email === 'string' ? normalizeEmail(body.email) : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!email || !password) {
      return c.json({ error: 'missing_credentials', message: 'Preenche o email e a palavra-passe.' }, 400);
    }
    const user = await auth.store.findUserByEmail(email);
    const valid =
      user && user.passwordHash && user.passwordSalt
        ? await verifyPassword(password, user.passwordSalt, user.passwordHash)
        : false;
    if (!user || !valid) {
      return c.json({ error: 'invalid_credentials', message: 'Email ou palavra-passe incorretos.' }, 401);
    }
    const token = await issueSession(auth, user.id);
    const appOrigin = resolveAppOrigin(c, auth);
    setCookie(c, SESSION_COOKIE, token, {
      ...sessionCookieOptions(appOrigin),
      maxAge: SESSION_TTL_SECONDS,
    });
    c.header('Cache-Control', 'no-store');
    return c.json({ user: publicUser(user) });
  });

  app.post('/api/auth/logout', async (c) => {
    if (auth) {
      const token = getCookie(c, SESSION_COOKIE);
      if (token) {
        const tokenHash = await hashSessionToken(token);
        await auth.store.deleteSession(tokenHash);
      }
    }
    deleteCookie(c, SESSION_COOKIE, { path: '/' });
    c.header('Cache-Control', 'no-store');
    return c.json({ ok: true });
  });

  app.get('/api/auth/google/start', (c) => {
    if (!auth || !googleConfigured(auth)) {
      return c.json(
        { error: 'google_not_configured', message: 'O login com Google não está configurado.' },
        503,
      );
    }
    const appOrigin = resolveAppOrigin(c, auth);
    const state = randomHex(16);
    setCookie(c, OAUTH_STATE_COOKIE, state, {
      ...sessionCookieOptions(appOrigin),
      maxAge: OAUTH_STATE_TTL_SECONDS,
    });
    const redirectUri = `${appOrigin}/api/auth/google/callback`;
    const params = new URLSearchParams({
      client_id: auth.config.googleClientId ?? '',
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      prompt: 'select_account',
      access_type: 'online',
    });
    return c.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`, 302);
  });

  app.get('/api/auth/google/callback', async (c) => {
    const appOrigin = resolveAppOrigin(c, auth);
    const fail = (reason: string) => {
      deleteCookie(c, OAUTH_STATE_COOKIE, { path: '/' });
      return c.redirect(
        `${appOrigin}/battles?auth=error&reason=${encodeURIComponent(reason)}`,
        302,
      );
    };
    if (!auth || !googleConfigured(auth)) return fail('not_configured');
    const cookieState = getCookie(c, OAUTH_STATE_COOKIE);
    const queryState = c.req.query('state');
    if (!cookieState || !queryState || cookieState !== queryState) return fail('state');
    if (c.req.query('error')) return fail('cancelled');
    const code = c.req.query('code');
    if (!code) return fail('missing_code');

    const redirectUri = `${appOrigin}/api/auth/google/callback`;
    try {
      const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: auth.config.googleClientId ?? '',
          client_secret: auth.config.googleClientSecret ?? '',
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }).toString(),
      });
      if (!tokenResponse.ok) return fail('token_exchange');
      const tokenData = (await tokenResponse.json()) as { access_token?: string };
      if (!tokenData.access_token) return fail('token_exchange');

      const infoResponse = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      if (!infoResponse.ok) return fail('userinfo');
      const info = (await infoResponse.json()) as {
        sub?: string;
        email?: string;
        email_verified?: boolean;
        name?: string;
        picture?: string;
      };
      if (!info.sub || !info.email) return fail('profile');
      if (info.email_verified !== true) return fail('email_unverified');
      const email = normalizeEmail(info.email);
      const now = Date.now();

      let user = await auth.store.findUserByGoogleSub(info.sub);
      if (!user) {
        const byEmail = await auth.store.findUserByEmail(email);
        if (byEmail) {
          if (byEmail.googleSub && byEmail.googleSub !== info.sub) return fail('account_conflict');
          user = {
            ...byEmail,
            googleSub: info.sub,
            emailVerified: true,
            avatarUrl: info.picture ?? byEmail.avatarUrl,
            displayName: byEmail.displayName || info.name || email.split('@')[0] || 'Estudante',
          };
          await auth.store.updateUser(user);
        } else {
          user = await auth.store.createUser({
            email,
            displayName: info.name ?? email.split('@')[0] ?? 'Estudante',
            emailVerified: true,
            googleSub: info.sub,
            avatarUrl: info.picture,
            now,
          });
        }
      }

      const sessionToken = await issueSession(auth, user.id);
      setCookie(c, SESSION_COOKIE, sessionToken, {
        ...sessionCookieOptions(appOrigin),
        maxAge: SESSION_TTL_SECONDS,
      });
      deleteCookie(c, OAUTH_STATE_COOKIE, { path: '/' });
      return c.redirect(`${appOrigin}/battles?auth=ok`, 302);
    } catch (error) {
      console.error('Google login failed.', error);
      return fail('google_unreachable');
    }
  });

  app.get('/api/battles/me', async (c) => {
    if (!battleApi) {
      return c.json({ error: 'battles_unavailable', message: 'Battles are not enabled.' }, 503);
    }
    const account = await currentAccount(c, auth);
    if (!account) {
      return c.json({ error: 'unauthorized', message: 'Inicia sessão para jogar batalhas.' }, 401);
    }
    c.header('Cache-Control', 'no-store');
    return c.json(await battleApi.getMe(account.id));
  });

  app.get('/api/battles/queue', async (c) => {
    if (!battleApi) {
      return c.json({ error: 'battles_unavailable', message: 'Battles are not enabled.' }, 503);
    }
    const account = await currentAccount(c, auth);
    if (!account) {
      return c.json({ error: 'unauthorized', message: 'Inicia sessão para jogar batalhas.' }, 401);
    }
    c.header('Cache-Control', 'no-store');
    return c.json(await battleApi.getQueue(account.id));
  });

  app.post('/api/battles/queue', async (c) => {
    if (!battleApi) {
      return c.json({ error: 'battles_unavailable', message: 'Battles are not enabled.' }, 503);
    }
    const account = await currentAccount(c, auth);
    if (!account) {
      return c.json({ error: 'unauthorized', message: 'Inicia sessão para jogar batalhas.' }, 401);
    }
    c.header('Cache-Control', 'no-store');
    return c.json(await battleApi.joinQueue(account.id));
  });

  app.delete('/api/battles/queue', async (c) => {
    if (!battleApi) {
      return c.json({ error: 'battles_unavailable', message: 'Battles are not enabled.' }, 503);
    }
    const account = await currentAccount(c, auth);
    if (!account) {
      return c.json({ error: 'unauthorized', message: 'Inicia sessão para jogar batalhas.' }, 401);
    }
    c.header('Cache-Control', 'no-store');
    return c.json(await battleApi.leaveQueue(account.id));
  });

  app.post('/api/battles/private', async (c) => {
    if (!battleApi) {
      return c.json({ error: 'battles_unavailable', message: 'Battles are not enabled.' }, 503);
    }
    const account = await currentAccount(c, auth);
    if (!account) {
      return c.json({ error: 'unauthorized', message: 'Inicia sessão para jogar batalhas.' }, 401);
    }
    c.header('Cache-Control', 'no-store');
    return c.json(await battleApi.createPrivateInvite(account.id), 201);
  });

  app.get('/api/battles/private/:code', async (c) => {
    if (!battleApi) {
      return c.json({ error: 'battles_unavailable', message: 'Battles are not enabled.' }, 503);
    }
    const account = await currentAccount(c, auth);
    if (!account) {
      return c.json({ error: 'unauthorized', message: 'Inicia sessão para jogar batalhas.' }, 401);
    }
    c.header('Cache-Control', 'no-store');
    return c.json(await battleApi.getPrivateInvite(account.id, c.req.param('code')));
  });

  app.post('/api/battles/private/:code/join', async (c) => {
    if (!battleApi) {
      return c.json({ error: 'battles_unavailable', message: 'Battles are not enabled.' }, 503);
    }
    const account = await currentAccount(c, auth);
    if (!account) {
      return c.json({ error: 'unauthorized', message: 'Inicia sessão para jogar batalhas.' }, 401);
    }
    c.header('Cache-Control', 'no-store');
    return c.json(await battleApi.joinPrivateInvite(account.id, c.req.param('code')));
  });

  app.delete('/api/battles/private/:code', async (c) => {
    if (!battleApi) {
      return c.json({ error: 'battles_unavailable', message: 'Battles are not enabled.' }, 503);
    }
    const account = await currentAccount(c, auth);
    if (!account) {
      return c.json({ error: 'unauthorized', message: 'Inicia sessão para jogar batalhas.' }, 401);
    }
    c.header('Cache-Control', 'no-store');
    return c.json(await battleApi.cancelPrivateInvite(account.id, c.req.param('code')));
  });

  app.get('/api/battles/:id', async (c) => {
    if (!battleApi) {
      return c.json({ error: 'battles_unavailable', message: 'Battles are not enabled.' }, 503);
    }
    const account = await currentAccount(c, auth);
    if (!account) {
      return c.json({ error: 'unauthorized', message: 'Inicia sessão para jogar batalhas.' }, 401);
    }
    const battleId = c.req.param('id');
    c.header('Cache-Control', 'no-store');
    const result = await battleApi.getBattle(account.id, battleId);
    if (!result) {
      return c.json({ error: 'not_found', message: 'Batalha não encontrada.' }, 404);
    }
    return c.json(result);
  });

  app.notFound((c) => c.json({ error: 'not_found', message: 'Endpoint not found.' }, 404));
  app.onError((error, c) => {
    if (error instanceof BattleHttpError) {
      return c.json(
        { error: error.code, message: error.message },
        error.status as 400 | 401 | 403 | 404 | 409 | 410 | 429 | 503,
      );
    }
    console.error(error);
    return c.json({ error: 'internal_error', message: 'Unexpected server error.' }, 500);
  });

  return app;
}
