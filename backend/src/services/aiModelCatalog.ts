import type { DatabaseSync } from 'node:sqlite';
import type { BackendEnv } from '../config/env.js';
import type { AiModelCatalogItem, RolePermissions } from '../types.js';

export interface RawAiModelRow {
  id: string;
  display_name: string;
  tier: 'local_free' | 'standard_cloud' | 'carbon_vip';
  credits_per_1k_input: number;
  credits_per_1k_output: number;
  min_charge: number;
  requires_carbon_permission: number;
  enabled: number;
  sort_order: number;
}

export function roundModelCredits(val: number): number {
  return Math.round(val * 10000) / 10000;
}

export function seedAiModels(sqlite: DatabaseSync, cfg: BackendEnv): void {
  const models: RawAiModelRow[] = [
    {
      id: 'gemini-nano-local',
      display_name: 'Gemini Nano 3B (On-Device)',
      tier: 'local_free',
      credits_per_1k_input: 0,
      credits_per_1k_output: 0,
      min_charge: 0,
      requires_carbon_permission: 0,
      enabled: 1,
      sort_order: 1,
    },
    {
      id: 'gemini-3.5-flash-lite',
      display_name: 'Gemini 3.5 Flash Lite',
      tier: 'standard_cloud',
      credits_per_1k_input: 0.25,
      credits_per_1k_output: 0.75,
      min_charge: 1.0,
      requires_carbon_permission: 0,
      enabled: 1,
      sort_order: 2,
    },
    {
      id: 'gemini-3.5-flash',
      display_name: 'Gemini 3.5 Flash',
      tier: 'standard_cloud',
      credits_per_1k_input: 0.6,
      credits_per_1k_output: 1.8,
      min_charge: 2.5,
      requires_carbon_permission: 0,
      enabled: 1,
      sort_order: 3,
    },
    {
      id: 'gemini-3.8-flash',
      display_name: 'Gemini 3.8 Flash Architect',
      tier: 'standard_cloud',
      credits_per_1k_input: 1.0,
      credits_per_1k_output: 3.0,
      min_charge: 4.0,
      requires_carbon_permission: 0,
      enabled: 1,
      sort_order: 4,
    },
    {
      id: 'carbon-architect',
      display_name: cfg.carbonDisplayName,
      tier: 'carbon_vip',
      credits_per_1k_input: 2.0,
      credits_per_1k_output: 6.0,
      min_charge: 8.0,
      requires_carbon_permission: 1,
      enabled: 1,
      sort_order: 5,
    },
  ];

  const stmt = sqlite.prepare(`
    INSERT INTO ai_models (
      id, display_name, tier, credits_per_1k_input, credits_per_1k_output,
      min_charge, requires_carbon_permission, enabled, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO NOTHING
  `);

  for (const m of models) {
    stmt.run(
      m.id,
      m.display_name,
      m.tier,
      m.credits_per_1k_input,
      m.credits_per_1k_output,
      m.min_charge,
      m.requires_carbon_permission,
      m.enabled,
      m.sort_order
    );
  }
}

export function getAiModelRow(sqlite: DatabaseSync, modelId: string): RawAiModelRow | undefined {
  return sqlite.prepare(`SELECT * FROM ai_models WHERE id = ?`).get(modelId) as RawAiModelRow | undefined;
}

export function calculateTokenCreditCost(
  model: RawAiModelRow,
  promptTokens: number,
  completionTokens: number
): number {
  if (
    model.min_charge === 0 &&
    model.credits_per_1k_input === 0 &&
    model.credits_per_1k_output === 0
  ) {
    return 0;
  }
  const safeIn = Math.max(0, promptTokens);
  const safeOut = Math.max(0, completionTokens);
  const tokenCost =
    (safeIn / 1000) * model.credits_per_1k_input +
    (safeOut / 1000) * model.credits_per_1k_output;
  return roundModelCredits(Math.max(model.min_charge, tokenCost));
}

export function listModelCatalogForPermissions(
  sqlite: DatabaseSync,
  cfg: BackendEnv,
  permissions: RolePermissions
): AiModelCatalogItem[] {
  const rows = sqlite
    .prepare(`SELECT * FROM ai_models ORDER BY sort_order ASC`)
    .all() as unknown as RawAiModelRow[];

  const hasFirebaseServerLogic = Boolean(cfg.firebaseApiKey && cfg.firebaseProjectId);

  return rows.map((m) => {
    const isEnabled = (m.enabled ?? 1) === 1;
    const requiresCarbon = m.requires_carbon_permission === 1;
    const rolePermitted =
      m.tier === 'local_free'
        ? permissions.can_run_local_nano
        : requiresCarbon
          ? permissions.can_compile && permissions.can_use_carbon_models
          : permissions.can_compile;

    const serverSponsoredAvailable =
      m.tier === 'local_free'
        ? true
        : requiresCarbon
          ? Boolean(cfg.carbonApiKey || cfg.serverGeminiApiKey || hasFirebaseServerLogic)
          : Boolean(cfg.serverGeminiApiKey || hasFirebaseServerLogic);

    return {
      id: m.id,
      displayName: m.display_name,
      tier: m.tier,
      creditsPer1kInput: m.credits_per_1k_input,
      creditsPer1kOutput: m.credits_per_1k_output,
      minCharge: m.min_charge,
      requiresCarbonPermission: requiresCarbon,
      enabled: isEnabled,
      unlockedForUser: isEnabled && rolePermitted,
      serverSponsoredAvailable,
    };
  });
}
