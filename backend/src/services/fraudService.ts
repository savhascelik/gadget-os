import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { RolePermissions } from '../types.js';
import { getSettingBool, getSettingInt } from './systemSettingsService.js';

const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com',
  'tempmail.com',
  '10minutemail.com',
  'guerrillamail.com',
  'yopmail.com',
  'trashmail.com',
  'sharklasers.com',
  'dispostable.com',
  'fakeinbox.com',
  'throwawaymail.com',
]);

const judgeFailuresByDb = new WeakMap<DatabaseSync, Map<string, number[]>>();

function getJudgeFailureMap(sqlite: DatabaseSync): Map<string, number[]> {
  let map = judgeFailuresByDb.get(sqlite);
  if (!map) {
    map = new Map();
    judgeFailuresByDb.set(sqlite, map);
  }
  return map;
}

export function normalizeEmailAddress(rawEmail: string): string {
  const clean = rawEmail.trim().toLowerCase();
  const atIdx = clean.lastIndexOf('@');
  if (atIdx <= 0) return clean;

  let local = clean.slice(0, atIdx);
  let domain = clean.slice(atIdx + 1);

  if (domain === 'googlemail.com') {
    domain = 'gmail.com';
  }
  const plusIdx = local.indexOf('+');
  if (plusIdx !== -1) {
    local = local.slice(0, plusIdx);
  }
  if (domain === 'gmail.com') {
    local = local.replace(/\./g, '');
  }
  return `${local}@${domain}`;
}

export function isDisposableEmail(rawEmail: string): boolean {
  const clean = rawEmail.trim().toLowerCase();
  const atIdx = clean.lastIndexOf('@');
  if (atIdx <= 0) return false;
  const domain = clean.slice(atIdx + 1);
  if (DISPOSABLE_DOMAINS.has(domain)) return true;
  for (const d of DISPOSABLE_DOMAINS) {
    if (domain.endsWith(`.${d}`)) return true;
  }
  return false;
}

