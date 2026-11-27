import type { DatabaseSync } from 'node:sqlite';

export function ensureColumn(
  sqlite: DatabaseSync,
  table: string,
  column: string,
  definition: string
): void {
  const columns = sqlite.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!columns.some((col) => col.name === column)) {
    sqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function runDatabaseMigrations(sqlite: DatabaseSync): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      role TEXT NOT NULL DEFAULT 'guest',
      email TEXT UNIQUE,
      password_hash TEXT,
      password_salt TEXT,
      display_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS gadgets (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      slug TEXT NOT NULL,
      share_slug TEXT UNIQUE,
      is_shared INTEGER NOT NULL DEFAULT 0,
      forked_from_slug TEXT,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      icon_name TEXT NOT NULL DEFAULT 'Box',
      version INTEGER NOT NULL DEFAULT 1,
      spec_json TEXT NOT NULL,
      window_state_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_gadgets_owner ON gadgets(owner_id);
    CREATE INDEX IF NOT EXISTS idx_gadgets_share_slug ON gadgets(share_slug);

    CREATE TABLE IF NOT EXISTS gadget_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gadget_id TEXT NOT NULL REFERENCES gadgets(id) ON DELETE CASCADE,
      version INTEGER NOT NULL,
      spec_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_gadget_versions_gadget ON gadget_versions(gadget_id);
    DELETE FROM gadget_versions
      WHERE id NOT IN (SELECT MAX(id) FROM gadget_versions GROUP BY gadget_id, version);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_gadget_versions_unique ON gadget_versions(gadget_id, version);

    CREATE TABLE IF NOT EXISTS telemetry_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT,
      event_type TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 1,
      estimated_usd_saved REAL NOT NULL DEFAULT 0,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      gadget_id TEXT,
      day_utc TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_telemetry_user_day ON telemetry_events(user_id, event_type, day_utc);
  `);

  ensureColumn(sqlite, 'users', 'username', 'TEXT');
  ensureColumn(sqlite, 'users', 'avatar_color', "TEXT NOT NULL DEFAULT '#10B981'");
  ensureColumn(sqlite, 'users', 'settings_json', "TEXT NOT NULL DEFAULT '{}'");
  ensureColumn(sqlite, 'users', 'normalized_email', 'TEXT');
  ensureColumn(sqlite, 'users', 'is_suspended', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(sqlite, 'users', 'suspension_reason', 'TEXT');
  ensureColumn(sqlite, 'users', 'registered_ip', 'TEXT');
  ensureColumn(sqlite, 'users', 'last_login_ip', 'TEXT');
  ensureColumn(sqlite, 'users', 'last_login_at', 'TEXT');
  ensureColumn(sqlite, 'users', 'failed_login_count', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(sqlite, 'users', 'locked_until', 'TEXT');

  sqlite.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(username);
    CREATE INDEX IF NOT EXISTS idx_users_norm_email ON users(normalized_email);
    CREATE INDEX IF NOT EXISTS idx_users_reg_ip ON users(registered_ip, created_at);
  `);

  ensureColumn(sqlite, 'gadgets', 'visibility', "TEXT NOT NULL DEFAULT 'private'");
  ensureColumn(sqlite, 'gadgets', 'unlisted_token', 'TEXT');
  ensureColumn(sqlite, 'gadgets', 'store_slug', 'TEXT');
  ensureColumn(sqlite, 'gadgets', 'category', "TEXT NOT NULL DEFAULT 'productivity'");
  ensureColumn(sqlite, 'gadgets', 'store_description', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(sqlite, 'gadgets', 'icon_media_id', 'TEXT');
  ensureColumn(sqlite, 'gadgets', 'screenshots_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(sqlite, 'gadgets', 'installs_count', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(sqlite, 'gadgets', 'author_display_name', "TEXT NOT NULL DEFAULT 'Creator'");

  sqlite.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_gadgets_unlisted_token ON gadgets(unlisted_token);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_gadgets_store_slug ON gadgets(store_slug);
    CREATE INDEX IF NOT EXISTS idx_gadgets_visibility_cat ON gadgets(visibility, category);
    UPDATE gadgets SET visibility = 'unlisted' WHERE is_shared = 1 AND visibility = 'private';
    UPDATE gadgets SET unlisted_token = share_slug
      WHERE visibility = 'unlisted' AND unlisted_token IS NULL AND share_slug IS NOT NULL;

    CREATE TABLE IF NOT EXISTS roles (
      slug TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      max_gadgets INTEGER NOT NULL DEFAULT 8,
      initial_bonus_credits REAL NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS role_permissions (
      role_slug TEXT NOT NULL REFERENCES roles(slug) ON DELETE CASCADE,
      permission_key TEXT NOT NULL,
      allowed INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (role_slug, permission_key)
    );
    CREATE TABLE IF NOT EXISTS magic_invite_codes (
      code_hash TEXT PRIMARY KEY,
      role_slug TEXT NOT NULL DEFAULT 'judge',
      bonus_credits REAL NOT NULL DEFAULT 1000,
      max_uses INTEGER,
      uses_count INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS credit_wallets (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      bonus_credits REAL NOT NULL DEFAULT 0,
      purchased_credits REAL NOT NULL DEFAULT 0,
      total_earned_bonus REAL NOT NULL DEFAULT 0,
      total_purchased REAL NOT NULL DEFAULT 0,
      total_spent REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS credit_transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      amount REAL NOT NULL,
      bonus_delta REAL NOT NULL DEFAULT 0,
      purchased_delta REAL NOT NULL DEFAULT 0,
      balance_after REAL NOT NULL,
      description TEXT NOT NULL,
      model_id TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_credit_tx_user ON credit_transactions(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS ai_models (
      id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      tier TEXT NOT NULL,
      credits_per_1k_input REAL NOT NULL DEFAULT 0,
      credits_per_1k_output REAL NOT NULL DEFAULT 0,
      min_charge REAL NOT NULL DEFAULT 0,
      requires_carbon_permission INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS ai_usage_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      model_id TEXT NOT NULL,
      task_type TEXT NOT NULL,
      source TEXT NOT NULL,
      prompt_tokens INTEGER NOT NULL DEFAULT 0,
      completion_tokens INTEGER NOT NULL DEFAULT 0,
      credits_charged REAL NOT NULL DEFAULT 0,
      credits_saved REAL NOT NULL DEFAULT 0,
      gadget_id TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ai_usage_user ON ai_usage_logs(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS media_assets (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      mime_type TEXT NOT NULL,
      byte_size INTEGER NOT NULL,
      width INTEGER NOT NULL DEFAULT 0,
      height INTEGER NOT NULL DEFAULT 0,
      file_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_media_owner ON media_assets(owner_id);
  `);

  ensureColumn(sqlite, 'roles', 'hourly_credit_limit', 'REAL NOT NULL DEFAULT -1');
  ensureColumn(sqlite, 'roles', 'daily_credit_limit', 'REAL NOT NULL DEFAULT -1');
  ensureColumn(sqlite, 'roles', 'max_daily_compiles', 'INTEGER NOT NULL DEFAULT 20');
  ensureColumn(sqlite, 'roles', 'architect_model_id', "TEXT NOT NULL DEFAULT 'gemini-3.8-flash'");
  ensureColumn(sqlite, 'roles', 'fallback_model_id', "TEXT NOT NULL DEFAULT 'gemini-3.5-flash-lite'");
  ensureColumn(sqlite, 'ai_models', 'enabled', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(sqlite, 'gadget_versions', 'user_prompt', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(sqlite, 'gadget_versions', 'assistant_note', "TEXT NOT NULL DEFAULT ''");

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS ai_jobs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role_slug TEXT NOT NULL,
      task_type TEXT NOT NULL,
      assigned_model_id TEXT NOT NULL,
      status TEXT NOT NULL,
      stage_message TEXT NOT NULL DEFAULT '',
      result_json TEXT,
      error_code TEXT,
      error_message TEXT,
      credits_charged REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      completed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_ai_jobs_user ON ai_jobs(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      value_type TEXT NOT NULL DEFAULT 'string',
      group_name TEXT NOT NULL DEFAULT 'general',
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS fraud_detection_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      ip_address TEXT,
      rule_key TEXT NOT NULL,
      severity TEXT NOT NULL,
      risk_score INTEGER NOT NULL DEFAULT 50,
      action_taken TEXT NOT NULL,
      details_json TEXT NOT NULL DEFAULT '{}',
      resolved_at TEXT,
      resolved_by TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_fraud_logs_created ON fraud_detection_logs(created_at DESC);

    CREATE TABLE IF NOT EXISTS blocked_ips (
      ip_address TEXT PRIMARY KEY,
      reason TEXT NOT NULL,
      expires_at TEXT,
      created_by TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS store_install_receipts (
      store_slug TEXT NOT NULL,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (store_slug, user_id)
    );
    CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id TEXT PRIMARY KEY,
      admin_user_id TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT,
      payload_json TEXT NOT NULL DEFAULT '{}',
      ip_address TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_logs(created_at DESC);

    UPDATE credit_wallets
    SET bonus_credits = 0, total_earned_bonus = 0
    WHERE bonus_credits > 0 AND total_spent = 0
      AND user_id IN (SELECT id FROM users WHERE role = 'guest');
  `);
}
