import type { Context, Next } from 'hono';
import type { AppDatabase } from '../db/database.js';
import { isIpBlocked } from '../services/fraudService.js';
import {
  getRateLimitEngine,
  type RateLimitBucket,
  type RateLimitCheckResult,
} from '../services/rateLimitService.js';
import { getSettingInt } from '../services/systemSettingsService.js';
import type { AuthVariables } from './auth.js';

export function extractClientIp(c: Context): string {
  const cfIp = c.req.header('CF-Connecting-IP')?.trim();
  if (cfIp) return cfIp.slice(0, 64);

  const realIp = c.req.header('X-Real-IP')?.trim();
  if (realIp) return realIp.slice(0, 64);

  const xff = c.req.header('X-Forwarded-For');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }

  return '127.0.0.1';
}

export function createIpBlockGuard(db: AppDatabase) {
  return async (c: Context, next: Next) => {
    const ip = extractClientIp(c);
    if (isIpBlocked(db.sqlite, ip)) {
      return c.json(
        {
          error: 'Your IP address has been temporarily blocked due to suspicious activity.',
          code: 'IP_BLOCKED',
        },
        403
      );
    }
    await next();
  };
}

function sendRateLimitResult(c: Context, res: RateLimitCheckResult) {
  c.header('X-RateLimit-Limit', String(res.limit));
  c.header('X-RateLimit-Remaining', String(res.remaining));
  if (!res.allowed) {
    c.header('Retry-After', String(res.retryAfter));
    return c.json(
      {
        error: 'Too many requests. Please slow down.',
        code: 'RATE_LIMITED',
        retryAfter: res.retryAfter,
      },
      429
    );
  }
  return null;
}

function isRealtimeHeartbeatRoute(method: string, path: string): boolean {
  if (method === 'GET' && /^\/api\/v1\/ai\/jobs\/[^/]+$/i.test(path)) return true;
  if (
    method === 'POST' &&
    (path === '/api/v1/credits/meter-client-usage' || path === '/api/v1/telemetry/record')
  ) {
    return true;
  }
  if (method === 'PUT' && path === '/api/v1/desktop/layout') return true;
  return false;
}

export function createRateLimitMiddleware(db: AppDatabase, bucket: RateLimitBucket) {
  return async (c: Context<{ Variables: AuthVariables }>, next: Next) => {
    const engine = getRateLimitEngine(db.sqlite);
    const clientIp = extractClientIp(c);
    const user = c.get('user');
    const effectiveBucket: RateLimitBucket =
      bucket === 'api-general' && isRealtimeHeartbeatRoute(c.req.method, c.req.path)
        ? 'realtime-poll'
        : bucket;

    if (effectiveBucket === 'ai-cloud') {
      const ipLimit = getSettingInt(db.sqlite, 'rl_ai_cloud_ip_per_min', 20, 1);
      const ipRes = engine.consume('ai-cloud', 'ip', clientIp, ipLimit, 60_000);
      if (!ipRes.allowed) {
        return sendRateLimitResult(c, ipRes)!;
      }

      if (user) {
        const userLimit = getSettingInt(db.sqlite, 'rl_ai_cloud_user_per_min', 10, 1);
        const userRes = engine.consume('ai-cloud', 'user', user.id, userLimit, 60_000);
        const rejected = sendRateLimitResult(c, userRes);
        if (rejected) return rejected;
      } else {
        sendRateLimitResult(c, ipRes);
      }

      await next();
      return;
    }

    let limit = 90;
    let windowMs = 60_000;
    let entityType: 'user' | 'ip' = 'ip';
    let identifier = clientIp;

    switch (effectiveBucket) {
      case 'auth-sensitive':
        limit = getSettingInt(db.sqlite, 'rl_auth_sensitive_per_min', 10, 1);
        break;
      case 'auth-judge':
        limit = getSettingInt(db.sqlite, 'rl_auth_judge_per_15m', 5, 1);
        windowMs = 15 * 60_000;
        break;
      case 'auth-session':
        limit = getSettingInt(db.sqlite, 'rl_auth_session_per_min', 30, 1);
        break;
      case 'store-mutation':
        limit = getSettingInt(db.sqlite, 'rl_store_mutation_per_min', 15, 1);
        if (user) {
          entityType = 'user';
          identifier = user.id;
        }
        break;
      case 'realtime-poll':
        limit = getSettingInt(db.sqlite, 'rl_realtime_poll_per_min', 300, 1);
        if (user) {
          entityType = 'user';
          identifier = user.id;
        }
        break;
      case 'admin':
        limit = 120;
        if (user) {
          entityType = 'user';
          identifier = user.id;
        }
        break;
      case 'api-general':
      default:
        limit = getSettingInt(db.sqlite, 'rl_api_general_per_min', 90, 1);
        if (user) {
          entityType = 'user';
          identifier = user.id;
        }
        break;
    }

    const check = engine.consume(effectiveBucket, entityType, identifier, limit, windowMs);
    const rejected = sendRateLimitResult(c, check);
    if (rejected) return rejected;

    await next();
  };
}
