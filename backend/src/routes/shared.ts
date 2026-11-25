import crypto from 'node:crypto';
import { Hono } from 'hono';
import type { BackendEnv } from '../config/env.js';
import type { AppDatabase } from '../db/database.js';
import { type AuthVariables, createGuestUserAndSession } from '../middleware/auth.js';
import type { StoredGadgetSpec } from '../types.js';
import {
  defaultWindowState,
  mapGadgetRow,
  type RawGadgetRow,
  upsertGadgetVersion,
} from './gadgetHelpers.js';

function resolveSharedGadgetByToken(
  db: AppDatabase,
  token: string
): (RawGadgetRow & { author_name: string }) | undefined {
  return db.sqlite
    .prepare(
      `SELECT g.*, u.display_name AS author_name
       FROM gadgets g
       JOIN users u ON u.id = g.owner_id
       WHERE (
         g.visibility = 'unlisted'
         AND (g.unlisted_token = ? OR g.share_slug = ?)
       ) OR (
         g.visibility = 'public_store'
         AND (g.store_slug = ? OR g.unlisted_token = ? OR g.share_slug = ?)
       )
       LIMIT 1`
    )
    .get(token, token, token, token, token) as (RawGadgetRow & { author_name: string }) | undefined;
}

export function createSharedRoutes(db: AppDatabase, cfg: BackendEnv) {
  const sharedRouter = new Hono<{ Variables: AuthVariables }>();

  sharedRouter.get('/:slug', (c) => {
    const token = c.req.param('slug');
    const row = resolveSharedGadgetByToken(db, token);

    if (!row) {
      return c.json({ error: 'Shared Gadget not found.' }, 404);
    }

    return c.json({
      shareSlug: token,
      author: { displayName: row.author_display_name || row.author_name },
      gadget: mapGadgetRow(row),
    });
  });

  sharedRouter.post('/:slug/fork', (c) => {
    const token = c.req.param('slug');
    const sourceRow = resolveSharedGadgetByToken(db, token);

    if (!sourceRow) {
      return c.json({ error: 'Shared Gadget not found.' }, 404);
    }

    let user = c.get('user');
    let issuedToken: string | undefined;
    if (!user) {
      const created = createGuestUserAndSession(db, cfg.jwtSecret, 'guest');
      user = created.user;
      issuedToken = created.token;
    }

    const forkedId = `gad_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const now = new Date().toISOString();
    const sourceSpec = JSON.parse(sourceRow.spec_json) as StoredGadgetSpec;
    const forkedSpec: StoredGadgetSpec = {
      ...sourceSpec,
      id: forkedId,
      version: 1,
    };
    const forkedWin = defaultWindowState(forkedSpec);

    db.sqlite
      .prepare(
        `INSERT INTO gadgets (
          id, owner_id, slug, share_slug, is_shared, visibility, author_display_name, forked_from_slug,
          title, subtitle, icon_name, version, spec_json, window_state_json,
          created_at, updated_at
        ) VALUES (?, ?, ?, NULL, 0, 'private', ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`
      )
      .run(
        forkedId,
        user.id,
        sourceRow.slug,
        user.displayName,
        token,
        forkedSpec.title,
        forkedSpec.subtitle,
        forkedSpec.iconName,
        JSON.stringify(forkedSpec),
        JSON.stringify(forkedWin),
        now,
        now
      );

    upsertGadgetVersion(db, forkedId, 1, forkedSpec, now);

    const forkedRow = db.sqlite
      .prepare(`SELECT * FROM gadgets WHERE id = ?`)
      .get(forkedId) as RawGadgetRow;
    return c.json(
      {
        gadget: mapGadgetRow(forkedRow),
        ...(issuedToken ? { token: issuedToken, user } : {}),
      },
      201
    );
  });

  return sharedRouter;
}
