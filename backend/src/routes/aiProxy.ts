import crypto from 'node:crypto';
import { Hono } from 'hono';
import type { BackendEnv } from '../config/env.js';
import type { AppDatabase } from '../db/database.js';
import type { AuthVariables } from '../middleware/auth.js';
import { createRateLimitMiddleware, extractClientIp } from '../middleware/rateLimit.js';
import {
  executePreparedCloudAi,
  prepareCloudAiExecution,
  type RawCloudAiBody,
} from '../services/aiJobService.js';
import { listModelCatalogForPermissions } from '../services/creditService.js';
import { getRolePermissions } from '../services/rbacService.js';

interface RawAiJobRow {
  id: string;
  user_id: string;
  role_slug: string;
  task_type: string;
  assigned_model_id: string;
  status: 'queued' | 'running' | 'succeeded' | 'failed';
  stage_message: string;
  result_json: string | null;
  error_code: string | null;
  error_message: string | null;
  credits_charged: number;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export function createAiProxyRoutes(
  db: AppDatabase,
  cfg: BackendEnv,
  fetchImpl: typeof fetch = fetch
) {
  const router = new Hono<{ Variables: AuthVariables }>();

  router.get('/models', (c) => {
    const user = c.get('user');
    const permissions = getRolePermissions(db.sqlite, user?.role ?? 'guest');
    return c.json({
      models: listModelCatalogForPermissions(db.sqlite, cfg, permissions),
      assignedArchitectModel: permissions.architect_model_id,
      assignedFallbackModel: permissions.fallback_model_id,
    });
  });

  // Asynchronous Job Enqueue (<15ms response — zero long-held pending HTTP sockets)
  router.post('/jobs', createRateLimitMiddleware(db, 'ai-cloud'), async (c) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Authentication required.' }, 401);

    const body = await c.req.json<RawCloudAiBody>().catch(() => null);
    if (!body) return c.json({ error: 'Invalid JSON payload.' }, 400);

    const check = prepareCloudAiExecution(db, cfg, user, extractClientIp(c), body);
    if (!check.ok) {
      return c.json(check.payload, check.status);
    }

    const { prepared } = check;
    const jobId = `job_${crypto.randomBytes(12).toString('hex')}`;
    const now = new Date().toISOString();
    const initialStage = `Queued for ${prepared.modelRow.id}`;

    db.sqlite
      .prepare(
        `INSERT INTO ai_jobs (
          id, user_id, role_slug, task_type, assigned_model_id, status, stage_message, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'running', ?, ?, ?)`
      )
      .run(
        jobId,
        user.id,
        user.role,
        prepared.taskType,
        prepared.modelRow.id,
        initialStage,
        now,
        now
      );

    // Run Google Cloud / Carbon generation asynchronously and persist progress to SQLite
    void (async () => {
      const updateStage = (stageMsg: string) => {
        try {
          db.sqlite
            .prepare(`UPDATE ai_jobs SET stage_message = ?, updated_at = ? WHERE id = ?`)
            .run(stageMsg, new Date().toISOString(), jobId);
        } catch {
          // Database closed in ephemeral unit tests
        }
      };

      try {
        const outcome = await executePreparedCloudAi(db, cfg, fetchImpl, prepared, updateStage);
        const doneAt = new Date().toISOString();
        if (outcome.ok) {
          db.sqlite
            .prepare(
              `UPDATE ai_jobs
               SET status = 'succeeded', stage_message = 'Completed', result_json = ?,
                   credits_charged = ?, updated_at = ?, completed_at = ?
               WHERE id = ?`
            )
            .run(
              JSON.stringify(outcome.data),
              outcome.data.usage.creditsCharged,
              doneAt,
              doneAt,
              jobId
            );
        } else {
          db.sqlite
            .prepare(
              `UPDATE ai_jobs
               SET status = 'failed', stage_message = 'Failed', error_code = ?,
                   error_message = ?, updated_at = ?, completed_at = ?
               WHERE id = ?`
            )
            .run(outcome.code, outcome.error, doneAt, doneAt, jobId);
        }
      } catch (err) {
        try {
          const doneAt = new Date().toISOString();
          const msg = err instanceof Error ? err.message : String(err);
          db.sqlite
            .prepare(
              `UPDATE ai_jobs
               SET status = 'failed', stage_message = 'Failed', error_code = 'INTERNAL_JOB_ERROR',
                   error_message = ?, updated_at = ?, completed_at = ?
               WHERE id = ?`
            )
            .run(msg, doneAt, doneAt, jobId);
        } catch {
          // Ignore if DB already closed
        }
      }
    })();

    return c.json(
      {
        jobId,
        status: 'running' as const,
        assignedModelId: prepared.modelRow.id,
        stageMessage: initialStage,
        pollIntervalMs: 1500,
      },
      202
    );
  });

  // Fast Job Status Poll (<5ms response)
  router.get('/jobs/:jobId', (c) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Authentication required.' }, 401);

    const jobId = c.req.param('jobId');
    const row = db.sqlite
      .prepare(`SELECT * FROM ai_jobs WHERE id = ?`)
      .get(jobId) as RawAiJobRow | undefined;

    if (!row) {
      return c.json({ error: 'Cloud AI job not found.', code: 'JOB_NOT_FOUND' }, 404);
    }

    const canAdmin = getRolePermissions(db.sqlite, user.role).can_access_admin;
    if (row.user_id !== user.id && !canAdmin) {
      return c.json({ error: 'Not authorized to inspect this job.', code: 'JOB_FORBIDDEN' }, 403);
    }

    const createdMs = new Date(row.created_at).getTime();
    const endMs = row.completed_at ? new Date(row.completed_at).getTime() : Date.now();
    const elapsedMs = Math.max(0, endMs - createdMs);

    if (row.status === 'succeeded' && row.result_json) {
      return c.json({
        jobId: row.id,
        status: 'succeeded' as const,
        assignedModelId: row.assigned_model_id,
        stageMessage: row.stage_message,
        elapsedMs,
        result: JSON.parse(row.result_json),
      });
    }

    if (row.status === 'failed') {
      return c.json({
        jobId: row.id,
        status: 'failed' as const,
        assignedModelId: row.assigned_model_id,
        stageMessage: row.stage_message,
        elapsedMs,
        error: row.error_message || 'Cloud AI job failed.',
        code: row.error_code || 'UPSTREAM_AI_ERROR',
      });
    }

    return c.json({
      jobId: row.id,
      status: row.status,
      assignedModelId: row.assigned_model_id,
      stageMessage: row.stage_message,
      elapsedMs,
      pollIntervalMs: 1500,
    });
  });

  // Synchronous endpoint using exact same role-assigned model enforcement
  router.post('/cloud', createRateLimitMiddleware(db, 'ai-cloud'), async (c) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Authentication required.' }, 401);

    const body = await c.req.json<RawCloudAiBody>().catch(() => null);
    if (!body) return c.json({ error: 'Invalid JSON payload.' }, 400);

    const check = prepareCloudAiExecution(db, cfg, user, extractClientIp(c), body);
    if (!check.ok) {
      return c.json(check.payload, check.status);
    }

    const outcome = await executePreparedCloudAi(db, cfg, fetchImpl, check.prepared);
    if (!outcome.ok) {
      return c.json({ error: outcome.error, code: outcome.code }, outcome.status);
    }
    return c.json(outcome.data);
  });

  return router;
}
