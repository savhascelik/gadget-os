import crypto from 'node:crypto';
import { Hono } from 'hono';
import type { BackendEnv } from '../config/env.js';
import type { AppDatabase } from '../db/database.js';
import { type AuthVariables, createGuestUserAndSession } from '../middleware/auth.js';
import { createRateLimitMiddleware, extractClientIp } from '../middleware/rateLimit.js';
import { getRolePermissions } from '../services/rbacService.js';
import type { StoreCategory, StoredGadgetSpec } from '../types.js';
import {
  defaultWindowState,
  mapGadgetRow,
  parseScreenshotsJson,
  type RawGadgetRow,
  upsertGadgetVersion,
  VALID_STORE_CATEGORIES,
} from './gadgetHelpers.js';

interface RawStoreRow extends RawGadgetRow {
  user_display_name: string;
  author_username: string | null;
}

function mapStoreListingSummary(row: RawStoreRow) {
  const spec = JSON.parse(row.spec_json) as StoredGadgetSpec;
  const storeSlug = row.store_slug ?? row.slug;
  const encodedSlug = encodeURIComponent(storeSlug);
  const parsedShots = parseScreenshotsJson(row.screenshots_json);
  const screenshotUrls =
    parsedShots.length > 0
      ? parsedShots
      : [`/api/v1/pwa/${encodedSlug}/preview-1.png`, `/api/v1/pwa/${encodedSlug}/preview-2.png`];
  const category: StoreCategory = VALID_STORE_CATEGORIES.includes(row.category as StoreCategory)
    ? (row.category as StoreCategory)
    : 'productivity';

  return {
    id: row.id,
    storeSlug,
    title: row.title,
    subtitle: row.subtitle,
    storeDescription: row.store_description || row.subtitle,
    category,
    iconName: row.icon_name,
    iconUrl: row.icon_media_id
      ? `/api/v1/media/${row.icon_media_id}`
      : `/api/v1/pwa/${encodedSlug}/icon-192.png`,
    screenshotUrls,
    authorName: row.author_display_name || row.user_display_name,
    authorUsername: row.author_username ?? null,
    installsCount: Number(row.installs_count ?? 0),
    version: row.version,
    nanoTaskCount: Array.isArray(spec.nanoTasks) ? spec.nanoTasks.length : 0,
    masterTaskCount: Array.isArray(spec.masterTasks) ? spec.masterTasks.length : 0,
    architectSummary: spec.architectSummary,
    pwaUrl: `/app/${storeSlug}`,
  };
}

