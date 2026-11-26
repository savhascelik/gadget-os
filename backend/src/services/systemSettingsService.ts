import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { BackendEnv } from '../config/env.js';
import { hashPassword } from '../middleware/auth.js';
import { ensureWallet } from './creditService.js';
import { normalizeEmailAddress } from './fraudService.js';

export interface SystemSettingRecord {
  key: string;
  value: string;
  valueType: 'boolean' | 'number' | 'string';
  groupName: string;
  updatedAt: string;
}

interface DefaultSettingSeed {
  key: string;
  value: string;
  valueType: 'boolean' | 'number' | 'string';
  groupName: 'fraud' | 'rate_limit' | 'economy';
}

export function seedSystemSettings(sqlite: DatabaseSync, cfg: BackendEnv): void {
  const defaults: DefaultSettingSeed[] = [
    { key: 'fraud_detection_enabled', value: 'true', valueType: 'boolean', groupName: 'fraud' },
    { key: 'suspicious_auto_suspend', value: 'true', valueType: 'boolean', groupName: 'fraud' },
    { key: 'max_accounts_per_ip_24h', value: '2', valueType: 'number', groupName: 'fraud' },
    { key: 'max_accounts_per_ip_total', value: '3', valueType: 'number', groupName: 'fraud' },
    { key: 'login_max_failed_attempts', value: '5', valueType: 'number', groupName: 'fraud' },
    { key: 'login_lockout_minutes', value: '15', valueType: 'number', groupName: 'fraud' },
    { key: 'judge_max_failed_attempts_ip', value: '5', valueType: 'number', groupName: 'fraud' },
    { key: 'block_disposable_emails', value: 'true', valueType: 'boolean', groupName: 'fraud' },
    { key: 'rl_auth_sensitive_per_min', value: '10', valueType: 'number', groupName: 'rate_limit' },
    { key: 'rl_auth_judge_per_15m', value: '5', valueType: 'number', groupName: 'rate_limit' },
    { key: 'rl_auth_session_per_min', value: '30', valueType: 'number', groupName: 'rate_limit' },
    { key: 'rl_ai_cloud_user_per_min', value: '10', valueType: 'number', groupName: 'rate_limit' },
    { key: 'rl_ai_cloud_ip_per_min', value: '20', valueType: 'number', groupName: 'rate_limit' },
    { key: 'rl_store_mutation_per_min', value: '15', valueType: 'number', groupName: 'rate_limit' },
    { key: 'rl_realtime_poll_per_min', value: '300', valueType: 'number', groupName: 'rate_limit' },
    { key: 'rl_api_general_per_min', value: '90', valueType: 'number', groupName: 'rate_limit' },
    {
      key: 'judge_default_bonus_credits',
      value: String(cfg.judgeBonusCredits),
      valueType: 'number',
      groupName: 'economy',
    },
    {
      key: 'max_daily_server_ai_calls',
      value: String(Number.parseInt(process.env.MAX_DAILY_SERVER_AI_CALLS ?? '300', 10) || 300),
      valueType: 'number',
      groupName: 'economy',
    },
    {
      key: 'max_daily_server_credits',
      value: String(Number.parseFloat(process.env.MAX_DAILY_SERVER_CREDITS ?? '2000') || 2000),
      valueType: 'number',
      groupName: 'economy',
    },
  ];

  const now = new Date().toISOString();
  const stmt = sqlite.prepare(`
    INSERT INTO system_settings (key, value, value_type, group_name, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(key) DO NOTHING
  `);

  for (const s of defaults) {
    stmt.run(s.key, s.value, s.valueType, s.groupName, now);
  }
}

