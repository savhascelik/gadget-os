import crypto from 'node:crypto';
import type { BackendEnv } from '../config/env.js';
import type { AppDatabase } from '../db/database.js';
import {
  createGuestUserAndSession,
  createSessionForUser,
  hashPassword,
  timingSafeSecretEquals,
  verifyPassword,
} from '../middleware/auth.js';
import { ensureWallet, grantCredits } from '../services/creditService.js';
import { getRolePermissions, normalizeUserRole } from '../services/rbacService.js';
import type { UserRecord, UserRole, UserSettings } from '../types.js';

export interface RawUserAuthRow {
  id: string;
  username: string | null;
  role: string;
  email: string | null;
  password_hash: string | null;
  password_salt: string | null;
  display_name: string;
  avatar_color: string | null;
  created_at: string;
}

export function rowToUserRecord(row: RawUserAuthRow): UserRecord {
  return {
    id: row.id,
    username: row.username ?? null,
    role: normalizeUserRole(row.role),
    email: row.email,
    displayName: row.display_name,
    avatarColor: row.avatar_color || '#10B981',
    createdAt: row.created_at,
  };
}

export function readUserSettings(db: AppDatabase, userId: string): UserSettings {
  const row = db.sqlite
    .prepare(`SELECT settings_json FROM users WHERE id = ?`)
    .get(userId) as { settings_json: string | null } | undefined;

  if (!row?.settings_json) return {};
  try {
    const parsed = JSON.parse(row.settings_json);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as UserSettings)
      : {};
  } catch {
    return {};
  }
}

export function buildAuthSessionBundle(db: AppDatabase, cfg: BackendEnv, user: UserRecord) {
  const normalizedRole = normalizeUserRole(user.role);
  const permissions = getRolePermissions(db.sqlite, normalizedRole);
  const wallet = ensureWallet(db.sqlite, user.id, permissions.initial_bonus_credits);
  const settings = readUserSettings(db, user.id);
  const quota = db.getQuotaStatus(user.id, normalizedRole, cfg.dailyCompileQuotaGuest);

  return {
    user: { ...user, role: normalizedRole },
    permissions,
    wallet,
    settings,
    quota,
  };
}

export function deriveCleanUsername(db: AppDatabase, emailPrefix: string): string {
  const base = emailPrefix
    .toLowerCase()
    .replace(/[^a-z0-9_.-]+/g, '')
    .slice(0, 20);
  const root = base.length >= 3 ? base : `user_${base || 'creator'}`;

  const exists = db.sqlite
    .prepare(`SELECT id FROM users WHERE LOWER(username) = LOWER(?)`)
    .get(root) as { id: string } | undefined;
  if (!exists) return root;

  return `${root.slice(0, 21)}_${crypto.randomBytes(2).toString('hex')}`;
}

export function validateJudgeInviteCode(
  db: AppDatabase,
  cfg: BackendEnv,
  rawCode: string
): { valid: boolean; bonusCredits: number } {
  const trimmed = rawCode.trim();
  if (!trimmed) return { valid: false, bonusCredits: 0 };

  if (timingSafeSecretEquals(trimmed, cfg.judgeInviteCode)) {
    return { valid: true, bonusCredits: cfg.judgeBonusCredits };
  }

  const codeHash = crypto.createHash('sha256').update(trimmed, 'utf8').digest('hex');
  const inviteRow = db.sqlite
    .prepare(
      `SELECT code_hash, bonus_credits, max_uses, uses_count
       FROM magic_invite_codes
       WHERE code_hash = ? AND active = 1`
    )
    .get(codeHash) as
    | { code_hash: string; bonus_credits: number; max_uses: number | null; uses_count: number }
    | undefined;

  if (!inviteRow) return { valid: false, bonusCredits: 0 };
  if (inviteRow.max_uses !== null && inviteRow.uses_count >= inviteRow.max_uses) {
    return { valid: false, bonusCredits: 0 };
  }

  db.sqlite
    .prepare(`UPDATE magic_invite_codes SET uses_count = uses_count + 1 WHERE code_hash = ?`)
    .run(codeHash);

  return {
    valid: true,
    bonusCredits: Number(inviteRow.bonus_credits || cfg.judgeBonusCredits),
  };
}

export function executeLegacyClaim(
  db: AppDatabase,
  cfg: BackendEnv,
  email: string,
  password: string,
  rawDisplayName: string | undefined,
  currentUser: UserRecord | null,
  currentToken: string | null
): { status: 200 | 401; payload: Record<string, unknown> } {
  const existing = db.sqlite
    .prepare(`SELECT * FROM users WHERE LOWER(email) = LOWER(?)`)
    .get(email) as RawUserAuthRow | undefined;

  if (existing) {
    if (
      !existing.password_hash ||
      !existing.password_salt ||
      !verifyPassword(password, existing.password_hash, existing.password_salt)
    ) {
      return { status: 401, payload: { error: 'Email is already claimed or credentials do not match.' } };
    }
    const token = createSessionForUser(db, existing.id, cfg.jwtSecret);
    const bundle = buildAuthSessionBundle(db, cfg, rowToUserRecord(existing));
    return { status: 200, payload: { claimed: false, signedIn: true, token, ...bundle } };
  }

  let targetUser = currentUser;
  let targetToken = currentToken;
  if (!targetUser || !targetToken) {
    const created = createGuestUserAndSession(db, cfg.jwtSecret, 'guest');
    targetUser = created.user;
    targetToken = created.token;
  }

  const { hashHex, saltHex } = hashPassword(password);
  const username = targetUser.username ?? deriveCleanUsername(db, email.split('@')[0]);
  const displayName =
    typeof rawDisplayName === 'string' && rawDisplayName.trim().length > 0
      ? rawDisplayName.trim().slice(0, 48)
      : email.split('@')[0];
  const nextRole: UserRole = targetUser.role === 'judge' ? 'judge' : 'member';

  db.sqlite
    .prepare(
      `UPDATE users
       SET username = ?, email = ?, password_hash = ?, password_salt = ?, display_name = ?, role = ?
       WHERE id = ?`
    )
    .run(username, email, hashHex, saltHex, displayName, nextRole, targetUser.id);

  if (nextRole !== 'judge') {
    grantCredits(db.sqlite, targetUser.id, cfg.signupBonusCredits, 'bonus', 'Account claim bonus');
  }

  const updatedUser: UserRecord = { ...targetUser, username, role: nextRole, email, displayName };
  const bundle = buildAuthSessionBundle(db, cfg, updatedUser);
  return { status: 200, payload: { claimed: true, signedIn: true, token: targetToken, ...bundle } };
}
