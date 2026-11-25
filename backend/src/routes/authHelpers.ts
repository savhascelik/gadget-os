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
import {
  checkDisposableEmailGuard,
  checkIpRegistrationCap,
  logFraudEvent,
  normalizeEmailAddress,
} from '../services/fraudService.js';
import { getRolePermissions, normalizeUserRole } from '../services/rbacService.js';
import { getSettingBool, getSettingInt } from '../services/systemSettingsService.js';
import type { UserRecord, UserRole, UserSettings } from '../types.js';

export interface RawUserAuthRow {
  id: string;
  username: string | null;
  role: string;
  email: string | null;
  normalized_email: string | null;
  password_hash: string | null;
  password_salt: string | null;
  display_name: string;
  avatar_color: string | null;
  is_suspended: number;
  suspension_reason: string | null;
  failed_login_count: number;
  locked_until: string | null;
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
  return { user: { ...user, role: normalizedRole }, permissions, wallet, settings, quota };
}

export function deriveCleanUsername(db: AppDatabase, emailPrefix: string): string {
  const base = emailPrefix.toLowerCase().replace(/[^a-z0-9_.-]+/g, '').slice(0, 20);
  const root = base.length >= 3 ? base : `user_${base || 'creator'}`;
  const exists = db.sqlite
    .prepare(`SELECT id FROM users WHERE LOWER(username) = LOWER(?)`)
    .get(root);
  return exists ? `${root.slice(0, 21)}_${crypto.randomBytes(2).toString('hex')}` : root;
}

export function authenticateAccountWithLockout(
  db: AppDatabase,
  identifier: string,
  password: string,
  clientIp: string
):
  | { ok: true; account: RawUserAuthRow }
  | { ok: false; status: 401 | 403 | 423; payload: Record<string, unknown> } {
  const normCandidate = identifier.includes('@')
    ? normalizeEmailAddress(identifier)
    : identifier.toLowerCase();
  const account = db.sqlite
    .prepare(
      `SELECT * FROM users
       WHERE LOWER(email) = LOWER(?) OR normalized_email = ? OR LOWER(username) = LOWER(?) LIMIT 1`
    )
    .get(identifier, normCandidate, identifier) as RawUserAuthRow | undefined;

  if (!account) return { ok: false, status: 401, payload: { error: 'Invalid credentials.' } };
  if (Number(account.is_suspended || 0) === 1) {
    return {
      ok: false,
      status: 403,
      payload: { error: 'This account has been suspended.', code: 'ACCOUNT_SUSPENDED' },
    };
  }
  if (account.locked_until && new Date(account.locked_until).getTime() > Date.now()) {
    return {
      ok: false,
      status: 423,
      payload: {
        error: 'Account temporarily locked due to multiple failed sign-in attempts.',
        code: 'ACCOUNT_LOCKED',
        lockedUntil: account.locked_until,
      },
    };
  }

  const validPw =
    Boolean(account.password_hash) &&
    Boolean(account.password_salt) &&
    verifyPassword(password, account.password_hash!, account.password_salt!);

  if (!validPw) {
    const nextFailed = Number(account.failed_login_count || 0) + 1;
    const maxFailed = getSettingInt(db.sqlite, 'login_max_failed_attempts', 5, 1);
    const lockMins = getSettingInt(db.sqlite, 'login_lockout_minutes', 15, 1);

    if (getSettingBool(db.sqlite, 'fraud_detection_enabled', true) && nextFailed >= maxFailed) {
      const lockedUntil = new Date(Date.now() + lockMins * 60_000).toISOString();
      db.sqlite
        .prepare(`UPDATE users SET failed_login_count = 0, locked_until = ? WHERE id = ?`)
        .run(lockedUntil, account.id);
      logFraudEvent(db.sqlite, {
        userId: account.id,
        ipAddress: clientIp,
        ruleKey: 'BRUTE_FORCE_LOGIN',
        severity: 'high',
        riskScore: 75,
        actionTaken: 'account_locked',
        details: { identifier, attempts: nextFailed, lockedUntil },
      });
      return {
        ok: false,
        status: 423,
        payload: {
          error: 'Account temporarily locked due to multiple failed sign-in attempts.',
          code: 'ACCOUNT_LOCKED',
          lockedUntil,
        },
      };
    }

    db.sqlite.prepare(`UPDATE users SET failed_login_count = ? WHERE id = ?`).run(nextFailed, account.id);
    return { ok: false, status: 401, payload: { error: 'Invalid credentials.' } };
  }

  db.sqlite
    .prepare(
      `UPDATE users SET failed_login_count = 0, locked_until = NULL, last_login_ip = ?, last_login_at = ? WHERE id = ?`
    )
    .run(clientIp, new Date().toISOString(), account.id);
  return { ok: true, account };
}

