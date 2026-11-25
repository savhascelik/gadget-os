import crypto from 'node:crypto';
import type { Context, Next } from 'hono';
import type { AppDatabase } from '../db/database.js';
import { ensureWallet } from '../services/creditService.js';
import {
  getRoleDisplayName,
  getRolePermissions,
  normalizeUserRole,
} from '../services/rbacService.js';
import type { UserRecord, UserRole } from '../types.js';

export interface AuthVariables {
  user: UserRecord | null;
  rawToken: string | null;
}

export function hashSessionToken(token: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(token).digest('hex');
}

export function generateRawSessionToken(): string {
  return `gos_${crypto.randomBytes(24).toString('hex')}`;
}

export function hashPassword(password: string, saltHex?: string): { hashHex: string; saltHex: string } {
  const salt = saltHex ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64);
  return {
    hashHex: derived.toString('hex'),
    saltHex: salt,
  };
}

export function verifyPassword(password: string, expectedHashHex: string, saltHex: string): boolean {
  const derived = crypto.scryptSync(password, saltHex, 64);
  const expected = Buffer.from(expectedHashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function timingSafeSecretEquals(candidate: string, expected: string): boolean {
  if (!candidate || !expected) return false;
  const digestA = crypto.createHash('sha256').update(candidate, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB) && candidate.length === expected.length;
}

export function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader) return null;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  return match ? match[1].trim() : null;
}

export function resolveSessionUserDetailed(
  db: AppDatabase,
  rawToken: string | null,
  jwtSecret: string
): { user: UserRecord | null; suspended: boolean } {
  if (!rawToken) return { user: null, suspended: false };
  const tokenHash = hashSessionToken(rawToken, jwtSecret);
  const row = db.sqlite
    .prepare(
      `SELECT u.id, u.username, u.role, u.email, u.display_name, u.avatar_color, u.is_suspended, u.created_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | {
        id: string;
        username: string | null;
        role: string;
        email: string | null;
        display_name: string;
        avatar_color: string | null;
        is_suspended: number;
        created_at: string;
      }
    | undefined;

  if (!row) return { user: null, suspended: false };

  if (Number(row.is_suspended || 0) === 1) {
    db.sqlite.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
    return { user: null, suspended: true };
  }

  db.sqlite
    .prepare(`UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?`)
    .run(new Date().toISOString(), tokenHash);

  return {
    suspended: false,
    user: {
      id: row.id,
      username: row.username ?? null,
      role: normalizeUserRole(row.role),
      email: row.email,
      displayName: row.display_name,
      avatarColor: row.avatar_color || '#10B981',
      createdAt: row.created_at,
    },
  };
}

export function resolveSessionUser(
  db: AppDatabase,
  rawToken: string | null,
  jwtSecret: string
): UserRecord | null {
  return resolveSessionUserDetailed(db, rawToken, jwtSecret).user;
}

export function createSessionForUser(db: AppDatabase, userId: string, jwtSecret: string): string {
  const rawToken = generateRawSessionToken();
  const tokenHash = hashSessionToken(rawToken, jwtSecret);
  const now = new Date().toISOString();
  db.sqlite
    .prepare(`INSERT INTO sessions (token_hash, user_id, created_at, last_seen_at) VALUES (?, ?, ?, ?)`)
    .run(tokenHash, userId, now, now);
  return rawToken;
}

export function createGuestUserAndSession(
  db: AppDatabase,
  jwtSecret: string,
  role: UserRole = 'guest',
  displayName?: string,
  overrideInitialBonus?: number,
  clientIp?: string
): { user: UserRecord; token: string } {
  const id = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const now = new Date().toISOString();
  const suffix = id.slice(-4).toUpperCase();
  const perms = getRolePermissions(db.sqlite, role);
  const roleTitle = getRoleDisplayName(db.sqlite, role);
  const resolvedName =
    displayName ?? (perms.can_compile ? `${roleTitle} #${suffix}` : `Guest ${suffix}`);
  const avatarColor = perms.can_use_carbon_models ? '#F59E0B' : '#10B981';

  db.sqlite
    .prepare(
      `INSERT INTO users (
        id, username, role, email, display_name, avatar_color, settings_json, registered_ip, created_at
      ) VALUES (?, NULL, ?, NULL, ?, ?, '{}', ?, ?)`
    )
    .run(id, role, resolvedName, avatarColor, clientIp ?? null, now);

  const initialBonus = overrideInitialBonus ?? perms.initial_bonus_credits;
  ensureWallet(
    db.sqlite,
    id,
    initialBonus,
    perms.can_compile ? `${roleTitle} invite welcome bonus` : 'Guest starter bonus'
  );

  const token = createSessionForUser(db, id, jwtSecret);
  return {
    user: {
      id,
      username: null,
      role,
      email: null,
      displayName: resolvedName,
      avatarColor,
      createdAt: now,
    },
    token,
  };
}

export function createAuthMiddleware(db: AppDatabase, jwtSecret: string) {
  return async (c: Context<{ Variables: AuthVariables }>, next: Next) => {
    const rawToken = extractBearerToken(c.req.header('Authorization'));
    const { user, suspended } = resolveSessionUserDetailed(db, rawToken, jwtSecret);
    if (suspended) {
      return c.json({ error: 'Account suspended.', code: 'ACCOUNT_SUSPENDED' }, 403);
    }
    c.set('user', user);
    c.set('rawToken', rawToken);
    await next();
  };
}
