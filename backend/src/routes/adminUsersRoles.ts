import { Hono } from 'hono';
import type { BackendEnv } from '../config/env.js';
import type { AppDatabase } from '../db/database.js';
import { recordAdminAudit } from '../middleware/adminAuth.js';
import type { AuthVariables } from '../middleware/auth.js';
import { extractClientIp } from '../middleware/rateLimit.js';
import { adjustCreditsByAdmin, roundCredits } from '../services/creditService.js';
import { getRolePermissions, normalizeUserRole } from '../services/rbacService.js';
import { getRateLimitEngine } from '../services/rateLimitService.js';
import type { UserRole } from '../types.js';

const VALID_ROLES = new Set<UserRole>(['guest', 'free_user', 'member', 'pro_user', 'judge', 'admin']);
const PERMISSION_KEYS = [
  'can_run_local_nano',
  'can_install_store_apps',
  'can_compile',
  'can_publish_store',
  'can_use_carbon_models',
] as const;

export function createAdminUsersRolesRoutes(db: AppDatabase, _cfg: BackendEnv) {
  const router = new Hono<{ Variables: AuthVariables }>();

  router.get('/overview', (c) => {
    const nowIso = new Date().toISOString();
    const roleCounts = db.sqlite
      .prepare(`SELECT role, COUNT(*) AS cnt FROM users GROUP BY role`)
      .all() as Array<{ role: string; cnt: number }>;

    const usersByRole: Record<string, number> = { guest: 0, free_user: 0, pro_user: 0, judge: 0, admin: 0, total: 0 };
    for (const r of roleCounts) {
      const norm = r.role === 'member' ? 'free_user' : normalizeUserRole(r.role);
      usersByRole[norm] = (usersByRole[norm] ?? 0) + Number(r.cnt);
      usersByRole.total += Number(r.cnt);
    }

    const countScalar = (sql: string, ...args: string[]) =>
      Number((db.sqlite.prepare(sql).get(...args) as { cnt: number }).cnt || 0);
    const aiAgg = db.sqlite
      .prepare(
        `SELECT COALESCE(SUM(credits_charged), 0) AS cloud_spent, COALESCE(SUM(credits_saved), 0) AS local_saved,
                COALESCE(SUM(CASE WHEN source = 'on_device' THEN 1 ELSE 0 END), 0) AS local_runs
         FROM ai_usage_logs`
      )
      .get() as { cloud_spent: number; local_saved: number; local_runs: number };

    const recentTransactions = db.sqlite
      .prepare(
        `SELECT t.*, u.username, u.email, u.role FROM credit_transactions t
         JOIN users u ON u.id = t.user_id ORDER BY t.created_at DESC LIMIT 20`
      )
      .all();
    const recentAuditLogs = db.sqlite
      .prepare(
        `SELECT a.*, u.username AS admin_username, u.email AS admin_email FROM admin_audit_logs a
         LEFT JOIN users u ON u.id = a.admin_user_id ORDER BY a.created_at DESC LIMIT 20`
      )
      .all();

    return c.json({
      usersByRole,
      suspendedUsers: countScalar(`SELECT COUNT(*) AS cnt FROM users WHERE is_suspended = 1`),
      lockedUsers: countScalar(`SELECT COUNT(*) AS cnt FROM users WHERE locked_until IS NOT NULL AND locked_until > ?`, nowIso),
      economy: {
        totalCloudCreditsSpent: roundCredits(Number(aiAgg.cloud_spent || 0)),
        totalCreditsSaved: roundCredits(Number(aiAgg.local_saved || 0)),
        totalLocalFreeRuns: Number(aiAgg.local_runs || 0),
      },
      security: {
        rateLimitBlocks429: getRateLimitEngine(db.sqlite).getStats().totalBlocked429,
        unresolvedFraudCount: countScalar(`SELECT COUNT(*) AS cnt FROM fraud_detection_logs WHERE resolved_at IS NULL`),
        activeBlockedIpsCount: countScalar(`SELECT COUNT(*) AS cnt FROM blocked_ips WHERE expires_at IS NULL OR expires_at > ?`, nowIso),
      },
      recentTransactions,
      recentAuditLogs,
    });
  });

  router.get('/users', (c) => {
    const q = c.req.query('q')?.trim().toLowerCase() ?? '';
    const roleFilter = c.req.query('role')?.trim().toLowerCase() ?? '';
    const limit = Math.min(250, Math.max(1, Number.parseInt(c.req.query('limit') ?? '100', 10) || 100));

    const rows = db.sqlite
      .prepare(
        `SELECT u.id, u.username, u.email, u.display_name, u.role, u.is_suspended, u.suspension_reason,
                u.locked_until, u.failed_login_count, u.registered_ip, u.last_login_ip, u.last_login_at, u.created_at,
                COALESCE(w.bonus_credits, 0) AS bonus_credits, COALESCE(w.purchased_credits, 0) AS purchased_credits,
                COALESCE(w.total_spent, 0) AS total_spent,
                (SELECT COUNT(*) FROM gadgets g WHERE g.owner_id = u.id) AS gadgets_count
         FROM users u LEFT JOIN credit_wallets w ON w.user_id = u.id
         ORDER BY u.created_at DESC LIMIT 500`
      )
      .all() as Array<Record<string, unknown>>;

    const users = rows
      .filter((r) => {
        if (roleFilter && roleFilter !== 'all' && String(r.role) !== roleFilter) return false;
        if (!q) return true;
        return [r.id, r.username, r.email, r.display_name, r.registered_ip, r.last_login_ip]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .slice(0, limit)
      .map((r) => {
        const bonus = roundCredits(Number(r.bonus_credits || 0));
        const purchased = roundCredits(Number(r.purchased_credits || 0));
        return {
          id: String(r.id),
          username: (r.username as string | null) ?? null,
          email: (r.email as string | null) ?? null,
          displayName: String(r.display_name || ''),
          role: normalizeUserRole(String(r.role)),
          isSuspended: Number(r.is_suspended || 0) === 1,
          suspensionReason: (r.suspension_reason as string | null) ?? null,
          lockedUntil: (r.locked_until as string | null) ?? null,
          failedLoginCount: Number(r.failed_login_count || 0),
          registeredIp: (r.registered_ip as string | null) ?? null,
          lastLoginIp: (r.last_login_ip as string | null) ?? null,
          lastLoginAt: (r.last_login_at as string | null) ?? null,
          createdAt: String(r.created_at),
          gadgetsCount: Number(r.gadgets_count || 0),
          wallet: {
            bonusCredits: bonus,
            purchasedCredits: purchased,
            totalBalance: roundCredits(bonus + purchased),
            totalSpent: roundCredits(Number(r.total_spent || 0)),
          },
        };
      });

    return c.json({ users });
  });

  router.patch('/users/:id', async (c) => {
    const admin = c.get('user')!;
    const targetId = c.req.param('id');
    const existing = db.sqlite
      .prepare(`SELECT id, role, is_suspended, suspension_reason FROM users WHERE id = ?`)
      .get(targetId) as
      | { id: string; role: string; is_suspended: number; suspension_reason: string | null }
      | undefined;
    if (!existing) return c.json({ error: 'User not found.' }, 404);

    const body = await c.req.json<Record<string, unknown>>().catch(() => null);
    if (!body) return c.json({ error: 'Invalid JSON payload.' }, 400);

    const nextRole =
      typeof body.role === 'string' && VALID_ROLES.has(body.role as UserRole)
        ? (body.role as UserRole)
        : normalizeUserRole(existing.role);
    const nextSuspended =
      typeof body.isSuspended === 'boolean' ? Number(body.isSuspended) : existing.is_suspended;
    const nextReason =
      nextSuspended === 1
        ? typeof body.suspensionReason === 'string' && body.suspensionReason.trim()
          ? body.suspensionReason.trim().slice(0, 240)
          : existing.suspension_reason || 'Suspended by administrator'
        : null;

    db.sqlite
      .prepare(`UPDATE users SET role = ?, is_suspended = ?, suspension_reason = ? WHERE id = ?`)
      .run(nextRole, nextSuspended, nextReason, targetId);

    if (body.unlockAccount) {
      db.sqlite
        .prepare(`UPDATE users SET locked_until = NULL, failed_login_count = 0 WHERE id = ?`)
        .run(targetId);
    }
    if (nextSuspended === 1 || body.revokeSessions) {
      db.sqlite.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(targetId);
    }

    recordAdminAudit(db.sqlite, {
      adminUserId: admin.id,
      action: 'USER_UPDATED',
      targetType: 'user',
      targetId,
      payload: { role: nextRole, isSuspended: nextSuspended === 1, unlockAccount: Boolean(body.unlockAccount) },
      ipAddress: extractClientIp(c),
    });
    return c.json({ ok: true, id: targetId, role: nextRole, isSuspended: nextSuspended === 1 });
  });

  router.post('/users/:id/credits', async (c) => {
    const admin = c.get('user')!;
    const targetId = c.req.param('id');
    if (!db.sqlite.prepare(`SELECT id FROM users WHERE id = ?`).get(targetId)) {
      return c.json({ error: 'User not found.' }, 404);
    }

    const body = await c.req
      .json<{ delta?: number; bucket?: 'bonus' | 'purchased'; reason?: string }>()
      .catch(() => null);
    const delta = Number(body?.delta);
    const bucket = body?.bucket === 'purchased' || body?.bucket === 'bonus' ? body.bucket : null;
    const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
    if (!Number.isFinite(delta) || delta === 0 || !bucket || reason.length < 3) {
      return c.json(
        { error: 'Non-zero delta, valid bucket ("bonus"|"purchased"), and reason (>= 3 chars) are required.' },
        400
      );
    }

    const result = adjustCreditsByAdmin(db.sqlite, { userId: targetId, delta, bucket, reason });
    recordAdminAudit(db.sqlite, {
      adminUserId: admin.id,
      action: 'USER_CREDITS_ADJUSTED',
      targetType: 'user_wallet',
      targetId,
      payload: { requestedDelta: delta, deltaApplied: result.deltaApplied, bucket, reason },
      ipAddress: extractClientIp(c),
    });
    return c.json(result);
  });

  router.get('/roles', (c) => {
    const roleRows = db.sqlite
      .prepare(`SELECT slug, display_name FROM roles WHERE slug != 'member' ORDER BY slug ASC`)
      .all() as Array<{ slug: string; display_name: string }>;
    return c.json({
      roles: roleRows.map((r) => ({
        slug: r.slug,
        displayName: r.display_name,
        ...getRolePermissions(db.sqlite, r.slug),
      })),
    });
  });

  router.put('/roles/:slug', async (c) => {
    const admin = c.get('user')!;
    const slug = c.req.param('slug') as UserRole;
    if (!db.sqlite.prepare(`SELECT slug FROM roles WHERE slug = ?`).get(slug)) {
      return c.json({ error: 'Role not found.' }, 404);
    }

    const body = await c.req.json<Record<string, unknown>>().catch(() => null);
    if (!body) return c.json({ error: 'Invalid JSON payload.' }, 400);

    const cur = getRolePermissions(db.sqlite, slug);
    const num = (v: unknown, fb: number, min: number, int = false) =>
      typeof v === 'number' && Number.isFinite(v)
        ? Math.max(min, int ? Math.floor(v) : v)
        : fb;

    const nextBonus = num(body.initial_bonus_credits, cur.initial_bonus_credits, 0);
    const nextHourly = num(body.hourly_credit_limit, cur.hourly_credit_limit, -1);
    const nextDaily = num(body.daily_credit_limit, cur.daily_credit_limit, -1);
    const nextMaxGadgets = num(body.max_gadgets, cur.max_gadgets, 0, true);
    const nextCompiles = num(body.max_daily_compiles, cur.max_daily_compiles, -1, true);

    for (const targetSlug of slug === 'free_user' ? ['free_user', 'member'] : [slug]) {
      db.sqlite
        .prepare(
          `UPDATE roles SET initial_bonus_credits = ?, hourly_credit_limit = ?, daily_credit_limit = ?,
           max_gadgets = ?, max_daily_compiles = ? WHERE slug = ?`
        )
        .run(nextBonus, nextHourly, nextDaily, nextMaxGadgets, nextCompiles, targetSlug);

      for (const permKey of PERMISSION_KEYS) {
        if (typeof body[permKey] === 'boolean') {
          db.sqlite
            .prepare(
              `INSERT INTO role_permissions (role_slug, permission_key, allowed) VALUES (?, ?, ?)
               ON CONFLICT(role_slug, permission_key) DO UPDATE SET allowed = excluded.allowed`
            )
            .run(targetSlug, permKey, Number(body[permKey]));
        }
      }
    }

    recordAdminAudit(db.sqlite, {
      adminUserId: admin.id,
      action: 'ROLE_UPDATED',
      targetType: 'role',
      targetId: slug,
      payload: body,
      ipAddress: extractClientIp(c),
    });
    return c.json({ role: getRolePermissions(db.sqlite, slug) });
  });

  return router;
}