export function validateJudgeInviteCode(
  db: AppDatabase,
  cfg: BackendEnv,
  rawCode: string
): { valid: boolean; roleSlug: UserRole; bonusCredits: number; codeHash: string | null } {
  const trimmed = rawCode.trim();
  if (!trimmed) return { valid: false, roleSlug: 'guest', bonusCredits: 0, codeHash: null };

  const defaultJudgeBonus = getRolePermissions(db.sqlite, 'judge').initial_bonus_credits;
  if (timingSafeSecretEquals(trimmed, cfg.judgeInviteCode)) {
    return { valid: true, roleSlug: 'judge', bonusCredits: defaultJudgeBonus, codeHash: null };
  }

  const codeHash = crypto.createHash('sha256').update(trimmed, 'utf8').digest('hex');
  const inviteRow = db.sqlite
    .prepare(
      `SELECT role_slug, bonus_credits, max_uses, uses_count
       FROM magic_invite_codes WHERE code_hash = ? AND active = 1`
    )
    .get(codeHash) as
    | { role_slug: string; bonus_credits: number; max_uses: number | null; uses_count: number }
    | undefined;

  if (!inviteRow || (inviteRow.max_uses !== null && inviteRow.uses_count >= inviteRow.max_uses)) {
    return { valid: false, roleSlug: 'guest', bonusCredits: 0, codeHash: null };
  }

  const roleSlug = normalizeUserRole(inviteRow.role_slug || 'judge');
  const roleBonus = getRolePermissions(db.sqlite, roleSlug).initial_bonus_credits;
  return {
    valid: true,
    roleSlug,
    bonusCredits: Number(inviteRow.bonus_credits ?? roleBonus),
    codeHash,
  };
}

export function consumeInviteCodeUse(db: AppDatabase, codeHash: string | null): void {
  if (!codeHash) return;
  db.sqlite
    .prepare(`UPDATE magic_invite_codes SET uses_count = uses_count + 1 WHERE code_hash = ?`)
    .run(codeHash);
}

export function executeLegacyClaim(
  db: AppDatabase,
  cfg: BackendEnv,
  email: string,
  password: string,
  rawDisplayName: string | undefined,
  currentUser: UserRecord | null,
  currentToken: string | null,
  clientIp: string
): { status: 200 | 401 | 403 | 422 | 423 | 429; payload: Record<string, unknown> } {
  const normEmail = normalizeEmailAddress(email);
  const existing = db.sqlite
    .prepare(`SELECT id FROM users WHERE LOWER(email) = LOWER(?) OR normalized_email = ? LIMIT 1`)
    .get(email, normEmail);

  if (existing) {
    const auth = authenticateAccountWithLockout(db, email, password, clientIp);
    if (!auth.ok) {
      return auth.status === 401
        ? { status: 401, payload: { error: 'Email is already claimed or credentials do not match.' } }
        : { status: auth.status, payload: auth.payload };
    }
    const token = createSessionForUser(db, auth.account.id, cfg.jwtSecret);
    return { status: 200, payload: { claimed: false, signedIn: true, token, ...buildAuthSessionBundle(db, cfg, rowToUserRecord(auth.account)) } };
  }

  const dispCheck = checkDisposableEmailGuard(db.sqlite, { email, clientIp });
  if (!dispCheck.ok) return { status: dispCheck.status, payload: dispCheck.payload };
  const ipCap = checkIpRegistrationCap(db.sqlite, { email, clientIp });
  if (!ipCap.ok) return { status: ipCap.status, payload: ipCap.payload };

  let targetUser = currentUser;
  let targetToken = currentToken;
  if (!targetUser || !targetToken) {
    const created = createGuestUserAndSession(db, cfg.jwtSecret, 'guest', undefined, undefined, clientIp);
    targetUser = created.user;
    targetToken = created.token;
  }

  const { hashHex, saltHex } = hashPassword(password);
  const username = targetUser.username ?? deriveCleanUsername(db, email.split('@')[0]);
  const displayName =
    typeof rawDisplayName === 'string' && rawDisplayName.trim().length > 0
      ? rawDisplayName.trim().slice(0, 48)
      : email.split('@')[0];
  const currentPerms = getRolePermissions(db.sqlite, targetUser.role);
  const preservePrivilegedRole = currentPerms.can_compile;
  const nextRole: UserRole = preservePrivilegedRole ? targetUser.role : 'member';
  const now = new Date().toISOString();

  db.sqlite
    .prepare(
      `UPDATE users SET username = ?, email = ?, normalized_email = ?, password_hash = ?, password_salt = ?,
       display_name = ?, role = ?, registered_ip = ?, last_login_ip = ?, last_login_at = ? WHERE id = ?`
    )
    .run(username, email, normEmail, hashHex, saltHex, displayName, nextRole, clientIp, clientIp, now, targetUser.id);

  if (!preservePrivilegedRole) {
    grantCredits(db.sqlite, targetUser.id, getRolePermissions(db.sqlite, 'free_user').initial_bonus_credits, 'bonus', 'Account claim bonus');
  }

  const updatedUser: UserRecord = { ...targetUser, username, role: nextRole, email, displayName };
  return { status: 200, payload: { claimed: true, signedIn: true, token: targetToken, ...buildAuthSessionBundle(db, cfg, updatedUser) } };
}
