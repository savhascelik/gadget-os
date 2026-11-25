import type { DatabaseSync } from 'node:sqlite';
import type { BackendEnv } from '../config/env.js';
import type { BuiltInUserRole, RolePermissions, UserRole } from '../types.js';

export const ROLE_SLUG_REGEX = /^[a-z0-9_-]{2,32}$/;

export const PROTECTED_BUILTIN_ROLES = new Set<BuiltInUserRole>([
  'guest',
  'free_user',
  'member',
  'pro_user',
  'judge',
  'admin',
]);

export const ALL_PERMISSION_KEYS = [
  'can_run_local_nano',
  'can_install_store_apps',
  'can_compile',
  'can_publish_store',
  'can_use_carbon_models',
  'can_access_admin',
] as const;

export type PermissionKey = (typeof ALL_PERMISSION_KEYS)[number];

interface RoleSeedSpec {
  slug: BuiltInUserRole;
  displayName: string;
  maxGadgets: number;
  initialBonusCredits: number;
  hourlyCreditLimit: number;
  dailyCreditLimit: number;
  maxDailyCompiles: number;
  architectModelId: string;
  fallbackModelId: string;
  permissions: Record<PermissionKey, boolean>;
}

export function normalizeUserRole(role: string | null | undefined): UserRole {
  if (!role || typeof role !== 'string') return 'guest';
  const cleaned = role.trim().toLowerCase();
  if (!ROLE_SLUG_REGEX.test(cleaned)) return 'guest';
  return cleaned;
}

export function roleExists(sqlite: DatabaseSync, rawSlug: string | null | undefined): boolean {
  if (!rawSlug || typeof rawSlug !== 'string') return false;
  const cleaned = rawSlug.trim().toLowerCase();
  if (!ROLE_SLUG_REGEX.test(cleaned)) return false;
  return Boolean(sqlite.prepare(`SELECT slug FROM roles WHERE slug = ?`).get(cleaned));
}

export function getRoleDisplayName(sqlite: DatabaseSync, rawRole: string | null | undefined): string {
  const slug = normalizeUserRole(rawRole);
  const lookup = slug === 'member' ? 'free_user' : slug;
  const row = sqlite
    .prepare(`SELECT display_name FROM roles WHERE slug = ?`)
    .get(lookup) as { display_name: string } | undefined;
  if (row?.display_name) return row.display_name;
  return lookup === 'guest' ? 'Guest' : lookup;
}

