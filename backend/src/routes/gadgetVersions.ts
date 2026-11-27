import crypto from 'node:crypto';
import type { Hono } from 'hono';
import type { AppDatabase } from '../db/database.js';
import type { AuthVariables } from '../middleware/auth.js';
import type { StoredGadgetSpec, WindowState } from '../types.js';
import {
  listGadgetVersions,
  mapGadgetRow,
  namespaceDeclaredTools,
  type RawGadgetRow,
  slugify,
  upsertGadgetVersion,
} from './gadgetHelpers.js';

export function attachGadgetVersionAndForkRoutes(
  gadgetsRouter: Hono<{ Variables: AuthVariables }>,
  db: AppDatabase
): void {
  gadgetsRouter.post('/:id/versions/:version/activate', (c) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Authentication required.' }, 401);

    const gadgetId = c.req.param('id');
    const targetVersion = Number.parseInt(c.req.param('version'), 10);
    if (!Number.isInteger(targetVersion) || targetVersion < 1) {
      return c.json({ error: 'Invalid version number.' }, 400);
    }

    const existing = db.sqlite
      .prepare(`SELECT * FROM gadgets WHERE id = ? AND owner_id = ?`)
      .get(gadgetId, user.id) as RawGadgetRow | undefined;

    if (!existing) return c.json({ error: 'Gadget not found.' }, 404);

    upsertGadgetVersion(
      db,
      gadgetId,
      existing.version,
      JSON.parse(existing.spec_json) as StoredGadgetSpec,
      existing.updated_at
    );

    const versionRow = db.sqlite
      .prepare(`SELECT version, spec_json FROM gadget_versions WHERE gadget_id = ? AND version = ?`)
      .get(gadgetId, targetVersion) as { version: number; spec_json: string } | undefined;

    if (!versionRow) {
      return c.json({ error: `Version v${targetVersion} not found.` }, 404);
    }

    const now = new Date().toISOString();
    const targetSpec: StoredGadgetSpec = {
      ...(JSON.parse(versionRow.spec_json) as StoredGadgetSpec),
      id: existing.id,
      version: targetVersion,
    };

    db.sqlite
      .prepare(
        `UPDATE gadgets
         SET title = ?, subtitle = ?, icon_name = ?, slug = ?, version = ?,
             spec_json = ?, updated_at = ?
         WHERE id = ? AND owner_id = ?`
      )
      .run(
        targetSpec.title,
        targetSpec.subtitle ?? existing.subtitle,
        targetSpec.iconName || existing.icon_name,
        slugify(targetSpec.slug || targetSpec.title),
        targetVersion,
        JSON.stringify(targetSpec),
        now,
        gadgetId,
        user.id
      );

    const updated = db.sqlite.prepare(`SELECT * FROM gadgets WHERE id = ?`).get(gadgetId) as RawGadgetRow;
    return c.json({
      gadget: mapGadgetRow(updated),
      versions: listGadgetVersions(db, gadgetId),
    });
  });

  gadgetsRouter.post('/:id/fork', (c) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Authentication required.' }, 401);

    const gadgetId = c.req.param('id');
    const existing = db.sqlite
      .prepare(`SELECT * FROM gadgets WHERE id = ? AND owner_id = ?`)
      .get(gadgetId, user.id) as RawGadgetRow | undefined;

    if (!existing) return c.json({ error: 'Gadget not found.' }, 404);

    const forkedId = `gad_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const shortRand = crypto.randomBytes(2).toString('hex');
    const forkSlug = slugify(`${existing.slug}-fork-${shortRand}`);
    const forkTitle = `${existing.title} (Fork)`;
    const now = new Date().toISOString();

    const sourceSpec = JSON.parse(existing.spec_json) as StoredGadgetSpec;
    const prevWin = JSON.parse(existing.window_state_json) as WindowState;

    const forkedSpec: StoredGadgetSpec = {
      ...sourceSpec,
      id: forkedId,
      slug: forkSlug,
      title: forkTitle,
      version: 1,
      declaredTools: namespaceDeclaredTools(sourceSpec.declaredTools, forkSlug),
    };

    const forkedWin: WindowState = {
      ...prevWin,
      x: (prevWin.x ?? 96) + 36,
      y: (prevWin.y ?? 72) + 36,
      isOpen: true,
      isMinimized: false,
      zIndex: (prevWin.zIndex ?? 10) + 1,
    };

    db.sqlite
      .prepare(
        `INSERT INTO gadgets (
          id, owner_id, slug, share_slug, is_shared, forked_from_slug,
          title, subtitle, icon_name, version, spec_json, window_state_json,
          created_at, updated_at
        ) VALUES (?, ?, ?, NULL, 0, ?, ?, ?, ?, 1, ?, ?, ?, ?)`
      )
      .run(
        forkedId,
        user.id,
        forkSlug,
        existing.slug,
        forkTitle,
        forkedSpec.subtitle,
        forkedSpec.iconName,
        JSON.stringify(forkedSpec),
        JSON.stringify(forkedWin),
        now,
        now
      );

    upsertGadgetVersion(db, forkedId, 1, forkedSpec, now, {
      userPrompt: `Forked from ${existing.title} (v${existing.version})`,
    });

    const forkedRow = db.sqlite.prepare(`SELECT * FROM gadgets WHERE id = ?`).get(forkedId) as RawGadgetRow;
    return c.json({ gadget: mapGadgetRow(forkedRow) }, 201);
  });
}