export function logFraudEvent(
  sqlite: DatabaseSync,
  params: {
    userId?: string | null;
    ipAddress?: string | null;
    ruleKey: string;
    severity: 'low' | 'medium' | 'high' | 'critical';
    riskScore: number;
    actionTaken: string;
    details?: Record<string, unknown>;
  }
): string {
  const id = `frd_${crypto.randomBytes(10).toString('hex')}`;
  const now = new Date().toISOString();
  sqlite
    .prepare(
      `INSERT INTO fraud_detection_logs (
        id, user_id, ip_address, rule_key, severity, risk_score, action_taken, details_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      params.userId ?? null,
      params.ipAddress ?? null,
      params.ruleKey,
      params.severity,
      params.riskScore,
      params.actionTaken,
      JSON.stringify(params.details ?? {}),
      now
    );
  return id;
}

export function isIpBlocked(sqlite: DatabaseSync, ipAddress: string): boolean {
  if (!ipAddress) return false;
  const row = sqlite
    .prepare(`SELECT ip_address, expires_at FROM blocked_ips WHERE ip_address = ?`)
    .get(ipAddress) as { ip_address: string; expires_at: string | null } | undefined;
  if (!row) return false;
  if (!row.expires_at) return true;
  if (new Date(row.expires_at).getTime() > Date.now()) {
    return true;
  }
  sqlite.prepare(`DELETE FROM blocked_ips WHERE ip_address = ?`).run(ipAddress);
  return false;
}

export function blockIpAddress(
  sqlite: DatabaseSync,
  params: { ipAddress: string; reason: string; expiresAt: string | null; createdBy: string }
): void {
  const now = new Date().toISOString();
  sqlite
    .prepare(
      `INSERT INTO blocked_ips (ip_address, reason, expires_at, created_by, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(ip_address) DO UPDATE SET
         reason = excluded.reason,
         expires_at = excluded.expires_at,
         created_by = excluded.created_by,
         created_at = excluded.created_at`
    )
    .run(params.ipAddress, params.reason, params.expiresAt, params.createdBy, now);
}

export function recordFailedJudgeCodeAttempt(sqlite: DatabaseSync, clientIp: string): void {
  if (!getSettingBool(sqlite, 'fraud_detection_enabled', true)) return;
  const maxAttempts = getSettingInt(sqlite, 'judge_max_failed_attempts_ip', 5, 1);
  const windowMs = 15 * 60_000;
  const nowMs = Date.now();
  const map = getJudgeFailureMap(sqlite);
  const recent = (map.get(clientIp) ?? []).filter((ts) => nowMs - ts < windowMs);
  recent.push(nowMs);
  map.set(clientIp, recent);

  if (recent.length >= maxAttempts) {
    const expiresAt = new Date(nowMs + 60 * 60_000).toISOString();
    blockIpAddress(sqlite, {
      ipAddress: clientIp,
      reason: 'Repeated invalid judge invite code attempts',
      expiresAt,
      createdBy: 'fraud_engine',
    });
    logFraudEvent(sqlite, {
      ipAddress: clientIp,
      ruleKey: 'JUDGE_CODE_BRUTE_FORCE',
      severity: 'critical',
      riskScore: 90,
      actionTaken: 'ip_blocked_1h',
      details: { failedAttempts: recent.length, expiresAt },
    });
  }
}

export function checkDisposableEmailGuard(
  sqlite: DatabaseSync,
  params: { email: string; clientIp: string }
): { ok: true; normalizedEmail: string } | { ok: false; status: 422; payload: Record<string, unknown> } {
  const normalizedEmail = normalizeEmailAddress(params.email);
  if (getSettingBool(sqlite, 'block_disposable_emails', true) && isDisposableEmail(params.email)) {
    logFraudEvent(sqlite, {
      ipAddress: params.clientIp,
      ruleKey: 'DISPOSABLE_EMAIL_ATTEMPT',
      severity: 'medium',
      riskScore: 60,
      actionTaken: 'rejected_422',
      details: { email: params.email, normalizedEmail },
    });
    return {
      ok: false,
      status: 422,
      payload: {
        error: 'Disposable email addresses are not permitted.',
        code: 'DISPOSABLE_EMAIL_BLOCKED',
      },
    };
  }
  return { ok: true, normalizedEmail };
}

export function checkIpRegistrationCap(
  sqlite: DatabaseSync,
  params: { email: string; clientIp: string }
): { ok: true } | { ok: false; status: 429; payload: Record<string, unknown> } {
  if (getSettingBool(sqlite, 'fraud_detection_enabled', true) && params.clientIp) {
    const max24h = getSettingInt(sqlite, 'max_accounts_per_ip_24h', 2, 1);
    const maxTotal = getSettingInt(sqlite, 'max_accounts_per_ip_total', 3, 1);
    const since24h = new Date(Date.now() - 24 * 3600_000).toISOString();

    const row24h = sqlite
      .prepare(
        `SELECT COUNT(*) AS cnt FROM users
         WHERE registered_ip = ? AND role != 'guest' AND role != 'admin' AND created_at >= ?`
      )
      .get(params.clientIp, since24h) as { cnt: number };
    const rowTotal = sqlite
      .prepare(
        `SELECT COUNT(*) AS cnt FROM users
         WHERE registered_ip = ? AND role != 'guest' AND role != 'admin'`
      )
      .get(params.clientIp) as { cnt: number };

    const count24h = Number(row24h.cnt || 0);
    const countTotal = Number(rowTotal.cnt || 0);

    if (count24h >= max24h || countTotal >= maxTotal) {
      logFraudEvent(sqlite, {
        ipAddress: params.clientIp,
        ruleKey: 'MULTI_ACCOUNT_IP',
        severity: 'high',
        riskScore: 80,
        actionTaken: 'rejected_429',
        details: { email: params.email, count24h, max24h, countTotal, maxTotal },
      });
      return {
        ok: false,
        status: 429,
        payload: {
          error: 'Maximum account registrations reached from your network. Try again later.',
          code: 'IP_REGISTRATION_LIMIT',
        },
      };
    }
  }

  return { ok: true };
}

export function checkUserCreditVelocity(
  sqlite: DatabaseSync,
  params: {
    userId: string;
    clientIp: string;
    permissions: RolePermissions;
    minCharge: number;
  }
): { allowed: true } | { allowed: false } {
  const { hourly_credit_limit: hourlyLimit, daily_credit_limit: dailyLimit } = params.permissions;
  if (hourlyLimit < 0 && dailyLimit < 0) {
    return { allowed: true };
  }

  const nowMs = Date.now();
  const since1h = new Date(nowMs - 3600_000).toISOString();
  const since24h = new Date(nowMs - 24 * 3600_000).toISOString();

  const row1h = sqlite
    .prepare(
      `SELECT COALESCE(SUM(credits_charged), 0) AS spent
       FROM ai_usage_logs WHERE user_id = ? AND created_at >= ?`
    )
    .get(params.userId, since1h) as { spent: number };
  const row24h = sqlite
    .prepare(
      `SELECT COALESCE(SUM(credits_charged), 0) AS spent
       FROM ai_usage_logs WHERE user_id = ? AND created_at >= ?`
    )
    .get(params.userId, since24h) as { spent: number };

  const spent1h = Number(row1h.spent || 0);
  const spent24h = Number(row24h.spent || 0);

  const hourlyExceeded =
    hourlyLimit >= 0 && (spent1h >= hourlyLimit || spent1h + params.minCharge > hourlyLimit + 1e-9);
  const dailyExceeded =
    dailyLimit >= 0 && (spent24h >= dailyLimit || spent24h + params.minCharge > dailyLimit + 1e-9);

  if (hourlyExceeded || dailyExceeded) {
    logFraudEvent(sqlite, {
      userId: params.userId,
      ipAddress: params.clientIp,
      ruleKey: 'CREDIT_VELOCITY_LIMIT',
      severity: 'medium',
      riskScore: 65,
      actionTaken: 'rejected_429',
      details: { spent1h, hourlyLimit, spent24h, dailyLimit, minCharge: params.minCharge },
    });
    return { allowed: false };
  }

  return { allowed: true };
}