export function createStoreRoutes(db: AppDatabase, cfg: BackendEnv) {
  const router = new Hono<{ Variables: AuthVariables }>();

  router.get('/', (c) => {
    const rawCategory = c.req.query('category')?.trim().toLowerCase();
    const rawQuery = c.req.query('q')?.trim().toLowerCase();
    const rawFeatured = c.req.query('featured')?.trim().toLowerCase();

    const rows = db.sqlite
      .prepare(
        `SELECT g.*, u.display_name AS user_display_name, u.username AS author_username
         FROM gadgets g
         JOIN users u ON u.id = g.owner_id
         WHERE g.visibility = 'public_store'
         ORDER BY g.installs_count DESC, g.updated_at DESC`
      )
      .all() as unknown as RawStoreRow[];

    let filtered = rows;

    if (rawCategory && rawCategory !== 'all') {
      filtered = filtered.filter((r) => (r.category || 'productivity') === rawCategory);
    }

    if (rawQuery) {
      filtered = filtered.filter((r) => {
        const haystack = [
          r.title,
          r.subtitle,
          r.store_description ?? '',
          r.store_slug ?? '',
          r.category ?? '',
          r.author_display_name ?? '',
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(rawQuery);
      });
    }

    if (rawFeatured === 'true' || rawFeatured === '1') {
      filtered = filtered.slice(0, 4);
    }

    return c.json({
      listings: filtered.map(mapStoreListingSummary),
      categories: VALID_STORE_CATEGORIES,
    });
  });

  router.get('/:storeSlug', (c) => {
    const storeSlug = c.req.param('storeSlug');
    const row = db.sqlite
      .prepare(
        `SELECT g.*, u.display_name AS user_display_name, u.username AS author_username
         FROM gadgets g
         JOIN users u ON u.id = g.owner_id
         WHERE g.visibility = 'public_store' AND g.store_slug = ?
         LIMIT 1`
      )
      .get(storeSlug) as RawStoreRow | undefined;

    if (!row) {
      return c.json({ error: 'Store listing not found.' }, 404);
    }

    const summary = mapStoreListingSummary(row);
    const spec = JSON.parse(row.spec_json) as StoredGadgetSpec;

    return c.json({
      listing: {
        ...summary,
        spec,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      },
    });
  });

  router.post('/:storeSlug/install', createRateLimitMiddleware(db, 'store-mutation'), (c) => {
    const storeSlug = c.req.param('storeSlug') ?? '';
    const sourceRow = db.sqlite
      .prepare(`SELECT * FROM gadgets WHERE visibility = 'public_store' AND store_slug = ? LIMIT 1`)
      .get(storeSlug) as RawGadgetRow | undefined;

    if (!sourceRow) {
      return c.json({ error: 'Store listing not found.' }, 404);
    }

    let user = c.get('user');
    let issuedToken: string | undefined;
    if (!user) {
      const created = createGuestUserAndSession(
        db,
        cfg.jwtSecret,
        'guest',
        undefined,
        undefined,
        extractClientIp(c)
      );
      user = created.user;
      issuedToken = created.token;
    }

    const permissions = getRolePermissions(db.sqlite, user.role);
    if (!permissions.can_install_store_apps) {
      return c.json({ error: 'Your role is not permitted to install store applications.' }, 403);
    }

    const ownedCount = db.sqlite
      .prepare(`SELECT COUNT(*) AS cnt FROM gadgets WHERE owner_id = ?`)
      .get(user.id) as { cnt: number } | undefined;
    if (Number(ownedCount?.cnt ?? 0) >= permissions.max_gadgets) {
      return c.json(
        { error: `Workspace gadget limit (${permissions.max_gadgets}) reached.` },
        403
      );
    }

    const now = new Date().toISOString();
    const receipt = db.sqlite
      .prepare(
        `INSERT OR IGNORE INTO store_install_receipts (store_slug, user_id, created_at) VALUES (?, ?, ?)`
      )
      .run(storeSlug, user.id, now);

    if (receipt.changes > 0) {
      db.sqlite
        .prepare(`UPDATE gadgets SET installs_count = installs_count + 1 WHERE id = ?`)
        .run(sourceRow.id);
    }

    const clonedId = `gad_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const sourceSpec = JSON.parse(sourceRow.spec_json) as StoredGadgetSpec;
    const clonedSpec: StoredGadgetSpec = {
      ...sourceSpec,
      id: clonedId,
      version: 1,
    };
    const clonedWin = defaultWindowState(clonedSpec);

    db.sqlite
      .prepare(
        `INSERT INTO gadgets (
          id, owner_id, slug, share_slug, is_shared, visibility, unlisted_token, store_slug,
          category, store_description, icon_media_id, screenshots_json, installs_count,
          author_display_name, forked_from_slug, title, subtitle, icon_name, version,
          spec_json, window_state_json, created_at, updated_at
        ) VALUES (
          ?, ?, ?, NULL, 0, 'private', NULL, NULL,
          ?, ?, ?, '[]', 0,
          ?, ?, ?, ?, ?, 1,
          ?, ?, ?, ?
        )`
      )
      .run(
        clonedId,
        user.id,
        sourceRow.slug,
        sourceRow.category ?? 'productivity',
        sourceRow.store_description ?? '',
        sourceRow.icon_media_id ?? null,
        user.displayName,
        storeSlug,
        clonedSpec.title,
        clonedSpec.subtitle,
        clonedSpec.iconName,
        JSON.stringify(clonedSpec),
        JSON.stringify(clonedWin),
        now,
        now
      );

    upsertGadgetVersion(db, clonedId, 1, clonedSpec, now);

    const clonedRow = db.sqlite
      .prepare(`SELECT * FROM gadgets WHERE id = ?`)
      .get(clonedId) as RawGadgetRow;
    const updatedSource = db.sqlite
      .prepare(`SELECT installs_count FROM gadgets WHERE id = ?`)
      .get(sourceRow.id) as { installs_count: number };

    return c.json(
      {
        gadget: mapGadgetRow(clonedRow),
        installsCount: Number(updatedSource.installs_count),
        ...(issuedToken ? { token: issuedToken, user } : {}),
      },
      201
    );
  });

  return router;
}
