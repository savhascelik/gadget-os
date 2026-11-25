import type { DatabaseSync } from 'node:sqlite';
import type { BackendEnv } from '../config/env.js';
import type { RolePermissions, UserRole } from '../types.js';

interface RoleSeedSpec {
  slug: UserRole;
  displayName: string;
  maxGadgets: number;
  initialBonusCredits: number;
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
      permissions: {
        can_run_local_nano: true,
        can_install_store_apps: true,
        can_compile: true,
        can_publish_store: false,
        can_use_carbon_models: false,
      },
    },
    {
      slug: 'free_user',
      displayName: 'Free Member',
      maxGadgets: 25,
      initialBonusCredits: cfg.signupBonusCredits,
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
      initialBonusCredits: 1500,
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
      initialBonusCredits: 50000,
      permissions: {
        can_run_local_nano: true,
        can_install_store_apps: true,
        can_compile: true,
        can_publish_store: true,
        can_use_carbon_models: true,
      },
    },
  ];

  const upsertRole = sqlite.prepare(`
    INSERT INTO roles (slug, display_name, max_gadgets, initial_bonus_credits)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(slug) DO UPDATE SET
      display_name = excluded.display_name,
      max_gadgets = excluded.max_gadgets,
      initial_bonus_credits = excluded.initial_bonus_credits
  `);

  const upsertPerm = sqlite.prepare(`
    INSERT INTO role_permissions (role_slug, permission_key, allowed)
    VALUES (?, ?, ?)
    ON CONFLICT(role_slug, permission_key) DO UPDATE SET allowed = excluded.allowed
  `);

  for (const spec of specs) {
    upsertRole.run(spec.slug, spec.displayName, spec.maxGadgets, spec.initialBonusCredits);
    for (const [key, allowed] of Object.entries(spec.permissions)) {
      upsertPerm.run(spec.slug, key, allowed ? 1 : 0);
    }
  }
}

export function getRolePermissions(sqlite: DatabaseSync, rawRole: string | null | undefined): RolePermissions {
  const role = normalizeUserRole(rawRole);
  const lookupSlug = role === 'member' ? 'free_user' : role;

  const roleRow = sqlite
    .prepare(`SELECT max_gadgets, initial_bonus_credits FROM roles WHERE slug = ?`)
    .get(lookupSlug) as { max_gadgets: number; initial_bonus_credits: number } | undefined;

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
    can_compile: map.get('can_compile') ?? true,
    can_publish_store: map.get('can_publish_store') ?? false,
    can_use_carbon_models: map.get('can_use_carbon_models') ?? false,
    max_gadgets: Number(roleRow?.max_gadgets ?? 8),
    initial_bonus_credits: Number(roleRow?.initial_bonus_credits ?? 0),
  };
}
