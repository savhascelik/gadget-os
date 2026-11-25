import type { DatabaseSync } from 'node:sqlite';
import { defaultWindowState, upsertGadgetVersion } from '../routes/gadgetHelpers.js';
import { STORE_SPECS_A, type SeededStoreListingSpec } from './seedStoreSpecsA.js';
import { STORE_SPECS_B } from './seedStoreSpecsB.js';
import { STORE_SPECS_C } from './seedStoreSpecsC.js';

export const SYSTEM_CURATOR_ID = 'system_curator';

export const SEEDED_STORE_LISTINGS: SeededStoreListingSpec[] = [
  ...STORE_SPECS_A,
  ...STORE_SPECS_B,
  ...STORE_SPECS_C,
];

export function seedStoreCatalog(sqlite: DatabaseSync): void {
  const now = '2026-11-24T00:00:00.000Z';

  sqlite
    .prepare(
      `INSERT INTO users (id, username, role, email, display_name, avatar_color, settings_json, created_at)
       VALUES (?, 'gadgetos_team', 'admin', 'curator@gadgetos.local', 'GadgetOS Core Team', '#10B981', '{}', ?)
       ON CONFLICT(id) DO UPDATE SET
         username = excluded.username,
         display_name = excluded.display_name`
    )
    .run(SYSTEM_CURATOR_ID, now);

  const selectExisting = sqlite.prepare(`SELECT id FROM gadgets WHERE id = ? OR store_slug = ?`);
  const insertGadget = sqlite.prepare(`
    INSERT INTO gadgets (
      id, owner_id, slug, share_slug, is_shared, visibility, unlisted_token, store_slug,
      category, store_description, icon_media_id, screenshots_json, installs_count,
      author_display_name, forked_from_slug, title, subtitle, icon_name, version,
      spec_json, window_state_json, created_at, updated_at
    ) VALUES (
      ?, ?, ?, NULL, 0, 'public_store', NULL, ?,
      ?, ?, NULL, '[]', ?,
      'GadgetOS Core Team', NULL, ?, ?, ?, 1,
      ?, ?, ?, ?
    )
  `);

  for (const item of SEEDED_STORE_LISTINGS) {
    const existing = selectExisting.get(item.id, item.storeSlug) as { id: string } | undefined;
    if (existing) continue;

    const winState = defaultWindowState(item.spec);
    insertGadget.run(
      item.id,
      SYSTEM_CURATOR_ID,
      item.spec.slug,
      item.storeSlug,
      item.category,
      item.storeDescription,
      item.installsCount,
      item.spec.title,
      item.spec.subtitle,
      item.spec.iconName,
      JSON.stringify(item.spec),
      JSON.stringify(winState),
      now,
      now
    );

    upsertGadgetVersion(
      { sqlite } as unknown as Parameters<typeof upsertGadgetVersion>[0],
      item.id,
      1,
      item.spec,
      now
    );
  }

  sqlite
    .prepare(
      `UPDATE gadgets
       SET installs_count = (
         SELECT COUNT(*)
         FROM gadgets AS clones
         WHERE clones.forked_from_slug = gadgets.store_slug
           AND clones.owner_id != 'system_curator'
       )
       WHERE owner_id = 'system_curator' AND visibility = 'public_store'`
    )
    .run();
}
