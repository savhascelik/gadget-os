import crypto from 'node:crypto';
import type { Hono } from 'hono';
import type { AppDatabase } from '../db/database.js';
import type { AuthVariables } from '../middleware/auth.js';
import { getRolePermissions } from '../services/rbacService.js';
import type { StoreCategory } from '../types.js';
import {
  generateUnlistedToken,
  mapGadgetRow,
  type RawGadgetRow,
  slugify,
  VALID_STORE_CATEGORIES,
} from './gadgetHelpers.js';

const SAFE_MEDIA_URL_REGEX = /^\/api\/v1\/media\/med_[a-zA-Z0-9_-]+$/;

export function attachGadgetShareAndStoreRoutes(
  gadgetsRouter: Hono<{ Variables: AuthVariables }>,
  db: AppDatabase
): void {
  gadgetsRouter.post('/:id/share', (c) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Authentication required.' }, 401);

    const gadgetId = c.req.param('id');
    const existing = db.sqlite
      .prepare(`SELECT * FROM gadgets WHERE id = ? AND owner_id = ?`)
      .get(gadgetId, user.id) as RawGadgetRow | undefined;

    if (!existing) return c.json({ error: 'Gadget not found.' }, 404);

    const existingToken =
      typeof existing.unlisted_token === 'string' &&
      existing.unlisted_token.startsWith('s_') &&
      existing.unlisted_token.length >= 26
        ? existing.unlisted_token
        : null;

    const token = existingToken ?? generateUnlistedToken();
    const nextVisibility = existing.visibility === 'public_store' ? 'public_store' : 'unlisted';
    const now = new Date().toISOString();

    db.sqlite
      .prepare(
        `UPDATE gadgets
         SET unlisted_token = ?, share_slug = ?, is_shared = 1, visibility = ?, updated_at = ?
         WHERE id = ? AND owner_id = ?`
      )
      .run(token, token, nextVisibility, now, gadgetId, user.id);

    const updated = db.sqlite.prepare(`SELECT * FROM gadgets WHERE id = ?`).get(gadgetId) as RawGadgetRow;
    return c.json({
      shareSlug: token,
      unlistedToken: token,
      visibility: nextVisibility,
      sharePath: `/g/${token}`,
      gadget: mapGadgetRow(updated),
    });
  });

  gadgetsRouter.post('/:id/share/revoke', (c) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Authentication required.' }, 401);

    const gadgetId = c.req.param('id');
    const existing = db.sqlite
      .prepare(`SELECT * FROM gadgets WHERE id = ? AND owner_id = ?`)
      .get(gadgetId, user.id) as RawGadgetRow | undefined;

    if (!existing) return c.json({ error: 'Gadget not found.' }, 404);

    const now = new Date().toISOString();
    db.sqlite
      .prepare(
        `UPDATE gadgets
         SET visibility = 'private', is_shared = 0, unlisted_token = NULL, share_slug = NULL, store_slug = NULL, updated_at = ?
         WHERE id = ? AND owner_id = ?`
      )
      .run(now, gadgetId, user.id);

    const updated = db.sqlite.prepare(`SELECT * FROM gadgets WHERE id = ?`).get(gadgetId) as RawGadgetRow;
    return c.json({
      revoked: true,
      gadget: mapGadgetRow(updated),
    });
  });

  gadgetsRouter.post('/:id/share/rotate', (c) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Authentication required.' }, 401);

    const gadgetId = c.req.param('id');
    const existing = db.sqlite
      .prepare(`SELECT * FROM gadgets WHERE id = ? AND owner_id = ?`)
      .get(gadgetId, user.id) as RawGadgetRow | undefined;

    if (!existing) return c.json({ error: 'Gadget not found.' }, 404);

    let nextToken = generateUnlistedToken();
    while (nextToken === existing.unlisted_token) {
      nextToken = generateUnlistedToken();
    }

    const nextVisibility = existing.visibility === 'public_store' ? 'public_store' : 'unlisted';
    const now = new Date().toISOString();
    db.sqlite
      .prepare(
        `UPDATE gadgets
         SET unlisted_token = ?, share_slug = ?, is_shared = 1, visibility = ?, updated_at = ?
         WHERE id = ? AND owner_id = ?`
      )
      .run(nextToken, nextToken, nextVisibility, now, gadgetId, user.id);

    const updated = db.sqlite.prepare(`SELECT * FROM gadgets WHERE id = ?`).get(gadgetId) as RawGadgetRow;
    return c.json({
      shareSlug: nextToken,
      unlistedToken: nextToken,
      visibility: nextVisibility,
      sharePath: `/g/${nextToken}`,
      gadget: mapGadgetRow(updated),
    });
  });

  gadgetsRouter.post('/:id/publish-store', async (c) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Authentication required.' }, 401);

    const permissions = getRolePermissions(db.sqlite, user.role);
    if (!permissions.can_publish_store) {
      return c.json(
        { error: 'Publishing to the Gadget Store requires a registered account.' },
        403
      );
    }

    const gadgetId = c.req.param('id');
    const existing = db.sqlite
      .prepare(`SELECT * FROM gadgets WHERE id = ? AND owner_id = ?`)
      .get(gadgetId, user.id) as RawGadgetRow | undefined;

    if (!existing) return c.json({ error: 'Gadget not found.' }, 404);

    let body: {
      category?: string;
      storeDescription?: string;
      storeSlug?: string;
      iconMediaId?: string | null;
      screenshotUrls?: string[];
    } = {};
    try {
      body = await c.req.json();
    } catch {
      // Optional fields fall back to existing metadata
    }

    const category: StoreCategory = VALID_STORE_CATEGORIES.includes(body.category as StoreCategory)
      ? (body.category as StoreCategory)
      : VALID_STORE_CATEGORIES.includes(existing.category as StoreCategory)
        ? (existing.category as StoreCategory)
        : 'productivity';

    const storeDescription =
      typeof body.storeDescription === 'string' && body.storeDescription.trim()
        ? body.storeDescription.trim().slice(0, 800)
        : existing.store_description || existing.subtitle;

    let iconMediaId: string | null = existing.icon_media_id ?? null;
    if (body.iconMediaId === null) {
      iconMediaId = null;
    } else if (typeof body.iconMediaId === 'string' && body.iconMediaId.trim()) {
      const mediaRow = db.sqlite
        .prepare(`SELECT id FROM media_assets WHERE id = ?`)
        .get(body.iconMediaId.trim()) as { id: string } | undefined;
      if (!mediaRow) {
        return c.json({ error: 'Referenced iconMediaId does not exist.' }, 400);
      }
      iconMediaId = mediaRow.id;
    }

    let screenshotsJson = existing.screenshots_json ?? '[]';
    if (Array.isArray(body.screenshotUrls)) {
      const validUrls = body.screenshotUrls
        .filter((u): u is string => typeof u === 'string' && SAFE_MEDIA_URL_REGEX.test(u.trim()))
        .slice(0, 6);
      screenshotsJson = JSON.stringify(validUrls);
    }

    const desiredSlug = slugify(body.storeSlug || existing.store_slug || existing.slug || existing.title);
    const conflict = db.sqlite
      .prepare(`SELECT id FROM gadgets WHERE store_slug = ? AND id != ?`)
      .get(desiredSlug, gadgetId) as { id: string } | undefined;
    const storeSlug = conflict
      ? `${desiredSlug.slice(0, 36)}-${crypto.randomBytes(2).toString('hex')}`
      : desiredSlug;

    const now = new Date().toISOString();
    db.sqlite
      .prepare(
        `UPDATE gadgets
         SET visibility = 'public_store',
             is_shared = 1,
             store_slug = ?,
             category = ?,
             store_description = ?,
             icon_media_id = ?,
             screenshots_json = ?,
             author_display_name = ?,
             updated_at = ?
         WHERE id = ? AND owner_id = ?`
      )
      .run(
        storeSlug,
        category,
        storeDescription,
        iconMediaId,
        screenshotsJson,
        user.displayName,
        now,
        gadgetId,
        user.id
      );

    const updated = db.sqlite.prepare(`SELECT * FROM gadgets WHERE id = ?`).get(gadgetId) as RawGadgetRow;
    return c.json({
      storeSlug,
      storePath: `/store/${storeSlug}`,
      pwaUrl: `/app/${storeSlug}`,
      gadget: mapGadgetRow(updated),
    });
  });
}
