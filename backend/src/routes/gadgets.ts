import crypto from 'node:crypto';
import { Hono } from 'hono';
import type { BackendEnv } from '../config/env.js';
import type { AppDatabase } from '../db/database.js';
import type { AuthVariables } from '../middleware/auth.js';
import { getRolePermissions } from '../services/rbacService.js';
import type { StoredGadgetSpec, WindowState } from '../types.js';
import {
  defaultWindowState,
  listGadgetVersions,
  mapGadgetRow,
  type RawGadgetRow,
  slugify,
  upsertGadgetVersion,
} from './gadgetHelpers.js';
import { validateStoredGadgetHtml } from './gadgetIntegrity.js';
import { attachGadgetShareAndStoreRoutes } from './gadgetShare.js';
import { attachGadgetVersionAndForkRoutes } from './gadgetVersions.js';
import { createSharedRoutes } from './shared.js';

export { mapGadgetRow } from './gadgetHelpers.js';

export function createGadgetsRouter(db: AppDatabase, cfg: BackendEnv) {
  const gadgetsRouter = new Hono<{ Variables: AuthVariables }>();

  gadgetsRouter.get('/', (c) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Authentication required.' }, 401);

    const rows = db.sqlite
      .prepare(`SELECT * FROM gadgets WHERE owner_id = ? ORDER BY updated_at DESC`)
      .all(user.id) as unknown as RawGadgetRow[];

    return c.json({ gadgets: rows.map(mapGadgetRow) });
  });

  gadgetsRouter.get('/:id', (c) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Authentication required.' }, 401);

    const gadgetId = c.req.param('id');
    const row = db.sqlite
      .prepare(`SELECT * FROM gadgets WHERE id = ? AND owner_id = ?`)
      .get(gadgetId, user.id) as RawGadgetRow | undefined;

    if (!row) return c.json({ error: 'Gadget not found.' }, 404);

    return c.json({
      gadget: mapGadgetRow(row),
      versions: listGadgetVersions(db, gadgetId),
    });
  });

  gadgetsRouter.post('/', async (c) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Authentication required.' }, 401);

    let body: {
      spec?: StoredGadgetSpec;
      windowState?: Partial<WindowState>;
      recordCompile?: boolean;
      userPrompt?: string;
    };
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON payload.' }, 400);
    }

    const spec = body.spec;
    if (!spec || typeof spec.title !== 'string' || typeof spec.htmlCode !== 'string') {
      return c.json({ error: 'Valid GadgetSpec with title and htmlCode is required.' }, 400);
    }
    const postIntegrity = validateStoredGadgetHtml(spec.htmlCode);
    if (!postIntegrity.valid) {
      return c.json(
        {
          error: `Gadget HTML/JS integrity check failed: ${postIntegrity.reason}`,
          code: 'INVALID_GADGET_CODE',
        },
        422
      );
    }

    const permissions = getRolePermissions(db.sqlite, user.role);
    const countRow = db.sqlite
      .prepare(`SELECT COUNT(*) AS cnt FROM gadgets WHERE owner_id = ?`)
      .get(user.id) as { cnt: number } | undefined;
    if (Number(countRow?.cnt ?? 0) >= permissions.max_gadgets) {
      return c.json(
        { error: `Maximum workspace limit (${permissions.max_gadgets} gadgets) reached for your role.` },
        403
      );
    }

    if (body.recordCompile) {
      const quota = db.getQuotaStatus(user.id, user.role, cfg.dailyCompileQuotaGuest);
      if (!quota.canCompile) {
        return c.json({ error: 'Daily Cloud compilation quota exceeded.', quota }, 429);
      }
    }

    const id = `gad_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const slug = slugify(spec.slug || spec.title);
    const now = new Date().toISOString();
    const version = 1;

    const normalizedSpec: StoredGadgetSpec = {
      ...spec,
      id,
      slug,
      version,
      subtitle: spec.subtitle ?? '',
      iconName: spec.iconName || 'Box',
      nanoTasks: Array.isArray(spec.nanoTasks) ? spec.nanoTasks : [],
      architectSummary: spec.architectSummary ?? {
        deterministicJs: 'Client UI and deterministic state.',
        taughtToNano: 'Grammar-locked local Nano extraction.',
        reservedForMaster: 'Optional Cloud Master escalation.',
      },
    };

    const winState: WindowState = {
      ...defaultWindowState(normalizedSpec),
      ...(body.windowState ?? {}),
    };

    db.sqlite
      .prepare(
        `INSERT INTO gadgets (
          id, owner_id, slug, share_slug, is_shared, visibility, author_display_name, forked_from_slug,
          title, subtitle, icon_name, version, spec_json, window_state_json,
          created_at, updated_at
        ) VALUES (?, ?, ?, NULL, 0, 'private', ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        user.id,
        slug,
        user.displayName,
        normalizedSpec.title,
        normalizedSpec.subtitle,
        normalizedSpec.iconName,
        version,
        JSON.stringify(normalizedSpec),
        JSON.stringify(winState),
        now,
        now
      );

    upsertGadgetVersion(db, id, version, normalizedSpec, now, { userPrompt: body.userPrompt });

    if (body.recordCompile) {
      db.sqlite
        .prepare(
          `INSERT INTO telemetry_events (
            user_id, event_type, count, estimated_usd_saved, latency_ms, gadget_id, day_utc, created_at
          ) VALUES (?, 'cloud_compile', 1, 0, 0, ?, ?, ?)`
        )
        .run(user.id, id, now.slice(0, 10), now);
    }

    const createdRow = db.sqlite.prepare(`SELECT * FROM gadgets WHERE id = ?`).get(id) as RawGadgetRow;
    return c.json({ gadget: mapGadgetRow(createdRow) }, 201);
  });

  gadgetsRouter.put('/:id', async (c) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Authentication required.' }, 401);

    const gadgetId = c.req.param('id');
    const existing = db.sqlite
      .prepare(`SELECT * FROM gadgets WHERE id = ? AND owner_id = ?`)
      .get(gadgetId, user.id) as RawGadgetRow | undefined;

    if (!existing) return c.json({ error: 'Gadget not found.' }, 404);

    let body: {
      spec?: Partial<StoredGadgetSpec>;
      windowState?: Partial<WindowState>;
      recordCompile?: boolean;
      userPrompt?: string;
    };
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON payload.' }, 400);
    }

    if (body.recordCompile) {
      const quota = db.getQuotaStatus(user.id, user.role, cfg.dailyCompileQuotaGuest);
      if (!quota.canCompile) {
        return c.json({ error: 'Daily Cloud compilation quota exceeded.', quota }, 429);
      }
    }

    const now = new Date().toISOString();
    const prevSpec = JSON.parse(existing.spec_json) as StoredGadgetSpec;
    const prevWin = JSON.parse(existing.window_state_json) as WindowState;

    let nextVersion = existing.version;
    let nextSpec = prevSpec;

    if (body.spec) {
      if (typeof body.spec.htmlCode === 'string') {
        const putIntegrity = validateStoredGadgetHtml(body.spec.htmlCode);
        if (!putIntegrity.valid) {
          return c.json(
            {
              error: `Gadget HTML/JS integrity check failed: ${putIntegrity.reason}`,
              code: 'INVALID_GADGET_CODE',
            },
            422
          );
        }
      }
      const maxStored = db.sqlite
        .prepare(`SELECT COALESCE(MAX(version), 0) AS max_ver FROM gadget_versions WHERE gadget_id = ?`)
        .get(gadgetId) as { max_ver: number } | undefined;
      nextVersion = Math.max(existing.version, Number(maxStored?.max_ver ?? 0)) + 1;
      nextSpec = { ...prevSpec, ...body.spec, id: existing.id, version: nextVersion };
    }

    const nextWin: WindowState = body.windowState ? { ...prevWin, ...body.windowState } : prevWin;

    db.sqlite
      .prepare(
        `UPDATE gadgets
         SET title = ?, subtitle = ?, icon_name = ?, slug = ?, version = ?,
             spec_json = ?, window_state_json = ?, updated_at = ?
         WHERE id = ? AND owner_id = ?`
      )
      .run(
        nextSpec.title,
        nextSpec.subtitle,
        nextSpec.iconName,
        slugify(nextSpec.slug || nextSpec.title),
        nextVersion,
        JSON.stringify(nextSpec),
        JSON.stringify(nextWin),
        now,
        gadgetId,
        user.id
      );

    if (body.spec) {
      upsertGadgetVersion(db, gadgetId, nextVersion, nextSpec, now, { userPrompt: body.userPrompt });
    }

    if (body.recordCompile) {
      db.sqlite
        .prepare(
          `INSERT INTO telemetry_events (
            user_id, event_type, count, estimated_usd_saved, latency_ms, gadget_id, day_utc, created_at
          ) VALUES (?, 'cloud_compile', 1, 0, 0, ?, ?, ?)`
        )
        .run(user.id, gadgetId, now.slice(0, 10), now);
    }

    const updated = db.sqlite.prepare(`SELECT * FROM gadgets WHERE id = ?`).get(gadgetId) as RawGadgetRow;
    return c.json({ gadget: mapGadgetRow(updated) });
  });

  attachGadgetVersionAndForkRoutes(gadgetsRouter, db);
  attachGadgetShareAndStoreRoutes(gadgetsRouter, db);

  gadgetsRouter.delete('/:id', (c) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Authentication required.' }, 401);

    const gadgetId = c.req.param('id');
    const result = db.sqlite
      .prepare(`DELETE FROM gadgets WHERE id = ? AND owner_id = ?`)
      .run(gadgetId, user.id);

    if (result.changes === 0) return c.json({ error: 'Gadget not found.' }, 404);
    return c.json({ deleted: true, id: gadgetId });
  });

  return gadgetsRouter;
}

export function createGadgetsRoutes(db: AppDatabase, cfg: BackendEnv) {
  return {
    gadgetsRouter: createGadgetsRouter(db, cfg),
    sharedRouter: createSharedRoutes(db, cfg),
  };
}
