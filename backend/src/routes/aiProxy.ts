import crypto from 'node:crypto';
import { Hono } from 'hono';
import type { BackendEnv } from '../config/env.js';
import type { AppDatabase } from '../db/database.js';
import type { AuthVariables } from '../middleware/auth.js';
import { createRateLimitMiddleware, extractClientIp } from '../middleware/rateLimit.js';
import {
  callCarbonOpenAiCompatible,
  callFirebaseAiLogicGenerateContent,
  callServerGeminiGenerateContent,
  sanitizeUpstreamInlineImage,
  type UpstreamAiResult,
} from '../services/aiUpstreamClients.js';
import {
  calculateTokenCreditCost,
  ensureWallet,
  getAiModelRow,
  InsufficientCreditsError,
  listModelCatalogForPermissions,
  spendCredits,
} from '../services/creditService.js';
import { checkUserCreditVelocity } from '../services/fraudService.js';
import { getRolePermissions } from '../services/rbacService.js';
import { getSettingFloat, getSettingInt } from '../services/systemSettingsService.js';

type CloudTaskType =
  | 'compile_gadget'
  | 'master_task'
  | 'code_mode'
  | 'generate_svg_icon'
  | 'nano_fallback';

const ALLOWED_TASK_TYPES = new Set<CloudTaskType>([
  'compile_gadget',
  'master_task',
  'code_mode',
  'generate_svg_icon',
  'nano_fallback',
]);

