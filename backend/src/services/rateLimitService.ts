import type { DatabaseSync } from 'node:sqlite';

export type RateLimitBucket =
  | 'auth-sensitive'
  | 'auth-judge'
  | 'auth-session'
  | 'ai-cloud'
  | 'store-mutation'
  | 'realtime-poll'
  | 'api-general'
  | 'admin';

export interface RateLimitCheckResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfter: number;
}

export interface LimitedEntityStat {
  entityType: 'user' | 'ip';
  identifier: string;
  bucket: RateLimitBucket;
  blockedCount: number;
  lastBlockedAt: string;
}

export interface RateLimitStatsSnapshot {
  totalBlocked429: number;
  byBucket: Record<RateLimitBucket, number>;
  activeWindowKeys: number;
  topLimitedEntities: LimitedEntityStat[];
}

export class RateLimitEngine {
  private readonly windows = new Map<string, number[]>();
  private readonly blockedByBucket: Record<RateLimitBucket, number> = {
    'auth-sensitive': 0,
    'auth-judge': 0,
    'auth-session': 0,
    'ai-cloud': 0,
    'store-mutation': 0,
    'realtime-poll': 0,
    'api-general': 0,
    admin: 0,
  };
  private readonly entityBlocks = new Map<string, LimitedEntityStat>();
  private totalBlocked429 = 0;

  public consume(
    bucket: RateLimitBucket,
    entityType: 'user' | 'ip',
    identifier: string,
    limit: number,
    windowMs: number
  ): RateLimitCheckResult {
    const safeLimit = Math.max(1, Math.floor(limit));
    const key = `${bucket}:${entityType}:${identifier}`;
    const nowMs = Date.now();
    const cutoff = nowMs - windowMs;

    const prev = this.windows.get(key) ?? [];
    const active = prev.filter((ts) => ts > cutoff);

    if (active.length >= safeLimit) {
      this.windows.set(key, active);
      const oldest = active[0] ?? nowMs;
      const retryAfter = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
      this.recordBlock(bucket, entityType, identifier);
      return {
        allowed: false,
        limit: safeLimit,
        remaining: 0,
        retryAfter,
      };
    }

    active.push(nowMs);
    this.windows.set(key, active);
    return {
      allowed: true,
      limit: safeLimit,
      remaining: Math.max(0, safeLimit - active.length),
      retryAfter: 0,
    };
  }

  private recordBlock(
    bucket: RateLimitBucket,
    entityType: 'user' | 'ip',
    identifier: string
  ): void {
    this.totalBlocked429 += 1;
    this.blockedByBucket[bucket] += 1;
    const statKey = `${entityType}:${identifier}:${bucket}`;
    const existing = this.entityBlocks.get(statKey);
    const now = new Date().toISOString();
    if (existing) {
      existing.blockedCount += 1;
      existing.lastBlockedAt = now;
    } else {
      this.entityBlocks.set(statKey, {
        entityType,
        identifier,
        bucket,
        blockedCount: 1,
        lastBlockedAt: now,
      });
    }
  }

  public clearEntity(entityType: 'user' | 'ip', identifier: string): number {
    const needle = `:${entityType}:${identifier}`;
    let removed = 0;
    for (const key of Array.from(this.windows.keys())) {
      if (key.endsWith(needle)) {
        this.windows.delete(key);
        removed += 1;
      }
    }
    const statPrefix = `${entityType}:${identifier}:`;
    for (const key of Array.from(this.entityBlocks.keys())) {
      if (key.startsWith(statPrefix)) {
        this.entityBlocks.delete(key);
      }
    }
    return removed;
  }

  public getStats(): RateLimitStatsSnapshot {
    const topLimitedEntities = Array.from(this.entityBlocks.values())
      .sort((a, b) => b.blockedCount - a.blockedCount)
      .slice(0, 25);

    return {
      totalBlocked429: this.totalBlocked429,
      byBucket: { ...this.blockedByBucket },
      activeWindowKeys: this.windows.size,
      topLimitedEntities,
    };
  }
}

const enginesByDb = new WeakMap<DatabaseSync, RateLimitEngine>();

export function getRateLimitEngine(sqlite: DatabaseSync): RateLimitEngine {
  let engine = enginesByDb.get(sqlite);
  if (!engine) {
    engine = new RateLimitEngine();
    enginesByDb.set(sqlite, engine);
  }
  return engine;
}

export function clearRateLimitsForEntity(
  sqlite: DatabaseSync,
  entityType: 'user' | 'ip',
  identifier: string
): number {
  return getRateLimitEngine(sqlite).clearEntity(entityType, identifier);
}
