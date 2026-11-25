import type { DatabaseSync } from 'node:sqlite';

export function ensureColumn(
  sqlite: DatabaseSync,
  table: string,
  column: string,
  definition: string
): void {
  const columns = sqlite.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  const exists = columns.some((col) => col.name === column);
  if (!exists) {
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

  // Phase 6 idempotent column upgrades for live SQLite databases
  ensureColumn(sqlite, 'users', 'username', 'TEXT');
  ensureColumn(sqlite, 'users', 'avatar_color', "TEXT NOT NULL DEFAULT '#10B981'");
  ensureColumn(sqlite, 'users', 'settings_json', "TEXT NOT NULL DEFAULT '{}'");
  sqlite.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(username);`);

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

    UPDATE gadgets
    SET visibility = 'unlisted'
    WHERE is_shared = 1 AND visibility = 'private';

    UPDATE gadgets
    SET unlisted_token = share_slug
    WHERE visibility = 'unlisted' AND unlisted_token IS NULL AND share_slug IS NOT NULL;
  `);

  // Phase 6 RBAC, Dual-Bucket Economy, AI Usage & Media tables
  sqlite.exec(`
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
      bonus_credits REAL NOT NULL DEFAULT 10000,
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
}
