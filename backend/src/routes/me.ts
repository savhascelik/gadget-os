import { Hono } from 'hono';
import { assertActiveGeminiModel, type BackendEnv } from '../config/env.js';
import type { AppDatabase } from '../db/database.js';
import type { AuthVariables } from '../middleware/auth.js';
import type { UserSettings } from '../types.js';
import { buildAuthSessionBundle, readUserSettings } from './authHelpers.js';

const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

export function createMeRoutes(db: AppDatabase, cfg: BackendEnv) {
  const router = new Hono<{ Variables: AuthVariables }>();

  router.get('/', (c) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Authentication required.' }, 401);

    const bundle = buildAuthSessionBundle(db, cfg, user);
    return c.json(bundle);
  });

  router.put('/settings', async (c) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Authentication required.' }, 401);

    let body: Record<string, unknown>;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON payload.' }, 400);
    }

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return c.json({ error: 'Settings payload must be a JSON object.' }, 400);
    }

    const prevSettings = readUserSettings(db, user.id);
    const nextSettings: UserSettings = { ...prevSettings };

    if (body.theme === 'dark' || body.theme === 'light') {
      nextSettings.theme = body.theme;
    }
    if (typeof body.locale === 'string' && body.locale.trim()) {
      nextSettings.locale = body.locale.trim().slice(0, 12);
    }
    if (typeof body.preferredArchitectModel === 'string' && body.preferredArchitectModel.trim()) {
      const candidateModel = body.preferredArchitectModel.trim();
      try {
        assertActiveGeminiModel(candidateModel, 'preferredArchitectModel');
      } catch (err) {
        return c.json({ error: err instanceof Error ? err.message : 'Invalid model.' }, 400);
      }
      nextSettings.preferredArchitectModel = candidateModel;
    }

    for (const [k, v] of Object.entries(body)) {
      if (['theme', 'locale', 'preferredArchitectModel', 'displayName', 'avatarColor'].includes(k)) {
        continue;
      }
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
        nextSettings[k] = v;
      }
    }

    const nextDisplayName =
      typeof body.displayName === 'string' && body.displayName.trim().length > 0
        ? body.displayName.trim().slice(0, 48)
        : user.displayName;

    const nextAvatarColor =
      typeof body.avatarColor === 'string' && HEX_COLOR_REGEX.test(body.avatarColor.trim())
        ? body.avatarColor.trim()
        : user.avatarColor;

    db.sqlite
      .prepare(`UPDATE users SET display_name = ?, avatar_color = ?, settings_json = ? WHERE id = ?`)
      .run(nextDisplayName, nextAvatarColor, JSON.stringify(nextSettings), user.id);

    const updatedUser = {
      ...user,
      displayName: nextDisplayName,
      avatarColor: nextAvatarColor,
    };
    return c.json(buildAuthSessionBundle(db, cfg, updatedUser));
  });

  return router;
}