export function seedRolesAndPermissions(sqlite: DatabaseSync, cfg: BackendEnv): void {
  const defaultArch = cfg.architectModel || 'gemini-3.8-flash';
  const defaultFb = cfg.fallbackModel || 'gemini-3.5-flash-lite';
  const judgeArch = cfg.carbonApiKey ? 'carbon-architect' : defaultArch;

  const specs: RoleSeedSpec[] = [
    {
      slug: 'guest',
      displayName: 'Guest Session',
      maxGadgets: 8,
      initialBonusCredits: cfg.guestBonusCredits,
      hourlyCreditLimit: 0,
      dailyCreditLimit: 0,
      maxDailyCompiles: 0,
      architectModelId: defaultArch,
      fallbackModelId: defaultFb,
      permissions: {
        can_run_local_nano: true,
        can_install_store_apps: true,
        can_compile: false,
        can_publish_store: false,
        can_use_carbon_models: false,
        can_access_admin: false,
      },
    },
    {
      slug: 'free_user',
      displayName: 'Free Member',
      maxGadgets: 25,
      initialBonusCredits: cfg.signupBonusCredits,
      hourlyCreditLimit: 120,
      dailyCreditLimit: 250,
      maxDailyCompiles: 15,
      architectModelId: defaultArch,
      fallbackModelId: defaultFb,
      permissions: {
        can_run_local_nano: true,
        can_install_store_apps: true,
        can_compile: true,
        can_publish_store: true,
        can_use_carbon_models: false,
        can_access_admin: false,
      },
    },
    {
      slug: 'member',
      displayName: 'Member',
      maxGadgets: 25,
      initialBonusCredits: cfg.signupBonusCredits,
      hourlyCreditLimit: 120,
      dailyCreditLimit: 250,
      maxDailyCompiles: 15,
      architectModelId: defaultArch,
      fallbackModelId: defaultFb,
      permissions: {
        can_run_local_nano: true,
        can_install_store_apps: true,
        can_compile: true,
        can_publish_store: true,
        can_use_carbon_models: false,
        can_access_admin: false,
      },
    },
    {
      slug: 'pro_user',
      displayName: 'Pro Creator',
      maxGadgets: 100,
      initialBonusCredits: 500,
      hourlyCreditLimit: 250,
      dailyCreditLimit: 1000,
      maxDailyCompiles: 60,
      architectModelId: defaultArch,
      fallbackModelId: defaultFb,
      permissions: {
        can_run_local_nano: true,
        can_install_store_apps: true,
        can_compile: true,
        can_publish_store: true,
        can_use_carbon_models: true,
        can_access_admin: false,
      },
    },
    {
      slug: 'judge',
      displayName: 'Judge VIP',
      maxGadgets: 200,
      initialBonusCredits: cfg.judgeBonusCredits,
      hourlyCreditLimit: 500,
      dailyCreditLimit: 2500,
      maxDailyCompiles: 100,
      architectModelId: judgeArch,
      fallbackModelId: defaultFb,
      permissions: {
        can_run_local_nano: true,
        can_install_store_apps: true,
        can_compile: true,
        can_publish_store: true,
        can_use_carbon_models: true,
        can_access_admin: false,
      },
    },
    {
      slug: 'admin',
      displayName: 'Administrator',
      maxGadgets: 999,
      initialBonusCredits: 10000,
      hourlyCreditLimit: -1,
      dailyCreditLimit: -1,
      maxDailyCompiles: -1,
      architectModelId: defaultArch,
      fallbackModelId: defaultFb,
      permissions: {
        can_run_local_nano: true,
        can_install_store_apps: true,
        can_compile: true,
        can_publish_store: true,
        can_use_carbon_models: true,
        can_access_admin: true,
      },
    },
  ];

  const migratedFlag = sqlite
    .prepare(`SELECT value FROM system_settings WHERE key = 'schema_phase12_roles_v1'`)
    .get() as { value: string } | undefined;
  const existingCount = sqlite.prepare(`SELECT COUNT(*) AS cnt FROM roles`).get() as { cnt: number };
  const isLegacyUpgrade = !migratedFlag && Number(existingCount.cnt) > 0;

  const upsertRole = sqlite.prepare(
    isLegacyUpgrade
      ? `INSERT INTO roles (
          slug, display_name, max_gadgets, initial_bonus_credits,
          hourly_credit_limit, daily_credit_limit, max_daily_compiles, architect_model_id, fallback_model_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(slug) DO UPDATE SET
          display_name = excluded.display_name, max_gadgets = excluded.max_gadgets,
          initial_bonus_credits = excluded.initial_bonus_credits,
          hourly_credit_limit = excluded.hourly_credit_limit, daily_credit_limit = excluded.daily_credit_limit,
          max_daily_compiles = excluded.max_daily_compiles`
      : `INSERT INTO roles (
          slug, display_name, max_gadgets, initial_bonus_credits,
          hourly_credit_limit, daily_credit_limit, max_daily_compiles, architect_model_id, fallback_model_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(slug) DO NOTHING`
  );
  const upsertPerm = sqlite.prepare(
    isLegacyUpgrade
      ? `INSERT INTO role_permissions (role_slug, permission_key, allowed) VALUES (?, ?, ?)
         ON CONFLICT(role_slug, permission_key) DO UPDATE SET allowed = excluded.allowed`
      : `INSERT INTO role_permissions (role_slug, permission_key, allowed) VALUES (?, ?, ?)
         ON CONFLICT(role_slug, permission_key) DO NOTHING`
  );

  for (const spec of specs) {
    upsertRole.run(
      spec.slug,
      spec.displayName,
      spec.maxGadgets,
      spec.initialBonusCredits,
      spec.hourlyCreditLimit,
      spec.dailyCreditLimit,
      spec.maxDailyCompiles,
      spec.architectModelId,
      spec.fallbackModelId
    );
    for (const [key, allowed] of Object.entries(spec.permissions)) {
      upsertPerm.run(spec.slug, key, allowed ? 1 : 0);
    }
  }

  sqlite
    .prepare(
      `INSERT INTO system_settings (key, value, value_type, group_name, updated_at)
       VALUES ('schema_phase12_roles_v1', 'true', 'boolean', 'internal', ?)
       ON CONFLICT(key) DO NOTHING`
    )
    .run(new Date().toISOString());
}

export function getRolePermissions(sqlite: DatabaseSync, rawRole: string | null | undefined): RolePermissions {
  const normalized = normalizeUserRole(rawRole);
  const lookupSlug = normalized === 'member' ? 'free_user' : normalized;

  const roleRow = sqlite
    .prepare(
      `SELECT slug, max_gadgets, initial_bonus_credits, hourly_credit_limit,
              daily_credit_limit, max_daily_compiles, architect_model_id, fallback_model_id
       FROM roles WHERE slug = ?`
    )
    .get(lookupSlug) as
    | {
        slug: string;
        max_gadgets: number;
        initial_bonus_credits: number;
        hourly_credit_limit: number;
        daily_credit_limit: number;
        max_daily_compiles: number;
        architect_model_id: string | null;
        fallback_model_id: string | null;
      }
    | undefined;

  const effectiveSlug = roleRow ? lookupSlug : 'guest';
  const permRows = sqlite
    .prepare(`SELECT permission_key, allowed FROM role_permissions WHERE role_slug = ?`)
    .all(effectiveSlug) as Array<{ permission_key: string; allowed: number }>;

  const map = new Map<string, boolean>();
  for (const p of permRows) {
    map.set(p.permission_key, p.allowed === 1);
  }

  return {
    role: roleRow ? normalized : 'guest',
    can_run_local_nano: map.get('can_run_local_nano') ?? true,
    can_install_store_apps: map.get('can_install_store_apps') ?? true,
    can_compile: map.get('can_compile') ?? false,
    can_publish_store: map.get('can_publish_store') ?? false,
    can_use_carbon_models: map.get('can_use_carbon_models') ?? false,
    can_access_admin: map.get('can_access_admin') ?? false,
    architect_model_id: roleRow?.architect_model_id || 'gemini-3.8-flash',
    fallback_model_id: roleRow?.fallback_model_id || 'gemini-3.5-flash-lite',
    max_gadgets: Number(roleRow?.max_gadgets ?? 8),
    initial_bonus_credits: Number(roleRow?.initial_bonus_credits ?? 0),
    hourly_credit_limit: Number(roleRow?.hourly_credit_limit ?? 0),
    daily_credit_limit: Number(roleRow?.daily_credit_limit ?? 0),
    max_daily_compiles: Number(roleRow?.max_daily_compiles ?? 0),
  };
}
