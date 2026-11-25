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
  verifyPassword,
} from '../middleware/auth.js';
import { ensureWallet, grantCredits } from '../services/creditService.js';
import type { UserRecord } from '../types.js';
import {
  buildAuthSessionBundle,
  deriveCleanUsername,
  executeLegacyClaim,
  type RawUserAuthRow,
  rowToUserRecord,
  validateJudgeInviteCode,
} from './authHelpers.js';

const USERNAME_REGEX = /^[a-zA-Z0-9_.-]{3,28}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function createAuthRoutes(db: AppDatabase, cfg: BackendEnv) {
  const router = new Hono<{ Variables: AuthVariables }>();

  router.post('/session', async (c) => {
    let bodyToken: string | null = null;
    try {
      const body = await c.req.json<{ token?: string }>();
      if (body && typeof body.token === 'string') bodyToken = body.token.trim();
    } catch {
      // Optional JSON body
    }

    const candidateToken = c.get('rawToken') ?? bodyToken;
    const existingUser = resolveSessionUser(db, candidateToken, cfg.jwtSecret);
    if (existingUser && candidateToken) {
      const bundle = buildAuthSessionBundle(db, cfg, existingUser);
      return c.json({ restored: true, token: candidateToken, ...bundle });
    }

    const { user, token } = createGuestUserAndSession(db, cfg.jwtSecret, 'guest');
    const bundle = buildAuthSessionBundle(db, cfg, user);
    return c.json({ restored: false, token, ...bundle }, 201);
  });

  router.post('/judge', async (c) => {
    let label: string | undefined;
    try {
      const body = await c.req.json<{ displayName?: string }>();
      if (body?.displayName && typeof body.displayName === 'string' && body.displayName.trim()) {
        label = body.displayName.trim().slice(0, 48);
      }
    } catch {
      // Optional JSON body
    }

    const { user, token } = createGuestUserAndSession(db, cfg.jwtSecret, 'judge', label);
    const bundle = buildAuthSessionBundle(db, cfg, user);
    return c.json({ token, ...bundle }, 201);
  });

  router.post('/judge-invite', async (c) => {
    let body: { code?: string; existingToken?: string };
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON payload.' }, 400);
    }

    const code = typeof body.code === 'string' ? body.code : '';
    const check = validateJudgeInviteCode(db, cfg, code);
    if (!check.valid) {
      return c.json({ error: 'Invalid or expired judge invite code.' }, 403);
    }

    const candidateToken =
      (typeof body.existingToken === 'string' && body.existingToken.trim()) || c.get('rawToken');
    const candidateUser = resolveSessionUser(db, candidateToken, cfg.jwtSecret);

    if (candidateUser && candidateToken && candidateUser.role === 'guest' && !candidateUser.email) {
      const suffix = candidateUser.id.slice(-4).toUpperCase();
      const vipName = `Judge VIP #${suffix}`;
      db.sqlite
        .prepare(`UPDATE users SET role = 'judge', display_name = ?, avatar_color = '#F59E0B' WHERE id = ?`)
        .run(vipName, candidateUser.id);
      grantCredits(db.sqlite, candidateUser.id, check.bonusCredits, 'bonus', 'Judge VIP invite grant');
      const upgradedUser: UserRecord = {
        ...candidateUser,
        role: 'judge',
        displayName: vipName,
        avatarColor: '#F59E0B',
      };
      const bundle = buildAuthSessionBundle(db, cfg, upgradedUser);
      return c.json({ upgraded: true, token: candidateToken, ...bundle }, 200);
    }

    const { user, token } = createGuestUserAndSession(
      db,
      cfg.jwtSecret,
      'judge',
      undefined,
      check.bonusCredits
    );
    const bundle = buildAuthSessionBundle(db, cfg, user);
    return c.json({ upgraded: false, token, ...bundle }, 201);
  });

  router.post('/register', async (c) => {
    let body: { username?: string; email?: string; password?: string; displayName?: string };
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON payload.' }, 400);
    }

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!email || !EMAIL_REGEX.test(email)) {
      return c.json({ error: 'Please provide a valid email address.' }, 400);
    }
    if (password.length < 8) {
      return c.json({ error: 'Password must be at least 8 characters long.' }, 400);
    }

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
      .prepare(`SELECT id FROM users WHERE LOWER(email) = LOWER(?) OR LOWER(username) = LOWER(?)`)
      .get(email, username) as { id: string } | undefined;
    if (conflict) {
      return c.json({ error: 'Username or email is already registered.' }, 409);
    }

    const { hashHex, saltHex } = hashPassword(password);
    const displayName =
      typeof body.displayName === 'string' && body.displayName.trim().length > 0
        ? body.displayName.trim().slice(0, 48)
        : username;

    const currentUser = c.get('user');
    const currentToken = c.get('rawToken');
    if (currentUser && currentToken && currentUser.role === 'guest' && !currentUser.email) {
      db.sqlite
        .prepare(
          `UPDATE users
           SET username = ?, email = ?, password_hash = ?, password_salt = ?, display_name = ?, role = 'free_user'
           WHERE id = ?`
        )
        .run(username, email, hashHex, saltHex, displayName, currentUser.id);
      grantCredits(db.sqlite, currentUser.id, cfg.signupBonusCredits, 'bonus', 'Account signup bonus');
      const upgraded: UserRecord = { ...currentUser, username, email, displayName, role: 'free_user' };
      return c.json({ token: currentToken, ...buildAuthSessionBundle(db, cfg, upgraded) }, 201);
    }

    const id = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const now = new Date().toISOString();
    db.sqlite
      .prepare(
        `INSERT INTO users (
          id, username, role, email, password_hash, password_salt, display_name, avatar_color, settings_json, created_at
        ) VALUES (?, ?, 'free_user', ?, ?, ?, ?, '#10B981', '{}', ?)`
      )
      .run(id, username, email, hashHex, saltHex, displayName, now);

    ensureWallet(db.sqlite, id, cfg.signupBonusCredits, 'Account signup bonus');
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

  router.post('/login', async (c) => {
    let body: { identifier?: string; email?: string; username?: string; password?: string };
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON payload.' }, 400);
    }

    const rawIdentifier = body.identifier ?? body.email ?? body.username ?? '';
    const identifier = typeof rawIdentifier === 'string' ? rawIdentifier.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!identifier || !password) {
      return c.json({ error: 'Identifier and password are required.' }, 400);
    }

    const account = db.sqlite
      .prepare(`SELECT * FROM users WHERE LOWER(email) = LOWER(?) OR LOWER(username) = LOWER(?)`)
      .get(identifier, identifier) as RawUserAuthRow | undefined;

    if (
      !account ||
      !account.password_hash ||
      !account.password_salt ||
      !verifyPassword(password, account.password_hash, account.password_salt)
    ) {
      return c.json({ error: 'Invalid credentials.' }, 401);
    }

    const token = createSessionForUser(db, account.id, cfg.jwtSecret);
    return c.json({ token, ...buildAuthSessionBundle(db, cfg, rowToUserRecord(account)) });
  });

  router.post('/logout', (c) => {
    const rawToken = c.get('rawToken');
    if (rawToken) {
      const tokenHash = hashSessionToken(rawToken, cfg.jwtSecret);
      db.sqlite.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
    }
    return c.json({ loggedOut: true });
  });

  router.post('/claim', async (c) => {
    let body: { email?: string; password?: string; displayName?: string };
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON payload.' }, 400);
    }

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
      c.get('rawToken')
    );
    return c.json(res.payload, res.status);
  });

  return router;
}
