import crypto from 'node:crypto';
import { Hono } from 'hono';
import type { BackendEnv } from '../config/env.js';
import type { AppDatabase } from '../db/database.js';
import type { AuthVariables } from '../middleware/auth.js';
import {
  calculateTokenCreditCost,
  ensureWallet,
  getAiModelRow,
  grantCredits,
  InsufficientCreditsError,
  listModelCatalogForPermissions,
  listRecentTransactions,
  roundCredits,
  spendCredits,
} from '../services/creditService.js';
import { getRolePermissions } from '../services/rbacService.js';

export function createCreditsRoutes(db: AppDatabase, cfg: BackendEnv) {
  const router = new Hono<{ Variables: AuthVariables }>();

  router.get('/', (c) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Authentication required.' }, 401);

    const permissions = getRolePermissions(db.sqlite, user.role);
    const wallet = ensureWallet(db.sqlite, user.id, permissions.initial_bonus_credits);
    const transactions = listRecentTransactions(db.sqlite, user.id, 30);
    const models = listModelCatalogForPermissions(db.sqlite, cfg, permissions);

    return c.json({
      wallet,
      transactions,
      models,
      permissions,
    });
  });

  router.post('/meter-client-usage', async (c) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Authentication required.' }, 401);

    let body: {
      source?: 'on_device' | 'on_device_run' | 'in_cloud' | 'cloud_master';
      modelId?: string;
      taskType?: string;
      promptTokens?: number;
      completionTokens?: number;
      gadgetId?: string;
      latencyMs?: number;
    };
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON payload.' }, 400);
    }

    const permissions = getRolePermissions(db.sqlite, user.role);
    ensureWallet(db.sqlite, user.id, permissions.initial_bonus_credits);

    const source = body.source ?? 'on_device';
    const promptTokens = Math.max(0, Math.floor(Number(body.promptTokens ?? 120)));
    const completionTokens = Math.max(0, Math.floor(Number(body.completionTokens ?? 80)));
    const taskType = typeof body.taskType === 'string' && body.taskType ? body.taskType : 'nano_task';
    const gadgetId = typeof body.gadgetId === 'string' ? body.gadgetId : null;
    const now = new Date().toISOString();

    if (source === 'on_device' || source === 'on_device_run' || body.modelId === 'gemini-nano-local') {
      const refCloudModel = getAiModelRow(db.sqlite, cfg.fallbackModel);
      const creditsSaved = refCloudModel
        ? calculateTokenCreditCost(refCloudModel, promptTokens, completionTokens)
        : 1.0;

      const logId = `aul_${crypto.randomBytes(10).toString('hex')}`;
      db.sqlite
        .prepare(
          `INSERT INTO ai_usage_logs (
            id, user_id, model_id, task_type, source, prompt_tokens, completion_tokens,
            credits_charged, credits_saved, gadget_id, created_at
          ) VALUES (?, ?, 'gemini-nano-local', ?, 'on_device', ?, ?, 0, ?, ?, ?)`
        )
        .run(logId, user.id, taskType, promptTokens, completionTokens, creditsSaved, gadgetId, now);

      const wallet = ensureWallet(db.sqlite, user.id, 0);
      const txId = `ctx_${crypto.randomBytes(10).toString('hex')}`;
      db.sqlite
        .prepare(
          `INSERT INTO credit_transactions (
            id, user_id, kind, amount, bonus_delta, purchased_delta, balance_after, description, model_id, created_at
          ) VALUES (?, ?, 'on_device_free', 0, 0, 0, ?, 'Local Gemini Nano run ($0.00)', 'gemini-nano-local', ?)`
        )
        .run(txId, user.id, wallet.totalBalance, now);

      db.sqlite
        .prepare(
          `INSERT INTO telemetry_events (
            user_id, event_type, count, estimated_usd_saved, latency_ms, gadget_id, day_utc, created_at
          ) VALUES (?, 'on_device_run', 1, 0.0025, ?, ?, ?, ?)`
        )
        .run(user.id, Math.max(0, Math.floor(Number(body.latencyMs ?? 0))), gadgetId, now.slice(0, 10), now);

      return c.json({
        charged: 0,
        creditsSaved: roundCredits(creditsSaved),
        wallet,
      });
    }

    const requestedModelId =
      typeof body.modelId === 'string' && body.modelId.trim()
        ? body.modelId.trim()
        : source === 'cloud_master'
          ? cfg.architectModel
          : cfg.fallbackModel;

    const modelRow =
      getAiModelRow(db.sqlite, requestedModelId) ?? getAiModelRow(db.sqlite, cfg.architectModel);
    if (!modelRow) {
      return c.json({ error: 'Requested model pricing is not registered.' }, 400);
    }

    const cost = calculateTokenCreditCost(modelRow, promptTokens, completionTokens);
    try {
      const wallet = spendCredits(db.sqlite, {
        userId: user.id,
        cost,
        description: `Client cloud AI (${modelRow.id} · ${taskType})`,
        modelId: modelRow.id,
      });

      const logId = `aul_${crypto.randomBytes(10).toString('hex')}`;
      db.sqlite
        .prepare(
          `INSERT INTO ai_usage_logs (
            id, user_id, model_id, task_type, source, prompt_tokens, completion_tokens,
            credits_charged, credits_saved, gadget_id, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
        )
        .run(logId, user.id, modelRow.id, taskType, source, promptTokens, completionTokens, cost, gadgetId, now);

      return c.json({
        charged: cost,
        creditsSaved: 0,
        wallet,
      });
    } catch (err) {
      if (err instanceof InsufficientCreditsError) {
        return c.json(
          {
            error: err.message,
            code: err.code,
            required: err.required,
            available: err.available,
          },
          402
        );
      }
      throw err;
    }
  });

  router.post('/grant-demo-pack', async (c) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Authentication required.' }, 401);

    let body: { bucket?: 'purchased' | 'bonus'; amount?: number } = {};
    try {
      body = await c.req.json();
    } catch {
      // Default demo pack
    }

    const bucket = body.bucket === 'bonus' ? 'bonus' : 'purchased';
    const rawAmount = Number(body.amount ?? 100);
    const maxCap = user.role === 'judge' || user.role === 'admin' ? 10000 : 500;
    const amount = roundCredits(Math.min(maxCap, Math.max(1, Number.isFinite(rawAmount) ? rawAmount : 100)));

    const wallet = grantCredits(
      db.sqlite,
      user.id,
      amount,
      bucket,
      bucket === 'purchased' ? 'Purchased credit pack top-up' : 'Promotional bonus credit grant'
    );

    return c.json({
      granted: amount,
      bucket,
      wallet,
    });
  });

  return router;
}
