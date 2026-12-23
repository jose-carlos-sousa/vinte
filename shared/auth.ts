import { hashToken, randomHex, randomId } from './battle-crypto';

export interface PublicUser {
  id: string;
  email: string;
  displayName: string;
  avatarUrl?: string;
  createdAt: string;
}

export interface AccountUser extends PublicUser {
  emailVerified: boolean;
  passwordHash?: string;
  passwordSalt?: string;
  googleSub?: string;
  updatedAt: string;
}

export interface SessionLookup {
  user: AccountUser;
  expiresAt: number;
}

export interface AuthStore {
  findUserById(id: string): Promise<AccountUser | null>;
  findUserByEmail(email: string): Promise<AccountUser | null>;
  findUserByGoogleSub(sub: string): Promise<AccountUser | null>;
  createUser(input: {
    email: string;
    displayName: string;
    emailVerified: boolean;
    passwordHash?: string;
    passwordSalt?: string;
    googleSub?: string;
    avatarUrl?: string;
    now: number;
  }): Promise<AccountUser>;
  updateUser(user: AccountUser): Promise<void>;
  createSession(input: {
    tokenHash: string;
    userId: string;
    createdAt: number;
    expiresAt: number;
  }): Promise<void>;
  getSession(tokenHash: string, now: number): Promise<SessionLookup | null>;
  deleteSession(tokenHash: string): Promise<void>;
}

export interface AuthConfig {
  googleClientId?: string;
  googleClientSecret?: string;
  appOrigin?: string;
}

export const SESSION_COOKIE = 'vinte_session';
export const OAUTH_STATE_COOKIE = 'vinte_oauth_state';
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
export const OAUTH_STATE_TTL_SECONDS = 10 * 60;
export const PASSWORD_ITERATIONS = 120_000;

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidEmail(value: string): boolean {
  const email = normalizeEmail(value);
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function validatePassword(value: string): string | null {
  if (value.length < 8) return 'A palavra-passe precisa de pelo menos 8 caracteres.';
  if (value.length > 128) return 'A palavra-passe é demasiado longa.';
  return null;
}

function toHex(bytes: Uint8Array): string {
  let output = '';
  for (const byte of bytes) output += byte.toString(16).padStart(2, '0');
  return output;
}

function fromHex(hex: string): Uint8Array {
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length % 2 !== 0) return new Uint8Array();
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) {
    diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return diff === 0;
}

export async function hashPassword(
  password: string,
  saltHex?: string,
): Promise<{ salt: string; hash: string }> {
  const salt = saltHex ?? randomHex(16);
  const saltBytes = new Uint8Array(fromHex(salt));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: PASSWORD_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  );
  return { salt, hash: toHex(new Uint8Array(bits)) };
}

export async function verifyPassword(
  password: string,
  saltHex: string,
  expectedHash: string,
): Promise<boolean> {
  if (!saltHex || !expectedHash) return false;
  const { hash } = await hashPassword(password, saltHex);
  return constantTimeEqual(hash, expectedHash);
}

export function createSessionToken(): string {
  return randomHex(32);
}

export function hashSessionToken(token: string): Promise<string> {
  return hashToken(token);
}

export function parseCookieHeader(header: string | null | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;
    const name = part.slice(0, separator).trim();
    const rawValue = part.slice(separator + 1).trim();
    if (!name) continue;
    try {
      cookies[name] = decodeURIComponent(rawValue);
    } catch {
      cookies[name] = rawValue;
    }
  }
  return cookies;
}

export function publicUser(user: AccountUser): PublicUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    createdAt: user.createdAt,
  };
}

function cloneAccount(user: AccountUser): AccountUser {
  return { ...user };
}

export class MemoryAuthStore implements AuthStore {
  private readonly usersById = new Map<string, AccountUser>();
  private readonly userIdByEmail = new Map<string, string>();
  private readonly userIdByGoogleSub = new Map<string, string>();
  private readonly sessions = new Map<
    string,
    { userId: string; createdAt: number; expiresAt: number }
  >();

  async findUserById(id: string): Promise<AccountUser | null> {
    const user = this.usersById.get(id);
    return user ? cloneAccount(user) : null;
  }

  async findUserByEmail(email: string): Promise<AccountUser | null> {
    const id = this.userIdByEmail.get(normalizeEmail(email));
    return id ? this.findUserById(id) : null;
  }

  async findUserByGoogleSub(sub: string): Promise<AccountUser | null> {
    const id = this.userIdByGoogleSub.get(sub);
    return id ? this.findUserById(id) : null;
  }

  async createUser(input: {
    email: string;
    displayName: string;
    emailVerified: boolean;
    passwordHash?: string;
    passwordSalt?: string;
    googleSub?: string;
    avatarUrl?: string;
    now: number;
  }): Promise<AccountUser> {
    const email = normalizeEmail(input.email);
    if (this.userIdByEmail.has(email)) throw new Error('EMAIL_TAKEN');
    const iso = new Date(input.now).toISOString();
    const user: AccountUser = {
      id: randomId('u'),
      email,
      displayName: input.displayName.trim() || email.split('@')[0] || 'Estudante',
      emailVerified: input.emailVerified,
      passwordHash: input.passwordHash,
      passwordSalt: input.passwordSalt,
      googleSub: input.googleSub,
      avatarUrl: input.avatarUrl,
      createdAt: iso,
      updatedAt: iso,
    };
    this.usersById.set(user.id, user);
    this.userIdByEmail.set(email, user.id);
    if (user.googleSub) this.userIdByGoogleSub.set(user.googleSub, user.id);
    return cloneAccount(user);
  }

  async updateUser(user: AccountUser): Promise<void> {
    const email = normalizeEmail(user.email);
    const existing = this.usersById.get(user.id);
    if (existing) {
      if (existing.email !== email) this.userIdByEmail.delete(existing.email);
      if (existing.googleSub) this.userIdByGoogleSub.delete(existing.googleSub);
    }
    const stored: AccountUser = {
      ...user,
      email,
      updatedAt: new Date().toISOString(),
    };
    this.usersById.set(stored.id, stored);
    this.userIdByEmail.set(email, stored.id);
    if (stored.googleSub) this.userIdByGoogleSub.set(stored.googleSub, stored.id);
  }

  async createSession(input: {
    tokenHash: string;
    userId: string;
    createdAt: number;
    expiresAt: number;
  }): Promise<void> {
    this.sessions.set(input.tokenHash, {
      userId: input.userId,
      createdAt: input.createdAt,
      expiresAt: input.expiresAt,
    });
  }

  async getSession(tokenHash: string, now: number): Promise<SessionLookup | null> {
    const session = this.sessions.get(tokenHash);
    if (!session) return null;
    if (session.expiresAt <= now) {
      this.sessions.delete(tokenHash);
      return null;
    }
    const user = this.usersById.get(session.userId);
    if (!user) return null;
    return { user: cloneAccount(user), expiresAt: session.expiresAt };
  }

  async deleteSession(tokenHash: string): Promise<void> {
    this.sessions.delete(tokenHash);
  }
}
