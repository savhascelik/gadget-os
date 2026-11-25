import crypto from 'node:crypto';
import { Hono } from 'hono';
import type { BackendEnv } from '../config/env.js';
import type { AppDatabase } from '../db/database.js';
import type { AuthVariables } from '../middleware/auth.js';
import {
  calculateTokenCreditCost,
  ensureWallet,
  getAiModelRow,
  listModelCatalogForPermissions,
  listRecentTransactions,
  roundCredits,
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
      source?: string;
      modelId?: string;
      taskType?: string;
      promptTokens?: number;
      completionTokens?: number;
      gadgetId?: string;
    };
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON payload.' }, 400);
    }

    const source = body.source ?? 'on_device';
    const isLocalFree =
      (source === 'on_device' || source === 'on_device_run') &&
      (!body.modelId || body.modelId === 'gemini-nano-local');

    if (!isLocalFree && body.modelId !== 'gemini-nano-local') {
      return c.json(
        {
          error:
            'Client-reported cloud credit deduction is forbidden. Execute cloud AI via POST /api/v1/ai/cloud.',
          code: 'CLIENT_CLOUD_METERING_DISABLED',
        },
        403
      );
    }

    const permissions = getRolePermissions(db.sqlite, user.role);
    ensureWallet(db.sqlite, user.id, permissions.initial_bonus_credits);

    const promptTokens = Math.max(0, Math.floor(Number(body.promptTokens ?? 120)));
    const completionTokens = Math.max(0, Math.floor(Number(body.completionTokens ?? 80)));
    const taskType = typeof body.taskType === 'string' && body.taskType ? body.taskType : 'nano_task';
    const gadgetId = typeof body.gadgetId === 'string' ? body.gadgetId : null;
    const now = new Date().toISOString();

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

    return c.json({
      charged: 0,
      creditsSaved: roundCredits(creditsSaved),
      wallet,
    });
  });

  return router;
}
