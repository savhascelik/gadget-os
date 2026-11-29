import type { BackendEnv } from '../config/env.js';
import type { AppDatabase } from '../db/database.js';
import type { RolePermissions, UserRecord } from '../types.js';
import {
  sanitizeUpstreamInlineImage,
  type UpstreamInlineImage,
} from './aiUpstreamClients.js';
import {
  ensureWallet,
  getAiModelRow,
  type RawAiModelRow,
} from './creditService.js';
import { checkUserCreditVelocity } from './fraudService.js';
import { getRolePermissions } from './rbacService.js';
import { getSettingFloat, getSettingInt } from './systemSettingsService.js';

export { executePreparedCloudAi, type CloudExecutionSuccessPayload } from './aiJobExecutor.js';

export type CloudTaskType =
  | 'compile_gadget'
  | 'compile_gadget_code'
  | 'master_task'
  | 'code_mode'
  | 'generate_svg_icon'
  | 'nano_fallback';

const ALLOWED_TASK_TYPES = new Set<CloudTaskType>([
  'compile_gadget',
  'compile_gadget_code',
  'master_task',
  'code_mode',
  'generate_svg_icon',
  'nano_fallback',
]);

export interface RawCloudAiBody {
  taskType?: CloudTaskType;
  modelId?: string;
  systemInstruction?: string;
  prompt?: string;
  responseJsonSchema?: Record<string, unknown>;
  inlineImage?: { mimeType?: string; data?: string };
  gadgetId?: string;
}

export interface PreparedCloudExecution {
  user: UserRecord;
  permissions: RolePermissions;
  taskType: CloudTaskType;
  modelRow: RawAiModelRow;
  isCarbon: boolean;
  prompt: string;
  systemInstruction?: string;
  responseJsonSchema?: Record<string, unknown>;
  inlineImage?: UpstreamInlineImage;
  gadgetId: string | null;
}

export function prepareCloudAiExecution(
  db: AppDatabase,
  cfg: BackendEnv,
  user: UserRecord,
  clientIp: string,
  body: RawCloudAiBody
):
  | { ok: true; prepared: PreparedCloudExecution }
  | { ok: false; status: 400 | 402 | 403 | 413 | 429 | 503; payload: Record<string, unknown> } {
  const taskType = body.taskType ?? 'compile_gadget';
  if (!ALLOWED_TASK_TYPES.has(taskType)) {
    return { ok: false, status: 400, payload: { error: 'Unsupported taskType.' } };
  }

  const inlineImage = sanitizeUpstreamInlineImage(body.inlineImage);
  const rawPrompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  const rawSystem = typeof body.systemInstruction === 'string' ? body.systemInstruction : '';
  if (rawPrompt.length > 120_000 || rawSystem.length > 80_000) {
    return {
      ok: false,
      status: 413,
      payload: {
        error: 'Cloud AI prompt payload exceeds maximum server size (120,000 chars). Local Gemini Nano remains unrestricted.',
        code: 'PROMPT_TOO_LARGE',
      },
    };
  }

  const prompt = rawPrompt || (inlineImage ? 'Analyze the attached image.' : '');
  if (!prompt) {
    return { ok: false, status: 400, payload: { error: 'Non-empty prompt or inlineImage is required.' } };
  }

  const permissions = getRolePermissions(db.sqlite, user.role);
  if (!permissions.can_compile) {
    return { ok: false, status: 403, payload: { error: 'Your role does not permit cloud AI execution.' } };
  }

  // Strictly enforce backend role-assigned model (any client-sent body.modelId is ignored)
  const assignedModelId =
    taskType === 'nano_fallback'
      ? permissions.fallback_model_id || cfg.fallbackModel
      : permissions.architect_model_id || cfg.architectModel;

  const modelRow =
    getAiModelRow(db.sqlite, assignedModelId) ?? getAiModelRow(db.sqlite, cfg.architectModel);
  if (!modelRow || modelRow.tier === 'local_free') {
    return { ok: false, status: 400, payload: { error: `Assigned role model "${assignedModelId}" is invalid.` } };
  }

  if ((modelRow.enabled ?? 1) !== 1) {
    return {
      ok: false,
      status: 403,
      payload: { error: `AI model "${modelRow.display_name}" is disabled by administrator.`, code: 'MODEL_DISABLED' },
    };
  }

  const isCarbon = modelRow.id === 'carbon-architect' || modelRow.requires_carbon_permission === 1;
  if (isCarbon && !permissions.can_use_carbon_models) {
    return {
      ok: false,
      status: 403,
      payload: { error: 'Assigned Carbon model requires Carbon VIP role permission.', code: 'CARBON_PERMISSION_REQUIRED' },
    };
  }

  const hasFirebaseServer = Boolean(cfg.firebaseApiKey && cfg.firebaseProjectId);
  const hasUpstreamKey = isCarbon
    ? Boolean(cfg.carbonApiKey || cfg.serverGeminiApiKey || hasFirebaseServer)
    : Boolean(cfg.serverGeminiApiKey || hasFirebaseServer);
  if (!hasUpstreamKey) {
    return {
      ok: false,
      status: 503,
      payload: { error: 'Server AI credentials are not configured.', code: 'SERVER_KEY_UNCONFIGURED' },
    };
  }

  const estInputTokens = Math.ceil((prompt.length + rawSystem.length) / 4);
  const requiredCredits = Math.max(
    modelRow.min_charge,
    Number(((estInputTokens / 1000) * modelRow.credits_per_1k_input).toFixed(4))
  );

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
    Number(globalUsage.spent || 0) + requiredCredits > maxDailyCredits + 1e-9
  ) {
    return {
      ok: false,
      status: 429,
      payload: { error: 'Daily global server AI budget reached. Local Gemini Nano ($0.00) remains active.', code: 'GLOBAL_DAILY_BUDGET_REACHED' },
    };
  }

  const velocity = checkUserCreditVelocity(db.sqlite, {
    userId: user.id,
    clientIp,
    permissions,
    minCharge: requiredCredits,
  });
  if (!velocity.allowed) {
    return {
      ok: false,
      status: 429,
      payload: { error: 'Credit spending velocity limit reached for your role.', code: 'CREDIT_LIMIT_EXCEEDED' },
    };
  }

  const wallet = ensureWallet(db.sqlite, user.id, permissions.initial_bonus_credits);
  if (wallet.totalBalance + 1e-9 < requiredCredits) {
    return {
      ok: false,
      status: 402,
      payload: {
        error: 'Insufficient credits for cloud AI request.',
        code: 'INSUFFICIENT_CREDITS',
        required: requiredCredits,
        available: wallet.totalBalance,
      },
    };
  }

  return {
    ok: true,
    prepared: {
      user,
      permissions,
      taskType,
      modelRow,
      isCarbon,
      prompt,
      systemInstruction: body.systemInstruction,
      responseJsonSchema: body.responseJsonSchema,
      inlineImage,
      gadgetId: typeof body.gadgetId === 'string' ? body.gadgetId : null,
    },
  };
}
