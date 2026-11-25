import crypto from 'node:crypto';
import type { Context, Next } from 'hono';
import type { DatabaseSync } from 'node:sqlite';
import type { AppDatabase } from '../db/database.js';
import { getRolePermissions } from '../services/rbacService.js';
import type { UserRecord } from '../types.js';
import {
  type AuthVariables,
  extractBearerToken,
  resolveSessionUserDetailed,
  timingSafeSecretEquals,
} from './auth.js';

export const ADMIN_SESSION_COOKIE = 'gos_admin_session';

export function parseCookieValue(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      const val = part.slice(idx + 1).trim();
      return val ? decodeURIComponent(val) : null;
    }
  }
  return null;
}

export function deriveAdminCsrfToken(rawSessionToken: string, jwtSecret: string): string {
  return crypto
    .createHmac('sha256', `${jwtSecret}:admin-csrf`)
    .update(rawSessionToken)
    .digest('hex')
    .slice(0, 32);
}

export function recordAdminAudit(
  sqlite: DatabaseSync,
  params: {
    adminUserId: string;
    action: string;
    targetType: string;
    targetId?: string | null;
    payload?: Record<string, unknown>;
    ipAddress?: string | null;
  }
): void {
  const id = `aud_${crypto.randomBytes(10).toString('hex')}`;
  const now = new Date().toISOString();
  sqlite
    .prepare(
      `INSERT INTO admin_audit_logs (
        id, admin_user_id, action, target_type, target_id, payload_json, ip_address, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      params.adminUserId,
      params.action,
      params.targetType,
      params.targetId ?? null,
      JSON.stringify(params.payload ?? {}),
      params.ipAddress ?? null,
      now
    );
}

export function resolveAdminRequest(
  c: Context,
  db: AppDatabase,
  jwtSecret: string
):
  | { ok: true; user: UserRecord; rawToken: string; via: 'bearer' | 'cookie' }
  | { ok: false; reason: string } {
  const bearerToken = extractBearerToken(c.req.header('Authorization'));
  if (bearerToken) {
    const { user, suspended } = resolveSessionUserDetailed(db, bearerToken, jwtSecret);
    if (suspended || !user || !getRolePermissions(db.sqlite, user.role).can_access_admin) {
      return { ok: false, reason: 'ADMIN_FORBIDDEN' };
    }
    return { ok: true, user, rawToken: bearerToken, via: 'bearer' };
  }

  const cookieToken = parseCookieValue(c.req.header('Cookie'), ADMIN_SESSION_COOKIE);
  if (!cookieToken) {
    return { ok: false, reason: 'ADMIN_UNAUTHENTICATED' };
  }

  const { user, suspended } = resolveSessionUserDetailed(db, cookieToken, jwtSecret);
  if (suspended || !user || !getRolePermissions(db.sqlite, user.role).can_access_admin) {
    return { ok: false, reason: 'ADMIN_FORBIDDEN' };
  }

  const method = c.req.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    const csrfHeader = c.req.header('X-Admin-CSRF')?.trim() ?? '';
    const expectedCsrf = deriveAdminCsrfToken(cookieToken, jwtSecret);
    if (!timingSafeSecretEquals(csrfHeader, expectedCsrf)) {
      return { ok: false, reason: 'CSRF_INVALID' };
    }
  }

  return { ok: true, user, rawToken: cookieToken, via: 'cookie' };
}

export function createAdminApiGuard(db: AppDatabase, jwtSecret: string) {
  return async (c: Context<{ Variables: AuthVariables }>, next: Next) => {
    const res = resolveAdminRequest(c, db, jwtSecret);
    if (!res.ok) {
      return c.json(
        {
          error:
            res.reason === 'CSRF_INVALID'
              ? 'Invalid or missing X-Admin-CSRF security token.'
              : 'Administrator privileges required.',
          code: res.reason,
        },
        403
      );
    }
    c.set('user', res.user);
    c.set('rawToken', res.rawToken);
    await next();
  };
}
