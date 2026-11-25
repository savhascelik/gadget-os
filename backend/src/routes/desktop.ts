import { Hono } from 'hono';
import type { AppDatabase } from '../db/database.js';
import type { AuthVariables } from '../middleware/auth.js';
import { mapGadgetRow } from './gadgets.js';
import type { WindowState } from '../types.js';

export function createDesktopRoutes(db: AppDatabase) {
  const router = new Hono<{ Variables: AuthVariables }>();

  router.get('/', (c) => {
    const user = c.get('user');
    if (!user) {
      return c.json({ error: 'Authentication required.' }, 401);
    }

    const rows = db.sqlite
      .prepare(`SELECT * FROM gadgets WHERE owner_id = ? ORDER BY updated_at DESC`)
      .all(user.id) as unknown as Parameters<typeof mapGadgetRow>[0][];

    return c.json({
      user,
      gadgets: rows.map(mapGadgetRow),
    });
  });

  router.put('/layout', async (c) => {
    const user = c.get('user');
    if (!user) {
      return c.json({ error: 'Authentication required.' }, 401);
    }

    let body: { windows?: Record<string, Partial<WindowState>> };
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON payload.' }, 400);
    }

    const windows = body.windows ?? {};
    const now = new Date().toISOString();
    let updatedCount = 0;

    const selectStmt = db.sqlite.prepare(
      `SELECT window_state_json FROM gadgets WHERE id = ? AND owner_id = ?`
    );
    const updateStmt = db.sqlite.prepare(
      `UPDATE gadgets SET window_state_json = ?, updated_at = ? WHERE id = ? AND owner_id = ?`
    );

    for (const [gadgetId, patch] of Object.entries(windows)) {
      const existing = selectStmt.get(gadgetId, user.id) as { window_state_json: string } | undefined;
      if (!existing) continue;
      const merged: WindowState = {
        ...(JSON.parse(existing.window_state_json) as WindowState),
        ...patch,
      };
      updateStmt.run(JSON.stringify(merged), now, gadgetId, user.id);
      updatedCount += 1;
    }

    return c.json({ updatedCount });
  });

  return router;
}