export function bootstrapAdminUser(sqlite: DatabaseSync, cfg: BackendEnv): void {
  const email = cfg.adminEmail.trim().toLowerCase();
  const password = cfg.adminPassword;
  if (!email || !email.includes('@') || password.length < 8) {
    return;
  }

  const normalizedEmail = normalizeEmailAddress(email);
  const rawUser = cfg.adminUsername.trim() || email.split('@')[0] || 'admin';
  const username = rawUser.replace(/[^a-zA-Z0-9_.-]+/g, '').slice(0, 28) || 'admin';
  const { hashHex, saltHex } = hashPassword(password);
  const now = new Date().toISOString();

  const existing = sqlite
    .prepare(
      `SELECT id FROM users
       WHERE LOWER(email) = LOWER(?) OR normalized_email = ? OR LOWER(username) = LOWER(?)
       LIMIT 1`
    )
    .get(email, normalizedEmail, username) as { id: string } | undefined;

  if (existing) {
    sqlite
      .prepare(
        `UPDATE users
         SET username = ?, role = 'admin', email = ?, normalized_email = ?,
             password_hash = ?, password_salt = ?, is_suspended = 0,
             suspension_reason = NULL, failed_login_count = 0, locked_until = NULL
         WHERE id = ?`
      )
      .run(username, email, normalizedEmail, hashHex, saltHex, existing.id);
    ensureWallet(sqlite, existing.id, 10000, 'Administrator workspace credits');
    return;
  }

  const id = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  sqlite
    .prepare(
      `INSERT INTO users (
        id, username, role, email, normalized_email, password_hash, password_salt,
        display_name, avatar_color, settings_json, created_at
      ) VALUES (?, ?, 'admin', ?, ?, ?, ?, ?, '#10B981', '{}', ?)`
    )
    .run(id, username, email, normalizedEmail, hashHex, saltHex, username, now);
  ensureWallet(sqlite, id, 10000, 'Administrator workspace credits');
}

export function getSettingBool(sqlite: DatabaseSync, key: string, fallback: boolean): boolean {
  const row = sqlite
    .prepare(`SELECT value FROM system_settings WHERE key = ?`)
    .get(key) as { value: string } | undefined;
  if (!row) return fallback;
  const v = row.value.trim().toLowerCase();
  if (v === 'true' || v === '1') return true;
  if (v === 'false' || v === '0') return false;
  return fallback;
}

export function getSettingInt(
  sqlite: DatabaseSync,
  key: string,
  fallback: number,
  min = 0
): number {
  const row = sqlite
    .prepare(`SELECT value FROM system_settings WHERE key = ?`)
    .get(key) as { value: string } | undefined;
  if (!row) return fallback;
  const parsed = Number.parseInt(row.value.trim(), 10);
  return Number.isFinite(parsed) && parsed >= min ? parsed : fallback;
}

export function getSettingFloat(
  sqlite: DatabaseSync,
  key: string,
  fallback: number,
  min = 0
): number {
  const row = sqlite
    .prepare(`SELECT value FROM system_settings WHERE key = ?`)
    .get(key) as { value: string } | undefined;
  if (!row) return fallback;
  const parsed = Number.parseFloat(row.value.trim());
  return Number.isFinite(parsed) && parsed >= min ? parsed : fallback;
}

export function listAllSettings(sqlite: DatabaseSync): SystemSettingRecord[] {
  const rows = sqlite
    .prepare(
      `SELECT key, value, value_type, group_name, updated_at
       FROM system_settings
       WHERE group_name != 'internal'
       ORDER BY group_name ASC, key ASC`
    )
    .all() as Array<{
    key: string;
    value: string;
    value_type: string;
    group_name: string;
    updated_at: string;
  }>;

  return rows.map((r) => ({
    key: r.key,
    value: r.value,
    valueType:
      r.value_type === 'boolean' || r.value_type === 'number' ? r.value_type : 'string',
    groupName: r.group_name,
    updatedAt: r.updated_at,
  }));
}

export function updateSettingsBatch(
  sqlite: DatabaseSync,
  updates: Record<string, string | number | boolean>
): SystemSettingRecord[] {
  const now = new Date().toISOString();
  const stmt = sqlite.prepare(`
    INSERT INTO system_settings (key, value, value_type, group_name, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updated_at = excluded.updated_at
  `);

  for (const [key, rawVal] of Object.entries(updates)) {
    if (!key || key.startsWith('schema_') || key.length > 80) continue;
    const valType =
      typeof rawVal === 'boolean' ? 'boolean' : typeof rawVal === 'number' ? 'number' : 'string';
    const groupName = key.startsWith('rl_')
      ? 'rate_limit'
      : key.includes('bonus')
        ? 'economy'
        : 'fraud';
    stmt.run(key, String(rawVal), valType, groupName, now);
  }

  return listAllSettings(sqlite);
}
