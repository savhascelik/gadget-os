import { Hono } from 'hono';
import type { BackendEnv } from '../config/env.js';
import type { AppDatabase } from '../db/database.js';
import { recordAdminAudit } from '../middleware/adminAuth.js';
import type { AuthVariables } from '../middleware/auth.js';
import { extractClientIp } from '../middleware/rateLimit.js';
import { getAiModelRow } from '../services/creditService.js';
import {
  ALL_PERMISSION_KEYS,
  getRolePermissions,
  PROTECTED_BUILTIN_ROLES,
  ROLE_SLUG_REGEX,
  roleExists,
} from '../services/rbacService.js';
import type { BuiltInUserRole } from '../types.js';

function numOrFallback(v: unknown, fb: number, min: number, int = false): number {
  return typeof v === 'number' && Number.isFinite(v)
    ? Math.max(min, int ? Math.floor(v) : v)
    : fb;
}

function validateCloudModelId(db: AppDatabase, rawModelId: unknown, fallback: string): string | null {
  if (rawModelId === undefined) return fallback;
  if (typeof rawModelId !== 'string' || !rawModelId.trim()) return null;
  const model = getAiModelRow(db.sqlite, rawModelId.trim());
  if (!model || model.tier === 'local_free') return null;
  return model.id;
}