export function createAiProxyRoutes(
  db: AppDatabase,
  cfg: BackendEnv,
  fetchImpl: typeof fetch = fetch
) {
  const router = new Hono<{ Variables: AuthVariables }>();

  router.get('/models', (c) => {
    const user = c.get('user');
    const permissions = getRolePermissions(db.sqlite, user?.role ?? 'guest');
    const models = listModelCatalogForPermissions(db.sqlite, cfg, permissions);
    return c.json({ models });
  });

  router.post('/cloud', createRateLimitMiddleware(db, 'ai-cloud'), async (c) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Authentication required.' }, 401);

    let body: {
      taskType?: CloudTaskType;
      modelId?: string;
      systemInstruction?: string;
      prompt?: string;
      responseJsonSchema?: Record<string, unknown>;
      inlineImage?: { mimeType?: string; data?: string };
      gadgetId?: string;
    };
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON payload.' }, 400);
    }

    const taskType = body.taskType ?? 'compile_gadget';
    if (!ALLOWED_TASK_TYPES.has(taskType)) {
      return c.json({ error: 'Unsupported taskType.' }, 400);
    }
    const inlineImage = sanitizeUpstreamInlineImage(body.inlineImage);
    const rawPrompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    const prompt = rawPrompt || (inlineImage ? 'Analyze the attached image.' : '');
    if (!prompt) {
      return c.json({ error: 'Non-empty prompt or inlineImage is required.' }, 400);
    }

    const permissions = getRolePermissions(db.sqlite, user.role);
    if (!permissions.can_compile) {
      return c.json({ error: 'Your role does not permit cloud AI execution.' }, 403);
    }

    const requestedModelId =
      typeof body.modelId === 'string' && body.modelId.trim()
        ? body.modelId.trim()
        : cfg.architectModel;
    const modelRow = getAiModelRow(db.sqlite, requestedModelId);
    if (!modelRow || modelRow.tier === 'local_free') {
      return c.json({ error: `Unsupported cloud model "${requestedModelId}".` }, 400);
    }

    if ((modelRow.enabled ?? 1) !== 1) {
      return c.json(
        { error: `AI model "${modelRow.display_name}" is currently disabled by administrator.`, code: 'MODEL_DISABLED' },
        403
      );
    }

    const isCarbon = modelRow.id === 'carbon-architect' || modelRow.requires_carbon_permission === 1;
    if (isCarbon && !permissions.can_use_carbon_models) {
      return c.json(
        { error: 'Carbon Ultra Architect requires Pro or Judge VIP access.', code: 'CARBON_PERMISSION_REQUIRED' },
        403
      );
    }

    const since24h = new Date(Date.now() - 24 * 3600_000).toISOString();
    const globalUsage = db.sqlite
      .prepare(
        `SELECT COUNT(*) AS calls, COALESCE(SUM(credits_charged), 0) AS spent
         FROM ai_usage_logs WHERE source = 'server_cloud' AND created_at >= ?`
      )
      .get(since24h) as { calls: number; spent: number };
    const maxDailyCalls = getSettingInt(db.sqlite, 'max_daily_server_ai_calls', 300, 1);
    const maxDailyCredits = getSettingFloat(db.sqlite, 'max_daily_server_credits', 2000, 1);
    if (
      Number(globalUsage.calls || 0) >= maxDailyCalls ||
      Number(globalUsage.spent || 0) + modelRow.min_charge > maxDailyCredits + 1e-9
    ) {
      return c.json(
        { error: 'Daily global server AI budget reached. Local Gemini Nano ($0.00) remains active.', code: 'GLOBAL_DAILY_BUDGET_REACHED' },
        429
      );
    }

    const clientIp = extractClientIp(c);
    const velocity = checkUserCreditVelocity(db.sqlite, {
      userId: user.id,
      clientIp,
      permissions,
      minCharge: modelRow.min_charge,
    });
    if (!velocity.allowed) {
      return c.json(
        { error: 'Credit spending velocity limit reached for your role.', code: 'CREDIT_LIMIT_EXCEEDED' },
        429
      );
    }

    const wallet = ensureWallet(db.sqlite, user.id, permissions.initial_bonus_credits);
    if (wallet.totalBalance + 1e-9 < modelRow.min_charge) {
      return c.json(
        { error: 'Insufficient credits for cloud AI request.', code: 'INSUFFICIENT_CREDITS', required: modelRow.min_charge, available: wallet.totalBalance },
        402
      );
    }

    const hasFirebaseServer = Boolean(cfg.firebaseApiKey && cfg.firebaseProjectId);
    let upstream: { ok: true; data: UpstreamAiResult } | { ok: false; status: number } = {
      ok: false,
      status: 503,
    };

    if (isCarbon && cfg.carbonApiKey) {
      upstream = await callCarbonOpenAiCompatible(
        fetchImpl,
        cfg,
        body.systemInstruction,
        prompt,
        body.responseJsonSchema,
        inlineImage
      );
    } else if (cfg.serverGeminiApiKey || hasFirebaseServer) {
      const primaryTarget = isCarbon ? cfg.carbonModelId : modelRow.id;
      const candidates = Array.from(
        new Set([primaryTarget, 'gemini-3.5-flash', cfg.fallbackModel].filter(Boolean))
      );

      for (const candidateModel of candidates) {
        upstream = cfg.serverGeminiApiKey
          ? await callServerGeminiGenerateContent(
              fetchImpl,
              cfg.serverGeminiApiKey,
              candidateModel,
              body.systemInstruction,
              prompt,
              body.responseJsonSchema,
              inlineImage
            )
          : await callFirebaseAiLogicGenerateContent(
              fetchImpl,
              cfg,
              candidateModel,
              body.systemInstruction,
              prompt,
              body.responseJsonSchema,
              inlineImage
            );

        if (upstream.ok) break;
        if (upstream.status !== 429 && upstream.status !== 500 && upstream.status !== 503) {
          break;
        }
      }
    } else {
      return c.json(
        {
          error: 'Server-sponsored AI key not configured; fall back to client Firebase AI Logic.',
          code: 'SERVER_KEY_UNCONFIGURED',
        },
        503
      );
    }

    if (!upstream.ok) {
      return c.json(
        { error: 'Upstream cloud AI provider returned an error.', upstreamStatus: upstream.status },
        502
      );
    }

    const rawCost = calculateTokenCreditCost(
      modelRow,
      upstream.data.promptTokens,
      upstream.data.completionTokens
    );
    const creditsCharged = Math.min(wallet.totalBalance, rawCost);

    try {
      const walletAfter = spendCredits(db.sqlite, {
        userId: user.id,
        cost: creditsCharged,
        description: `Server ${modelRow.id} (${taskType})`,
        modelId: modelRow.id,
      });

      const now = new Date().toISOString();
      const gadgetId = typeof body.gadgetId === 'string' ? body.gadgetId : null;
      db.sqlite
        .prepare(
          `INSERT INTO ai_usage_logs (
            id, user_id, model_id, task_type, source, prompt_tokens, completion_tokens,
            credits_charged, credits_saved, gadget_id, created_at
          ) VALUES (?, ?, ?, ?, 'server_cloud', ?, ?, ?, 0, ?, ?)`
        )
        .run(
          `aul_${crypto.randomBytes(10).toString('hex')}`,
          user.id,
          modelRow.id,
          taskType,
          upstream.data.promptTokens,
          upstream.data.completionTokens,
          creditsCharged,
          gadgetId,
          now
        );

      const telemetryType =
        taskType === 'compile_gadget'
          ? 'cloud_compile'
          : taskType === 'nano_fallback'
            ? 'cloud_fallback'
            : 'master_escalation';
      db.sqlite
        .prepare(
          `INSERT INTO telemetry_events (
            user_id, event_type, count, estimated_usd_saved, latency_ms, gadget_id, day_utc, created_at
          ) VALUES (?, ?, 1, 0, 0, ?, ?, ?)`
        )
        .run(user.id, telemetryType, gadgetId, now.slice(0, 10), now);

      return c.json({
        text: upstream.data.text,
        modelUsed: upstream.data.modelUsed,
        usage: {
          promptTokens: upstream.data.promptTokens,
          completionTokens: upstream.data.completionTokens,
          creditsCharged,
          walletAfter,
        },
      });
    } catch (err) {
      if (err instanceof InsufficientCreditsError) {
        return c.json({ error: err.message, code: err.code }, 402);
      }
      throw err;
    }
  });

  return router;
}
