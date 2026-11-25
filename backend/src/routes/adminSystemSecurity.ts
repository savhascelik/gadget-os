import crypto from 'node:crypto';
import { Hono } from 'hono';
import type { BackendEnv } from '../config/env.js';
import type { AppDatabase } from '../db/database.js';
import { recordAdminAudit } from '../middleware/adminAuth.js';
import type { AuthVariables } from '../middleware/auth.js';
import { extractClientIp } from '../middleware/rateLimit.js';
import { blockIpAddress } from '../services/fraudService.js';
import { clearRateLimitsForEntity, getRateLimitEngine } from '../services/rateLimitService.js';
import { getRolePermissions, roleExists } from '../services/rbacService.js';
import { listAllSettings, updateSettingsBatch } from '../services/systemSettingsService.js';

export function createAdminSystemSecurityRoutes(db: AppDatabase, _cfg: BackendEnv) {
  const router = new Hono<{ Variables: AuthVariables }>();

  router.get('/ai-models', (c) => {
    const rows = db.sqlite
      .prepare(`SELECT * FROM ai_models ORDER BY sort_order ASC`)
      .all() as Array<Record<string, unknown>>;
    return c.json({
      models: rows.map((m) => ({
        id: String(m.id),
        displayName: String(m.display_name),
        tier: String(m.tier),
        creditsPer1kInput: Number(m.credits_per_1k_input),
        creditsPer1kOutput: Number(m.credits_per_1k_output),
        minCharge: Number(m.min_charge),
        requiresCarbonPermission: Number(m.requires_carbon_permission) === 1,
        enabled: Number(m.enabled ?? 1) === 1,
        sortOrder: Number(m.sort_order),
      })),
    });
  });

  router.post('/ai-models', async (c) => {
    const admin = c.get('user')!;
    const body = await c.req.json<Record<string, unknown>>().catch(() => null);
    if (!body) return c.json({ error: 'Invalid JSON payload.' }, 400);

    const id = typeof body.id === 'string' ? body.id.trim().toLowerCase() : '';
    const displayName = typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 80) : '';
    if (!/^[a-z0-9._-]{3,64}$/.test(id) || !displayName) {
      return c.json({ error: 'Valid model id ([a-z0-9._-]) and displayName are required.' }, 400);
    }
    if (db.sqlite.prepare(`SELECT id FROM ai_models WHERE id = ?`).get(id)) {
      return c.json({ error: `Model "${id}" already exists.`, code: 'MODEL_EXISTS' }, 409);
    }

    const reqCarbon = body.requiresCarbonPermission === true ? 1 : 0;
    const tier = reqCarbon === 1 ? 'carbon_vip' : 'standard_cloud';
    const inCost = typeof body.creditsPer1kInput === 'number' && body.creditsPer1kInput >= 0 ? body.creditsPer1kInput : 1.0;
    const outCost = typeof body.creditsPer1kOutput === 'number' && body.creditsPer1kOutput >= 0 ? body.creditsPer1kOutput : 3.0;
    const minCharge = typeof body.minCharge === 'number' && body.minCharge >= 0 ? body.minCharge : 2.0;

    db.sqlite
      .prepare(
        `INSERT INTO ai_models (id, display_name, tier, credits_per_1k_input, credits_per_1k_output, min_charge, requires_carbon_permission, enabled, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, 10)`
      )
      .run(id, displayName, tier, inCost, outCost, minCharge, reqCarbon);

    recordAdminAudit(db.sqlite, {
      adminUserId: admin.id,
      action: 'AI_MODEL_CREATED',
      targetType: 'ai_model',
      targetId: id,
      payload: { displayName, tier, inCost, outCost, minCharge },
      ipAddress: extractClientIp(c),
    });
    return c.json({ ok: true, id, displayName, tier }, 201);
  });

  router.put('/ai-models/:id', async (c) => {
    const admin = c.get('user')!;
    const modelId = c.req.param('id');
    const existing = db.sqlite
      .prepare(`SELECT * FROM ai_models WHERE id = ?`)
      .get(modelId) as Record<string, unknown> | undefined;
    if (!existing) return c.json({ error: 'AI model not found.' }, 404);

    const body = await c.req.json<Record<string, unknown>>().catch(() => null);
    if (!body) return c.json({ error: 'Invalid JSON payload.' }, 400);

    const displayName =
      typeof body.displayName === 'string' && body.displayName.trim()
        ? body.displayName.trim().slice(0, 80)
        : String(existing.display_name);
    const inCost = typeof body.creditsPer1kInput === 'number' && body.creditsPer1kInput >= 0 ? body.creditsPer1kInput : Number(existing.credits_per_1k_input);
    const outCost = typeof body.creditsPer1kOutput === 'number' && body.creditsPer1kOutput >= 0 ? body.creditsPer1kOutput : Number(existing.credits_per_1k_output);
    const minCharge = typeof body.minCharge === 'number' && body.minCharge >= 0 ? body.minCharge : Number(existing.min_charge);
    const reqCarbon = typeof body.requiresCarbonPermission === 'boolean' ? Number(body.requiresCarbonPermission) : Number(existing.requires_carbon_permission);
    const enabled = typeof body.enabled === 'boolean' ? Number(body.enabled) : Number(existing.enabled ?? 1);

    db.sqlite
      .prepare(
        `UPDATE ai_models SET display_name = ?, credits_per_1k_input = ?, credits_per_1k_output = ?,
         min_charge = ?, requires_carbon_permission = ?, enabled = ? WHERE id = ?`
      )
      .run(displayName, inCost, outCost, minCharge, reqCarbon, enabled, modelId);

    recordAdminAudit(db.sqlite, {
      adminUserId: admin.id,
      action: 'AI_MODEL_UPDATED',
      targetType: 'ai_model',
      targetId: modelId,
      payload: { displayName, inCost, outCost, minCharge, reqCarbon: reqCarbon === 1, enabled: enabled === 1 },
      ipAddress: extractClientIp(c),
    });
    return c.json({ ok: true, id: modelId, enabled: enabled === 1 });
  });

  router.get('/settings', (c) => {
    const inviteCodes = db.sqlite
      .prepare(`SELECT code_hash, role_slug, bonus_credits, max_uses, uses_count, active, created_at FROM magic_invite_codes ORDER BY created_at DESC LIMIT 50`)
      .all();
    return c.json({ settings: listAllSettings(db.sqlite), inviteCodes });
  });

  router.put('/settings', async (c) => {
    const admin = c.get('user')!;
    const body = await c.req.json<{ settings?: Record<string, string | number | boolean> }>().catch(() => null);
    if (!body?.settings || typeof body.settings !== 'object') {
      return c.json({ error: 'settings object is required.' }, 400);
    }
    const updated = updateSettingsBatch(db.sqlite, body.settings);
    recordAdminAudit(db.sqlite, {
      adminUserId: admin.id,
      action: 'SYSTEM_SETTINGS_UPDATED',
      targetType: 'system_settings',
      payload: body.settings,
      ipAddress: extractClientIp(c),
    });
    return c.json({ settings: updated });
  });

  router.post('/invite-codes', async (c) => {
    const admin = c.get('user')!;
    const body = await c.req
      .json<{ rawCode?: string; roleSlug?: string; bonusCredits?: number; maxUses?: number | null }>()
      .catch(() => ({} as { rawCode?: string; roleSlug?: string; bonusCredits?: number; maxUses?: number | null }));

    const requestedRole = typeof body.roleSlug === 'string' && body.roleSlug.trim() ? body.roleSlug.trim().toLowerCase() : 'judge';
    if (!roleExists(db.sqlite, requestedRole)) {
      return c.json({ error: `Role "${requestedRole}" does not exist.`, code: 'ROLE_NOT_FOUND' }, 400);
    }

    const generated =
      typeof body.rawCode === 'string' && body.rawCode.trim().length >= 6
        ? body.rawCode.trim()
        : `VIP-${crypto.randomBytes(3).toString('hex').toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const codeHash = crypto.createHash('sha256').update(generated, 'utf8').digest('hex');
    const roleDefaultBonus = getRolePermissions(db.sqlite, requestedRole).initial_bonus_credits;
    const bonusCredits = typeof body.bonusCredits === 'number' && body.bonusCredits >= 0 ? body.bonusCredits : roleDefaultBonus;
    const maxUses = typeof body.maxUses === 'number' && body.maxUses >= 1 ? Math.floor(body.maxUses) : null;

    db.sqlite
      .prepare(
        `INSERT INTO magic_invite_codes (code_hash, role_slug, bonus_credits, max_uses, uses_count, active, created_at)
         VALUES (?, ?, ?, ?, 0, 1, ?)
         ON CONFLICT(code_hash) DO UPDATE SET role_slug = excluded.role_slug, bonus_credits = excluded.bonus_credits, max_uses = excluded.max_uses, active = 1`
      )
      .run(codeHash, requestedRole, bonusCredits, maxUses, new Date().toISOString());

    recordAdminAudit(db.sqlite, {
      adminUserId: admin.id,
      action: 'INVITE_CODE_CREATED',
      targetType: 'invite_code',
      targetId: codeHash.slice(0, 12),
      payload: { roleSlug: requestedRole, bonusCredits, maxUses },
      ipAddress: extractClientIp(c),
    });
    return c.json({ rawCode: generated, roleSlug: requestedRole, codeHash, bonusCredits, maxUses }, 201);
  });

  router.delete('/invite-codes/:hash', (c) => {
    const admin = c.get('user')!;
    const hash = c.req.param('hash');
    db.sqlite.prepare(`UPDATE magic_invite_codes SET active = 0 WHERE code_hash = ?`).run(hash);
    recordAdminAudit(db.sqlite, {
      adminUserId: admin.id,
      action: 'INVITE_CODE_REVOKED',
      targetType: 'invite_code',
      targetId: hash.slice(0, 12),
      ipAddress: extractClientIp(c),
    });
    return c.json({ revoked: true });
  });

  router.get('/security', (c) => {
    const fraudLogs = db.sqlite.prepare(`SELECT * FROM fraud_detection_logs ORDER BY created_at DESC LIMIT 100`).all();
    const blockedIps = db.sqlite.prepare(`SELECT * FROM blocked_ips ORDER BY created_at DESC LIMIT 100`).all();
    return c.json({ rateLimitStats: getRateLimitEngine(db.sqlite).getStats(), fraudLogs, blockedIps });
  });

  router.post('/security/clear-rate-limit', async (c) => {
    const admin = c.get('user')!;
    const body = await c.req.json<{ targetType?: 'user' | 'ip'; identifier?: string }>().catch(() => null);
    const targetType = body?.targetType === 'user' || body?.targetType === 'ip' ? body.targetType : null;
    const identifier = typeof body?.identifier === 'string' ? body.identifier.trim() : '';
    if (!targetType || !identifier) {
      return c.json({ error: 'targetType ("user"|"ip") and identifier are required.' }, 400);
    }
    const keysRemoved = clearRateLimitsForEntity(db.sqlite, targetType, identifier);
    recordAdminAudit(db.sqlite, {
      adminUserId: admin.id,
      action: 'RATE_LIMIT_CLEARED',
      targetType,
      targetId: identifier,
      payload: { keysRemoved },
      ipAddress: extractClientIp(c),
    });
    return c.json({ cleared: true, targetType, identifier, keysRemoved });
  });

  router.post('/security/block-ip', async (c) => {
    const admin = c.get('user')!;
    const body = await c.req.json<{ ipAddress?: string; reason?: string; durationMinutes?: number | null }>().catch(() => null);
    const ipAddress = typeof body?.ipAddress === 'string' ? body.ipAddress.trim() : '';
    if (!ipAddress) return c.json({ error: 'ipAddress is required.' }, 400);

    const reason = typeof body?.reason === 'string' && body.reason.trim() ? body.reason.trim().slice(0, 200) : 'Manually blocked by administrator';
    const expiresAt = typeof body?.durationMinutes === 'number' && body.durationMinutes > 0 ? new Date(Date.now() + body.durationMinutes * 60_000).toISOString() : null;

    blockIpAddress(db.sqlite, { ipAddress, reason, expiresAt, createdBy: admin.id });
    recordAdminAudit(db.sqlite, {
      adminUserId: admin.id,
      action: 'IP_BLOCKED_MANUAL',
      targetType: 'ip',
      targetId: ipAddress,
      payload: { reason, expiresAt },
      ipAddress: extractClientIp(c),
    });
    return c.json({ blocked: true, ipAddress, expiresAt });
  });

  router.delete('/security/block-ip/:ip', (c) => {
    const admin = c.get('user')!;
    const ip = decodeURIComponent(c.req.param('ip'));
    db.sqlite.prepare(`DELETE FROM blocked_ips WHERE ip_address = ?`).run(ip);
    recordAdminAudit(db.sqlite, {
      adminUserId: admin.id,
      action: 'IP_UNBLOCKED_MANUAL',
      targetType: 'ip',
      targetId: ip,
      ipAddress: extractClientIp(c),
    });
    return c.json({ unblocked: true, ipAddress: ip });
  });

  router.post('/security/fraud-logs/:id/resolve', (c) => {
    const admin = c.get('user')!;
    const logId = c.req.param('id');
    db.sqlite
      .prepare(`UPDATE fraud_detection_logs SET resolved_at = ?, resolved_by = ? WHERE id = ?`)
      .run(new Date().toISOString(), admin.id, logId);
    recordAdminAudit(db.sqlite, {
      adminUserId: admin.id,
      action: 'FRAUD_LOG_RESOLVED',
      targetType: 'fraud_log',
      targetId: logId,
      ipAddress: extractClientIp(c),
    });
    return c.json({ resolved: true, id: logId });
  });

  return router;
}