export function createAdminRolesRoutes(db: AppDatabase, cfg: BackendEnv) {
  const router = new Hono<{ Variables: AuthVariables }>();

  router.get('/roles', (c) => {
    const roleRows = db.sqlite
      .prepare(`SELECT slug, display_name FROM roles WHERE slug != 'member' ORDER BY slug ASC`)
      .all() as Array<{ slug: string; display_name: string }>;
    return c.json({
      roles: roleRows.map((r) => ({
        slug: r.slug,
        displayName: r.display_name,
        isBuiltIn: PROTECTED_BUILTIN_ROLES.has(r.slug as BuiltInUserRole),
        ...getRolePermissions(db.sqlite, r.slug),
      })),
    });
  });

  router.post('/roles', async (c) => {
    const admin = c.get('user')!;
    const body = await c.req.json<Record<string, unknown>>().catch(() => null);
    if (!body) return c.json({ error: 'Invalid JSON payload.' }, 400);

    const rawSlug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
    const displayName = typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 64) : '';
    if (!ROLE_SLUG_REGEX.test(rawSlug) || !displayName) {
      return c.json(
        { error: 'Valid slug (2-32 lowercase [a-z0-9_-]) and displayName are required.' },
        400
      );
    }
    if (roleExists(db.sqlite, rawSlug)) {
      return c.json({ error: `Role "${rawSlug}" already exists.`, code: 'ROLE_EXISTS' }, 409);
    }

    const archModel = validateCloudModelId(db, body.architect_model_id, cfg.architectModel);
    const fbModel = validateCloudModelId(db, body.fallback_model_id, cfg.fallbackModel);
    if (!archModel || !fbModel) {
      return c.json({ error: 'Invalid cloud model ID for role assignment.', code: 'INVALID_MODEL' }, 400);
    }

    const initialBonus = numOrFallback(body.initial_bonus_credits, 50, 0);
    const hourlyLimit = numOrFallback(body.hourly_credit_limit, 120, -1);
    const dailyLimit = numOrFallback(body.daily_credit_limit, 250, -1);
    const maxGadgets = numOrFallback(body.max_gadgets, 25, 0, true);
    const maxCompiles = numOrFallback(body.max_daily_compiles, 20, -1, true);

    db.sqlite
      .prepare(
        `INSERT INTO roles (
          slug, display_name, max_gadgets, initial_bonus_credits,
          hourly_credit_limit, daily_credit_limit, max_daily_compiles, architect_model_id, fallback_model_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(rawSlug, displayName, maxGadgets, initialBonus, hourlyLimit, dailyLimit, maxCompiles, archModel, fbModel);

    const defaults: Record<string, boolean> = {
      can_run_local_nano: true,
      can_install_store_apps: true,
      can_compile: true,
      can_publish_store: false,
      can_use_carbon_models: false,
      can_access_admin: false,
    };

    const insertPerm = db.sqlite.prepare(
      `INSERT INTO role_permissions (role_slug, permission_key, allowed) VALUES (?, ?, ?)`
    );
    for (const key of ALL_PERMISSION_KEYS) {
      const allowed = typeof body[key] === 'boolean' ? body[key] : defaults[key];
      insertPerm.run(rawSlug, key, allowed ? 1 : 0);
    }

    recordAdminAudit(db.sqlite, {
      adminUserId: admin.id,
      action: 'ROLE_CREATED',
      targetType: 'role',
      targetId: rawSlug,
      payload: { displayName, initialBonus, archModel, fbModel },
      ipAddress: extractClientIp(c),
    });

    return c.json(
      {
        role: {
          slug: rawSlug,
          displayName,
          isBuiltIn: false,
          ...getRolePermissions(db.sqlite, rawSlug),
        },
      },
      201
    );
  });

  router.put('/roles/:slug', async (c) => {
    const admin = c.get('user')!;
    const slug = c.req.param('slug').trim().toLowerCase();
    const existingRow = db.sqlite
      .prepare(`SELECT slug, display_name FROM roles WHERE slug = ?`)
      .get(slug) as { slug: string; display_name: string } | undefined;
    if (!existingRow) {
      return c.json({ error: 'Role not found.' }, 404);
    }

    const body = await c.req.json<Record<string, unknown>>().catch(() => null);
    if (!body) return c.json({ error: 'Invalid JSON payload.' }, 400);

    if (slug === admin.role && body.can_access_admin === false) {
      return c.json(
        { error: 'Cannot revoke can_access_admin from your own active role.', code: 'SELF_LOCKOUT_PREVENTED' },
        400
      );
    }

    const cur = getRolePermissions(db.sqlite, slug);
    const nextArchModel = validateCloudModelId(db, body.architect_model_id, cur.architect_model_id);
    const nextFbModel = validateCloudModelId(db, body.fallback_model_id, cur.fallback_model_id);
    if (!nextArchModel || !nextFbModel) {
      return c.json({ error: 'Assigned cloud model does not exist in ai_models.', code: 'INVALID_MODEL' }, 400);
    }

    const nextDisplayName =
      typeof body.displayName === 'string' && body.displayName.trim()
        ? body.displayName.trim().slice(0, 64)
        : existingRow.display_name;
    const nextBonus = numOrFallback(body.initial_bonus_credits, cur.initial_bonus_credits, 0);
    const nextHourly = numOrFallback(body.hourly_credit_limit, cur.hourly_credit_limit, -1);
    const nextDaily = numOrFallback(body.daily_credit_limit, cur.daily_credit_limit, -1);
    const nextMaxGadgets = numOrFallback(body.max_gadgets, cur.max_gadgets, 0, true);
    const nextCompiles = numOrFallback(body.max_daily_compiles, cur.max_daily_compiles, -1, true);

    for (const targetSlug of slug === 'free_user' ? ['free_user', 'member'] : [slug]) {
      db.sqlite
        .prepare(
          `UPDATE roles SET display_name = ?, initial_bonus_credits = ?, hourly_credit_limit = ?,
           daily_credit_limit = ?, max_gadgets = ?, max_daily_compiles = ?,
           architect_model_id = ?, fallback_model_id = ? WHERE slug = ?`
        )
        .run(
          nextDisplayName,
          nextBonus,
          nextHourly,
          nextDaily,
          nextMaxGadgets,
          nextCompiles,
          nextArchModel,
          nextFbModel,
          targetSlug
        );

      for (const permKey of ALL_PERMISSION_KEYS) {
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

  router.delete('/roles/:slug', (c) => {
    const admin = c.get('user')!;
    const slug = c.req.param('slug').trim().toLowerCase();
    if (PROTECTED_BUILTIN_ROLES.has(slug as BuiltInUserRole)) {
      return c.json({ error: 'Built-in system roles cannot be deleted.', code: 'BUILTIN_ROLE_PROTECTED' }, 400);
    }
    if (!roleExists(db.sqlite, slug)) {
      return c.json({ error: 'Role not found.' }, 404);
    }
    const assigned = db.sqlite
      .prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role = ?`)
      .get(slug) as { cnt: number };
    if (Number(assigned.cnt || 0) > 0) {
      return c.json(
        { error: 'Reassign users from this role before deleting it.', code: 'ROLE_IN_USE' },
        409
      );
    }

    db.sqlite.prepare(`DELETE FROM roles WHERE slug = ?`).run(slug);
    recordAdminAudit(db.sqlite, {
      adminUserId: admin.id,
      action: 'ROLE_DELETED',
      targetType: 'role',
      targetId: slug,
      ipAddress: extractClientIp(c),
    });
    return c.json({ deleted: true, slug });
  });

  return router;
}
