import crypto from 'node:crypto';
import { Hono } from 'hono';
import type { BackendEnv } from '../config/env.js';
import type { AppDatabase } from '../db/database.js';
import {
  type AuthVariables,
  createGuestUserAndSession,
  createSessionForUser,
  hashPassword,
  hashSessionToken,
  resolveSessionUser,
} from '../middleware/auth.js';
import { createRateLimitMiddleware, extractClientIp } from '../middleware/rateLimit.js';
import { ensureWallet, grantCredits } from '../services/creditService.js';
import {
  checkDisposableEmailGuard,
  checkIpRegistrationCap,
  recordFailedJudgeCodeAttempt,
} from '../services/fraudService.js';
import { getRolePermissions } from '../services/rbacService.js';
import type { UserRecord } from '../types.js';
import {
  authenticateAccountWithLockout,
  buildAuthSessionBundle,
  deriveCleanUsername,
  executeLegacyClaim,
  rowToUserRecord,
  validateJudgeInviteCode,
} from './authHelpers.js';

const USERNAME_REGEX = /^[a-zA-Z0-9_.-]{3,28}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function createAuthRoutes(db: AppDatabase, cfg: BackendEnv) {
  const router = new Hono<{ Variables: AuthVariables }>();

  router.post('/session', createRateLimitMiddleware(db, 'auth-session'), async (c) => {
    const body = await c.req.json<{ token?: string }>().catch(() => null);
    const bodyToken = typeof body?.token === 'string' ? body.token.trim() : null;
    const candidateToken = c.get('rawToken') ?? bodyToken;
    const existingUser = resolveSessionUser(db, candidateToken, cfg.jwtSecret);
    if (existingUser && candidateToken) {
      return c.json({ restored: true, token: candidateToken, ...buildAuthSessionBundle(db, cfg, existingUser) });
    }

    const { user, token } = createGuestUserAndSession(
      db,
      cfg.jwtSecret,
      'guest',
      undefined,
      undefined,
      extractClientIp(c)
    );
    return c.json({ restored: false, token, ...buildAuthSessionBundle(db, cfg, user) }, 201);
  });

  router.post('/judge-invite', createRateLimitMiddleware(db, 'auth-judge'), async (c) => {
    const body = await c.req.json<{ code?: string; existingToken?: string }>().catch(() => null);
    if (!body) return c.json({ error: 'Invalid JSON payload.' }, 400);

    const clientIp = extractClientIp(c);
    const check = validateJudgeInviteCode(db, cfg, typeof body.code === 'string' ? body.code : '');
    if (!check.valid) {
      recordFailedJudgeCodeAttempt(db.sqlite, clientIp);
      return c.json({ error: 'Invalid or expired judge invite code.' }, 403);
    }

    const candidateToken =
      (typeof body.existingToken === 'string' && body.existingToken.trim()) || c.get('rawToken');
    const candidateUser = resolveSessionUser(db, candidateToken, cfg.jwtSecret);

    if (candidateUser && candidateToken && candidateUser.role === 'guest' && !candidateUser.email) {
      const vipName = `Judge VIP #${candidateUser.id.slice(-4).toUpperCase()}`;
      db.sqlite
        .prepare(
          `UPDATE users SET role = 'judge', display_name = ?, avatar_color = '#F59E0B', last_login_ip = ? WHERE id = ?`
        )
        .run(vipName, clientIp, candidateUser.id);
      grantCredits(db.sqlite, candidateUser.id, check.bonusCredits, 'bonus', 'Judge VIP invite grant');
      const upgradedUser: UserRecord = {
        ...candidateUser,
        role: 'judge',
        displayName: vipName,
        avatarColor: '#F59E0B',
      };
      return c.json({ upgraded: true, token: candidateToken, ...buildAuthSessionBundle(db, cfg, upgradedUser) });
    }

    const { user, token } = createGuestUserAndSession(
      db,
      cfg.jwtSecret,
      'judge',
      undefined,
      check.bonusCredits,
      clientIp
    );
    return c.json({ upgraded: false, token, ...buildAuthSessionBundle(db, cfg, user) }, 201);
  });

  router.post('/register', createRateLimitMiddleware(db, 'auth-sensitive'), async (c) => {
    const body = await c.req
      .json<{ username?: string; email?: string; password?: string; displayName?: string }>()
      .catch(() => null);
    if (!body) return c.json({ error: 'Invalid JSON payload.' }, 400);

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!email || !EMAIL_REGEX.test(email)) {
      return c.json({ error: 'Please provide a valid email address.' }, 400);
    }
    if (password.length < 8) {
      return c.json({ error: 'Password must be at least 8 characters long.' }, 400);
    }

    const clientIp = extractClientIp(c);
    const dispCheck = checkDisposableEmailGuard(db.sqlite, { email, clientIp });
    if (!dispCheck.ok) return c.json(dispCheck.payload, dispCheck.status);
    const normalizedEmail = dispCheck.normalizedEmail;

    let username: string;
    if (typeof body.username === 'string' && body.username.trim().length > 0) {
      username = body.username.trim();
      if (!USERNAME_REGEX.test(username)) {
        return c.json(
          { error: 'Username must be 3-28 characters using letters, numbers, "_", ".", or "-".' },
          400
        );
      }
    } else {
      username = deriveCleanUsername(db, email.split('@')[0]);
    }

    const conflict = db.sqlite
      .prepare(
        `SELECT id FROM users
         WHERE LOWER(email) = LOWER(?) OR normalized_email = ? OR LOWER(username) = LOWER(?) LIMIT 1`
      )
      .get(email, normalizedEmail, username);
    if (conflict) {
      return c.json(
        { error: 'Username or email is already registered.', code: 'EMAIL_OR_USERNAME_TAKEN' },
        409
      );
    }

    const ipCap = checkIpRegistrationCap(db.sqlite, { email, clientIp });
    if (!ipCap.ok) return c.json(ipCap.payload, ipCap.status);

    const { hashHex, saltHex } = hashPassword(password);
    const displayName =
      typeof body.displayName === 'string' && body.displayName.trim().length > 0
        ? body.displayName.trim().slice(0, 48)
        : username;
    const signupBonus = getRolePermissions(db.sqlite, 'free_user').initial_bonus_credits;
    const now = new Date().toISOString();

    const currentUser = c.get('user');
    const currentToken = c.get('rawToken');
    if (currentUser && currentToken && currentUser.role === 'guest' && !currentUser.email) {
      db.sqlite
        .prepare(
          `UPDATE users SET username = ?, email = ?, normalized_email = ?, password_hash = ?, password_salt = ?,
           display_name = ?, role = 'free_user', registered_ip = ?, last_login_ip = ?, last_login_at = ?, created_at = ?
           WHERE id = ?`
        )
        .run(username, email, normalizedEmail, hashHex, saltHex, displayName, clientIp, clientIp, now, now, currentUser.id);
      grantCredits(db.sqlite, currentUser.id, signupBonus, 'bonus', 'Account signup bonus');
      const upgraded: UserRecord = { ...currentUser, username, email, displayName, role: 'free_user' };
      return c.json({ token: currentToken, ...buildAuthSessionBundle(db, cfg, upgraded) }, 201);
    }

    const id = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    db.sqlite
      .prepare(
        `INSERT INTO users (
          id, username, role, email, normalized_email, password_hash, password_salt,
          display_name, avatar_color, settings_json, registered_ip, last_login_ip, last_login_at, created_at
        ) VALUES (?, ?, 'free_user', ?, ?, ?, ?, ?, '#10B981', '{}', ?, ?, ?, ?)`
      )
      .run(id, username, email, normalizedEmail, hashHex, saltHex, displayName, clientIp, clientIp, now, now);

    ensureWallet(db.sqlite, id, signupBonus, 'Account signup bonus');
    const token = createSessionForUser(db, id, cfg.jwtSecret);
    const createdUser: UserRecord = {
      id,
      username,
      role: 'free_user',
      email,
      displayName,
      avatarColor: '#10B981',
      createdAt: now,
    };
    return c.json({ token, ...buildAuthSessionBundle(db, cfg, createdUser) }, 201);
  });

  router.post('/login', createRateLimitMiddleware(db, 'auth-sensitive'), async (c) => {
    const body = await c.req
      .json<{ identifier?: string; email?: string; username?: string; password?: string }>()
      .catch(() => null);
    if (!body) return c.json({ error: 'Invalid JSON payload.' }, 400);

    const rawIdentifier = body.identifier ?? body.email ?? body.username ?? '';
    const identifier = typeof rawIdentifier === 'string' ? rawIdentifier.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!identifier || !password) {
      return c.json({ error: 'Identifier and password are required.' }, 400);
    }

    const auth = authenticateAccountWithLockout(db, identifier, password, extractClientIp(c));
    if (!auth.ok) return c.json(auth.payload, auth.status);

    const token = createSessionForUser(db, auth.account.id, cfg.jwtSecret);
    return c.json({ token, ...buildAuthSessionBundle(db, cfg, rowToUserRecord(auth.account)) });
  });

  router.post('/logout', createRateLimitMiddleware(db, 'auth-session'), (c) => {
    const rawToken = c.get('rawToken');
    if (rawToken) {
      db.sqlite
        .prepare(`DELETE FROM sessions WHERE token_hash = ?`)
        .run(hashSessionToken(rawToken, cfg.jwtSecret));
    }
    return c.json({ loggedOut: true });
  });

  router.post('/claim', createRateLimitMiddleware(db, 'auth-sensitive'), async (c) => {
    const body = await c.req
      .json<{ email?: string; password?: string; displayName?: string }>()
      .catch(() => null);
    if (!body) return c.json({ error: 'Invalid JSON payload.' }, 400);

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!email || !EMAIL_REGEX.test(email)) {
      return c.json({ error: 'Please provide a valid email address.' }, 400);
    }
    if (password.length < 8) {
      return c.json({ error: 'Password must be at least 8 characters long.' }, 400);
    }

    const res = executeLegacyClaim(
      db,
      cfg,
      email,
      password,
      body.displayName,
      c.get('user'),
      c.get('rawToken'),
      extractClientIp(c)
    );
    return c.json(res.payload, res.status);
  });

  return router;
}
