import { Hono } from 'hono';
import type { BackendEnv } from '../config/env.js';
import type { AppDatabase } from '../db/database.js';
import type { AuthVariables } from '../middleware/auth.js';
import type { UserRecord } from '../types.js';
import { generateGadgetPngIcon } from '../utils/pngIcon.js';
import { generateStorePreviewPng } from '../utils/storePreviewPng.js';
import { mapGadgetRow, type RawGadgetRow } from './gadgetHelpers.js';
import { readStoredMediaBuffer } from './media.js';

function humanizeSlug(slug: string): string {
  return (
    slug
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, (ch) => ch.toUpperCase())
      .trim() || 'Hybrid Gadget'
  );
}

function resolveAccessiblePwaGadget(
  db: AppDatabase,
  slug: string,
  user: UserRecord | null
): RawGadgetRow | undefined {
  if (user) {
    const owned = db.sqlite
      .prepare(
        `SELECT * FROM gadgets
         WHERE owner_id = ?
           AND (slug = ? OR id = ? OR store_slug = ? OR unlisted_token = ?)
         ORDER BY updated_at DESC
         LIMIT 1`
      )
      .get(user.id, slug, slug, slug, slug) as RawGadgetRow | undefined;
    if (owned) return owned;
  }

  return db.sqlite
    .prepare(
      `SELECT * FROM gadgets
       WHERE (visibility = 'public_store' AND store_slug = ?)
          OR (visibility = 'unlisted' AND unlisted_token = ?)
       ORDER BY updated_at DESC
       LIMIT 1`
    )
    .get(slug, slug) as RawGadgetRow | undefined;
}

function servePwaIcon(
  db: AppDatabase,
  cfg: BackendEnv,
  slug: string,
  size: 192 | 512,
  user: UserRecord | null
): Response {
  const row = resolveAccessiblePwaGadget(db, slug, user);
  if (row?.icon_media_id) {
    const custom = readStoredMediaBuffer(db, cfg, row.icon_media_id);
    if (custom && custom.mimeType === 'image/png') {
      return new Response(new Uint8Array(custom.buffer), {
        status: 200,
        headers: {
          'Content-Type': 'image/png',
          'Cache-Control': 'public, max-age=3600',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }
  }

  const png = generateGadgetPngIcon(slug, size);
  return new Response(new Uint8Array(png), {
    status: 200,
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}

export function createPwaRoutes(db: AppDatabase, cfg: BackendEnv) {
  const pwaRouter = new Hono<{ Variables: AuthVariables }>();

  pwaRouter.get('/:slug/icon-192.png', (c) => {
    return servePwaIcon(db, cfg, c.req.param('slug'), 192, c.get('user'));
  });

  pwaRouter.get('/:slug/icon-512.png', (c) => {
    return servePwaIcon(db, cfg, c.req.param('slug'), 512, c.get('user'));
  });

  pwaRouter.get('/:slug/preview-1.png', (c) => {
    const png = generateStorePreviewPng(c.req.param('slug'), 1);
    return new Response(new Uint8Array(png), {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  });

  pwaRouter.get('/:slug/preview-2.png', (c) => {
    const png = generateStorePreviewPng(c.req.param('slug'), 2);
    return new Response(new Uint8Array(png), {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  });

  pwaRouter.get('/:slug/manifest.webmanifest', (c) => {
    const slug = c.req.param('slug');
    const row = resolveAccessiblePwaGadget(db, slug, c.get('user'));

    const resolvedName = row ? row.title : humanizeSlug(slug);
    const shortName = resolvedName.length > 24 ? resolvedName.slice(0, 24).trim() : resolvedName;
    const description = row?.subtitle
      ? `${row.subtitle} — Powered by ${cfg.appName}`
      : `Standalone Hybrid AI Gadget on ${cfg.appName}`;
    const encodedSlug = encodeURIComponent(slug);

    const manifest = {
      id: `/app/${encodedSlug}`,
      name: resolvedName,
      short_name: shortName,
      description,
      start_url: `/app/${encodedSlug}`,
      scope: `/app/${encodedSlug}`,
      display: 'standalone',
      display_override: ['window-controls-overlay', 'standalone'],
      orientation: 'any',
      background_color: '#0B0D11',
      theme_color: '#0B0D11',
      icons: [
        {
          src: `/api/v1/pwa/${encodedSlug}/icon-192.png`,
          sizes: '192x192',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: `/api/v1/pwa/${encodedSlug}/icon-192.png`,
          sizes: '192x192',
          type: 'image/png',
          purpose: 'maskable',
        },
        {
          src: `/api/v1/pwa/${encodedSlug}/icon-512.png`,
          sizes: '512x512',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: `/api/v1/pwa/${encodedSlug}/icon-512.png`,
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ],
    };

    return new Response(JSON.stringify(manifest, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/manifest+json; charset=utf-8',
        'Cache-Control': 'no-cache',
      },
    });
  });

  pwaRouter.get('/:slug/spec', (c) => {
    const slug = c.req.param('slug');
    const row = resolveAccessiblePwaGadget(db, slug, c.get('user'));

    if (!row) {
      return c.json({ error: 'PWA Gadget specification not found in database.' }, 404);
    }

    return c.json({ gadget: mapGadgetRow(row) });
  });

  return pwaRouter;
}
