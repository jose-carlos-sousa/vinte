import {
  normalizeEmail,
  type AccountUser,
  type AuthStore,
  type SessionLookup,
} from '../shared/auth';
import { randomId } from '../shared/battle-crypto';

interface UserAccountRow {
  id: string;
  email: string;
  email_verified: number;
  password_hash: string | null;
  password_salt: string | null;
  google_sub: string | null;
  display_name: string;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

function rowToAccountUser(row: UserAccountRow): AccountUser {
  return {
    id: row.id,
    email: row.email,
    emailVerified: row.email_verified === 1,
    passwordHash: row.password_hash ?? undefined,
    passwordSalt: row.password_salt ?? undefined,
    googleSub: row.google_sub ?? undefined,
    displayName: row.display_name,
    avatarUrl: row.avatar_url ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class D1AuthStore implements AuthStore {
  constructor(private readonly db: D1Database) {}

  async findUserById(id: string): Promise<AccountUser | null> {
    const row = await this.db
      .prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
      .bind(id)
      .first<UserAccountRow>();
    return row ? rowToAccountUser(row) : null;
  }

  async findUserByEmail(email: string): Promise<AccountUser | null> {
    const row = await this.db
      .prepare('SELECT * FROM users WHERE email = ? LIMIT 1')
      .bind(normalizeEmail(email))
      .first<UserAccountRow>();
    return row ? rowToAccountUser(row) : null;
  }

  async findUserByGoogleSub(sub: string): Promise<AccountUser | null> {
    const row = await this.db
      .prepare('SELECT * FROM users WHERE google_sub = ? LIMIT 1')
      .bind(sub)
      .first<UserAccountRow>();
    return row ? rowToAccountUser(row) : null;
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
    const id = randomId('u');
    const iso = new Date(input.now).toISOString();
    const email = normalizeEmail(input.email);
    const displayName = input.displayName.trim() || email.split('@')[0] || 'Estudante';
    await this.db
      .prepare(
        `INSERT INTO users
          (id, email, email_verified, password_hash, password_salt, google_sub, display_name, avatar_url, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        email,
        input.emailVerified ? 1 : 0,
        input.passwordHash ?? null,
        input.passwordSalt ?? null,
        input.googleSub ?? null,
        displayName,
        input.avatarUrl ?? null,
        iso,
        iso,
      )
      .run();
    return {
      id,
      email,
      emailVerified: input.emailVerified,
      passwordHash: input.passwordHash,
      passwordSalt: input.passwordSalt,
      googleSub: input.googleSub,
      displayName,
      avatarUrl: input.avatarUrl,
      createdAt: iso,
      updatedAt: iso,
    };
  }

  async updateUser(user: AccountUser): Promise<void> {
    const updatedAt = new Date().toISOString();
    await this.db
      .prepare(
        `UPDATE users
         SET email = ?, email_verified = ?, password_hash = ?, password_salt = ?, google_sub = ?,
             display_name = ?, avatar_url = ?, updated_at = ?
         WHERE id = ?`,
      )
      .bind(
        normalizeEmail(user.email),
        user.emailVerified ? 1 : 0,
        user.passwordHash ?? null,
        user.passwordSalt ?? null,
        user.googleSub ?? null,
        user.displayName,
        user.avatarUrl ?? null,
        updatedAt,
        user.id,
      )
      .run();
  }

  async createSession(input: {
    tokenHash: string;
    userId: string;
    createdAt: number;
    expiresAt: number;
  }): Promise<void> {
    await this.db
      .prepare(
        'INSERT OR REPLACE INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
      )
      .bind(input.tokenHash, input.userId, input.createdAt, input.expiresAt)
      .run();
  }

  async getSession(tokenHash: string, now: number): Promise<SessionLookup | null> {
    const session = await this.db
      .prepare('SELECT user_id, expires_at FROM sessions WHERE token_hash = ? LIMIT 1')
      .bind(tokenHash)
      .first<{ user_id: string; expires_at: number }>();
    if (!session) return null;
    if (session.expires_at <= now) {
      await this.deleteSession(tokenHash);
      return null;
    }
    const user = await this.findUserById(session.user_id);
    if (!user) return null;
    return { user, expiresAt: session.expires_at };
  }

  async deleteSession(tokenHash: string): Promise<void> {
    await this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
  }
}
