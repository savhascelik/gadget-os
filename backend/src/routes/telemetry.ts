import { Hono } from 'hono';
import type { BackendEnv } from '../config/env.js';
import type { AppDatabase } from '../db/database.js';
import type { AuthVariables } from '../middleware/auth.js';

const DEFAULT_SAVED_PER_LOCAL_RUN_USD = 0.0025;

type TelemetryEventType = 'cloud_compile' | 'on_device_run' | 'cloud_fallback' | 'master_escalation';

export function createTelemetryRoutes(db: AppDatabase, cfg: BackendEnv) {
  const telemetryRouter = new Hono<{ Variables: AuthVariables }>();
  const quotasRouter = new Hono<{ Variables: AuthVariables }>();

  quotasRouter.get('/', (c) => {
    const user = c.get('user');
    const quota = db.getQuotaStatus(user?.id ?? null, user?.role ?? 'guest', cfg.dailyCompileQuotaGuest);
    return c.json({ quota });
  });

  telemetryRouter.post('/record', async (c) => {
    const user = c.get('user');
    let body: {
      eventType?: TelemetryEventType;
      cloudCompiles?: number;
      onDeviceRuns?: number;
      cloudFallbacks?: number;
      masterEscalations?: number;
      estimatedUsdSaved?: number;
      latencyMs?: number;
      gadgetId?: string;
    };

    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON payload.' }, 400);
    }

    let cloudCompiles = Math.max(0, Math.floor(body.cloudCompiles ?? 0));
    let onDeviceRuns = Math.max(0, Math.floor(body.onDeviceRuns ?? 0));
    let cloudFallbacks = Math.max(0, Math.floor(body.cloudFallbacks ?? 0));
    let masterEscalations = Math.max(0, Math.floor(body.masterEscalations ?? 0));

    if (body.eventType === 'cloud_compile' && cloudCompiles === 0) cloudCompiles = 1;
    if (body.eventType === 'on_device_run' && onDeviceRuns === 0) onDeviceRuns = 1;
    if (body.eventType === 'cloud_fallback' && cloudFallbacks === 0) cloudFallbacks = 1;
    if (body.eventType === 'master_escalation' && masterEscalations === 0) masterEscalations = 1;

    if (cloudCompiles + onDeviceRuns + cloudFallbacks + masterEscalations === 0) {
      return c.json({ error: 'At least one telemetry counter or eventType must be positive.' }, 400);
    }

    const currentQuota = db.getQuotaStatus(
      user?.id ?? null,
      user?.role ?? 'guest',
      cfg.dailyCompileQuotaGuest
    );

    if (cloudCompiles > 0 && cloudCompiles > currentQuota.compilesRemaining) {
      return c.json(
        {
          error: 'Daily Cloud compilation quota exceeded.',
          quota: currentQuota,
        },
        429
      );
    }

    const now = new Date().toISOString();
    const dayUtc = now.slice(0, 10);
    const latencyMs = Math.max(0, Math.floor(body.latencyMs ?? 0));
    const gadgetId = typeof body.gadgetId === 'string' ? body.gadgetId : null;

    const insertStmt = db.sqlite.prepare(
      `INSERT INTO telemetry_events (
        user_id, event_type, count, estimated_usd_saved, latency_ms, gadget_id, day_utc, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );

    if (cloudCompiles > 0) {
      insertStmt.run(user?.id ?? null, 'cloud_compile', cloudCompiles, 0, latencyMs, gadgetId, dayUtc, now);
    }
    if (onDeviceRuns > 0) {
      const saved =
        typeof body.estimatedUsdSaved === 'number' && body.estimatedUsdSaved >= 0
          ? body.estimatedUsdSaved
          : onDeviceRuns * DEFAULT_SAVED_PER_LOCAL_RUN_USD;
      insertStmt.run(user?.id ?? null, 'on_device_run', onDeviceRuns, saved, latencyMs, gadgetId, dayUtc, now);
    }
    if (cloudFallbacks > 0) {
      insertStmt.run(user?.id ?? null, 'cloud_fallback', cloudFallbacks, 0, latencyMs, gadgetId, dayUtc, now);
    }
    if (masterEscalations > 0) {
      insertStmt.run(
        user?.id ?? null,
        'master_escalation',
        masterEscalations,
        0,
        latencyMs,
        gadgetId,
        dayUtc,
        now
      );
    }

    const metrics = db.getCommunityMetrics();
    const quota = db.getQuotaStatus(user?.id ?? null, user?.role ?? 'guest', cfg.dailyCompileQuotaGuest);
    return c.json({ metrics, quota });
  });

  return { telemetryRouter, quotasRouter };
}
