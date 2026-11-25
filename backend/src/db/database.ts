import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { env as defaultEnv, type BackendEnv } from '../config/env.js';
import { seedAiModels } from '../services/creditService.js';
import { normalizeUserRole, seedRolesAndPermissions } from '../services/rbacService.js';
import type { CommunityMetrics, QuotaStatus, UserRole } from '../types.js';
import { runDatabaseMigrations } from './migrations.js';
import { seedStoreCatalog, SYSTEM_CURATOR_ID } from './seedStore.js';

export class AppDatabase {
  public readonly sqlite: DatabaseSync;
  public readonly isMemory: boolean;
  public readonly memoryMediaBlobs = new Map<string, Buffer>();

  constructor(dbPath: string, cfg: BackendEnv = defaultEnv) {
    this.isMemory = dbPath === ':memory:';
    if (!this.isMemory) {
      const resolvedDir = path.dirname(path.resolve(dbPath));
      fs.mkdirSync(resolvedDir, { recursive: true });
    }
    this.sqlite = new DatabaseSync(dbPath);
    if (!this.isMemory) {
      this.sqlite.exec('PRAGMA journal_mode = WAL;');
    }
    this.sqlite.exec('PRAGMA foreign_keys = ON;');
    runDatabaseMigrations(this.sqlite);
    seedRolesAndPermissions(this.sqlite, cfg);
    seedAiModels(this.sqlite, cfg);
    seedStoreCatalog(this.sqlite);
  }

  public getCommunityMetrics(): CommunityMetrics {
    const rows = this.sqlite
      .prepare(
        `SELECT event_type, COALESCE(SUM(count), 0) AS total_count, COALESCE(SUM(estimated_usd_saved), 0) AS total_saved
         FROM telemetry_events
         GROUP BY event_type`
      )
      .all() as Array<{ event_type: string; total_count: number; total_saved: number }>;

    let cloudCompiles = 0;
    let onDeviceRuns = 0;
    let cloudFallbacks = 0;
    let masterEscalations = 0;
    let estimatedUsdSaved = 0;

    for (const row of rows) {
      estimatedUsdSaved += Number(row.total_saved || 0);
      switch (row.event_type) {
        case 'cloud_compile':
          cloudCompiles += Number(row.total_count || 0);
          break;
        case 'on_device_run':
          onDeviceRuns += Number(row.total_count || 0);
          break;
        case 'cloud_fallback':
          cloudFallbacks += Number(row.total_count || 0);
          break;
        case 'master_escalation':
          masterEscalations += Number(row.total_count || 0);
          break;
      }
    }

    const sharedRow = this.sqlite
      .prepare(`SELECT COUNT(*) AS cnt FROM gadgets WHERE is_shared = 1 AND owner_id != ?`)
      .get(SYSTEM_CURATOR_ID) as { cnt: number } | undefined;

    return {
      cloudCompiles,
      onDeviceRuns,
      cloudFallbacks,
      masterEscalations,
      estimatedUsdSaved: Math.round(estimatedUsdSaved * 10000) / 10000,
      sharedGadgets: Number(sharedRow?.cnt ?? 0),
    };
  }

  public getQuotaStatus(userId: string | null, rawRole: UserRole, guestDailyLimit: number): QuotaStatus {
    const role = normalizeUserRole(rawRole);
    const dayUtc = new Date().toISOString().slice(0, 10);
    const multiplier =
      role === 'admin'
        ? 50
        : role === 'judge' || role === 'pro_user'
          ? 10
          : role === 'free_user' || role === 'member'
            ? 3
            : 1;
    const dailyCompileLimit = guestDailyLimit * multiplier;

    let compilesUsedToday = 0;
    if (userId) {
      const row = this.sqlite
        .prepare(
          `SELECT COALESCE(SUM(count), 0) AS used
           FROM telemetry_events
           WHERE user_id = ? AND event_type = 'cloud_compile' AND day_utc = ?`
        )
        .get(userId, dayUtc) as { used: number } | undefined;
      compilesUsedToday = Number(row?.used ?? 0);
    }

    const compilesRemaining = Math.max(0, dailyCompileLimit - compilesUsedToday);
    return {
      role,
      dailyCompileLimit,
      compilesUsedToday,
      compilesRemaining,
      canCompile: compilesRemaining > 0,
      dayUtc,
    };
  }

  public close(): void {
    this.memoryMediaBlobs.clear();
    this.sqlite.close();
  }
}
