import { Hono } from 'hono';
import { renderAdminLoginHtml } from '../admin/adminLoginHtml.js';
import { renderAdminShellHtml } from '../admin/adminShellHtml.js';
import type { BackendEnv } from '../config/env.js';
import type { AppDatabase } from '../db/database.js';
import {
  ADMIN_SESSION_COOKIE,
  deriveAdminCsrfToken,
  parseCookieValue,
  recordAdminAudit,
  resolveAdminRequest,
} from '../middleware/adminAuth.js';
import {
  type AuthVariables,
  createSessionForUser,
  extractBearerToken,
  hashSessionToken,
} from '../middleware/auth.js';
import {
  createIpBlockGuard,
  createRateLimitMiddleware,
  extractClientIp,
} from '../middleware/rateLimit.js';
import { getRolePermissions } from '../services/rbacService.js';
import { authenticateAccountWithLockout, rowToUserRecord } from './authHelpers.js';

export function createAdminWebRoutes(db: AppDatabase, cfg: BackendEnv) {
  const router = new Hono<{ Variables: AuthVariables }>();

  router.use('*', createIpBlockGuard(db));
  router.use('*', async (c, next) => {
    c.header('X-Robots-Tag', 'noindex, nofollow');
    c.header('X-Frame-Options', 'DENY');
    c.header('Cache-Control', 'no-store');
    await next();
  });

  router.get('/login', (c) => {
    const auth = resolveAdminRequest(c, db, cfg.jwtSecret);
    if (auth.ok) {
      return c.redirect('/admin', 302);
    }

    const adminCountRow = db.sqlite
      .prepare(
        `SELECT COUNT(*) AS cnt FROM users u
         JOIN role_permissions rp ON rp.role_slug = u.role
         WHERE rp.permission_key = 'can_access_admin' AND rp.allowed = 1
           AND u.password_hash IS NOT NULL AND u.is_suspended = 0`
      )
      .get() as { cnt: number };
    const hasAdminAccount = Number(adminCountRow.cnt || 0) > 0;

    return c.html(renderAdminLoginHtml({ appName: cfg.appName, hasAdminAccount }));
  });

  router.post('/auth/login', createRateLimitMiddleware(db, 'auth-sensitive'), async (c) => {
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

    const clientIp = extractClientIp(c);
    const auth = authenticateAccountWithLockout(db, identifier, password, clientIp);
    if (!auth.ok) {
      return c.json(auth.payload, auth.status);
    }

    if (!getRolePermissions(db.sqlite, auth.account.role).can_access_admin) {
      return c.json(
        { error: 'Administrator privileges required.', code: 'ADMIN_FORBIDDEN' },
        403
      );
    }

    const token = createSessionForUser(db, auth.account.id, cfg.jwtSecret);
    const csrfToken = deriveAdminCsrfToken(token, cfg.jwtSecret);

    c.header(
      'Set-Cookie',
      `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200`
    );

    recordAdminAudit(db.sqlite, {
      adminUserId: auth.account.id,
      action: 'ADMIN_LOGIN',
      targetType: 'session',
      targetId: auth.account.id,
      ipAddress: clientIp,
    });

    return c.json({
      ok: true,
      csrfToken,
      user: rowToUserRecord(auth.account),
    });
  });

  router.post('/auth/logout', (c) => {
    const rawToken =
      parseCookieValue(c.req.header('Cookie'), ADMIN_SESSION_COOKIE) ??
      extractBearerToken(c.req.header('Authorization'));

    if (rawToken) {
      const tokenHash = hashSessionToken(rawToken, cfg.jwtSecret);
      db.sqlite.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
    }

    c.header(
      'Set-Cookie',
      `${ADMIN_SESSION_COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`
    );
    return c.json({ loggedOut: true });
  });

  router.get('/', (c) => {
    const auth = resolveAdminRequest(c, db, cfg.jwtSecret);
    if (!auth.ok) {
      return c.redirect('/admin/login', 302);
    }

    const csrfToken = deriveAdminCsrfToken(auth.rawToken, cfg.jwtSecret);
    return c.html(
      renderAdminShellHtml({
        appName: cfg.appName,
        adminUser: auth.user,
        csrfToken,
      })
    );
  });

  return router;
}
