import type { DatabaseSync } from 'node:sqlite';
import type { BackendEnv } from '../config/env.js';
import type { RolePermissions, UserRole } from '../types.js';

interface RoleSeedSpec {
  slug: UserRole;
  displayName: string;
  maxGadgets: number;
  initialBonusCredits: number;
  hourlyCreditLimit: number;
  dailyCreditLimit: number;
  maxDailyCompiles: number;
  permissions: {
    can_run_local_nano: boolean;
    can_install_store_apps: boolean;
    can_compile: boolean;
    can_publish_store: boolean;
    can_use_carbon_models: boolean;
  };
}

export function normalizeUserRole(role: string | null | undefined): UserRole {
  switch (role) {
    case 'free_user':
    case 'member':
    case 'pro_user':
    case 'judge':
    case 'admin':
      return role;
    default:
      return 'guest';
  }
}

export function seedRolesAndPermissions(sqlite: DatabaseSync, cfg: BackendEnv): void {
  const specs: RoleSeedSpec[] = [
    {
      slug: 'guest',
      displayName: 'Guest Session',
      maxGadgets: 8,
      initialBonusCredits: cfg.guestBonusCredits,
      hourlyCreditLimit: 0,
      dailyCreditLimit: 0,
      maxDailyCompiles: 0,
      permissions: {
        can_run_local_nano: true,
        can_install_store_apps: true,
        can_compile: false,
        can_publish_store: false,
        can_use_carbon_models: false,
      },
    },
    {
      slug: 'free_user',
      displayName: 'Free Member',
      maxGadgets: 25,
      initialBonusCredits: cfg.signupBonusCredits,
      hourlyCreditLimit: 35,
      dailyCreditLimit: 50,
      maxDailyCompiles: 15,
      permissions: {
        can_run_local_nano: true,
        can_install_store_apps: true,
        can_compile: true,
        can_publish_store: true,
        can_use_carbon_models: false,
      },
    },
    {
      slug: 'member',
      displayName: 'Member',
      maxGadgets: 25,
      initialBonusCredits: cfg.signupBonusCredits,
      hourlyCreditLimit: 35,
      dailyCreditLimit: 50,
      maxDailyCompiles: 15,
      permissions: {
        can_run_local_nano: true,
        can_install_store_apps: true,
        can_compile: true,
        can_publish_store: true,
        can_use_carbon_models: false,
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
      permissions: {
        can_run_local_nano: true,
        can_install_store_apps: true,
        can_compile: true,
        can_publish_store: true,
        can_use_carbon_models: true,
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
      permissions: {
        can_run_local_nano: true,
        can_install_store_apps: true,
        can_compile: true,
        can_publish_store: true,
        can_use_carbon_models: true,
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
      permissions: {
        can_run_local_nano: true,
        can_install_store_apps: true,
        can_compile: true,
        can_publish_store: true,
        can_use_carbon_models: true,
      },
    },
  ];

  // One-time upgrade for legacy pre-Phase-12 DBs so old guest/free defaults are hardened once,
  // while subsequent server restarts preserve Admin Dashboard customizations via DO NOTHING.
  const migratedFlag = sqlite
    .prepare(`SELECT value FROM system_settings WHERE key = 'schema_phase12_roles_v1'`)
    .get() as { value: string } | undefined;
  const existingCount = sqlite.prepare(`SELECT COUNT(*) AS cnt FROM roles`).get() as { cnt: number };

  if (!migratedFlag && Number(existingCount.cnt) > 0) {
    const forceUpdateRole = sqlite.prepare(`
      INSERT INTO roles (
        slug, display_name, max_gadgets, initial_bonus_credits,
        hourly_credit_limit, daily_credit_limit, max_daily_compiles
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(slug) DO UPDATE SET
        display_name = excluded.display_name,
        max_gadgets = excluded.max_gadgets,
        initial_bonus_credits = excluded.initial_bonus_credits,
        hourly_credit_limit = excluded.hourly_credit_limit,
        daily_credit_limit = excluded.daily_credit_limit,
        max_daily_compiles = excluded.max_daily_compiles
    `);
    const forceUpdatePerm = sqlite.prepare(`
      INSERT INTO role_permissions (role_slug, permission_key, allowed)
      VALUES (?, ?, ?)
      ON CONFLICT(role_slug, permission_key) DO UPDATE SET allowed = excluded.allowed
    `);
    for (const spec of specs) {
      forceUpdateRole.run(
        spec.slug,
        spec.displayName,
        spec.maxGadgets,
        spec.initialBonusCredits,
        spec.hourlyCreditLimit,
        spec.dailyCreditLimit,
        spec.maxDailyCompiles
      );
      for (const [key, allowed] of Object.entries(spec.permissions)) {
        forceUpdatePerm.run(spec.slug, key, allowed ? 1 : 0);
      }
    }
  } else {
    const insertRole = sqlite.prepare(`
      INSERT INTO roles (
        slug, display_name, max_gadgets, initial_bonus_credits,
        hourly_credit_limit, daily_credit_limit, max_daily_compiles
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(slug) DO NOTHING
    `);
    const insertPerm = sqlite.prepare(`
      INSERT INTO role_permissions (role_slug, permission_key, allowed)
      VALUES (?, ?, ?)
      ON CONFLICT(role_slug, permission_key) DO NOTHING
    `);
    for (const spec of specs) {
      insertRole.run(
        spec.slug,
        spec.displayName,
        spec.maxGadgets,
        spec.initialBonusCredits,
        spec.hourlyCreditLimit,
        spec.dailyCreditLimit,
        spec.maxDailyCompiles
      );
      for (const [key, allowed] of Object.entries(spec.permissions)) {
        insertPerm.run(spec.slug, key, allowed ? 1 : 0);
      }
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
  const role = normalizeUserRole(rawRole);
  const lookupSlug = role === 'member' ? 'free_user' : role;

  const roleRow = sqlite
    .prepare(
      `SELECT max_gadgets, initial_bonus_credits, hourly_credit_limit, daily_credit_limit, max_daily_compiles
       FROM roles WHERE slug = ?`
    )
    .get(lookupSlug) as
    | {
        max_gadgets: number;
        initial_bonus_credits: number;
        hourly_credit_limit: number;
        daily_credit_limit: number;
        max_daily_compiles: number;
      }
    | undefined;

  const permRows = sqlite
    .prepare(`SELECT permission_key, allowed FROM role_permissions WHERE role_slug = ?`)
    .all(lookupSlug) as Array<{ permission_key: string; allowed: number }>;

  const map = new Map<string, boolean>();
  for (const p of permRows) {
    map.set(p.permission_key, p.allowed === 1);
  }

  return {
    role,
    can_run_local_nano: map.get('can_run_local_nano') ?? true,
    can_install_store_apps: map.get('can_install_store_apps') ?? true,
    can_compile: map.get('can_compile') ?? false,
    can_publish_store: map.get('can_publish_store') ?? false,
    can_use_carbon_models: map.get('can_use_carbon_models') ?? false,
    max_gadgets: Number(roleRow?.max_gadgets ?? 8),
    initial_bonus_credits: Number(roleRow?.initial_bonus_credits ?? 0),
    hourly_credit_limit: Number(roleRow?.hourly_credit_limit ?? 0),
    daily_credit_limit: Number(roleRow?.daily_credit_limit ?? 0),
    max_daily_compiles: Number(roleRow?.max_daily_compiles ?? 0),
  };
}
