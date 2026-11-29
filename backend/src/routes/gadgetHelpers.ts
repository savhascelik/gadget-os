import crypto from 'node:crypto';
import type { AppDatabase } from '../db/database.js';
import type {
  GadgetRecord,
  GadgetVisibility,
  StoreCategory,
  StoredGadgetSpec,
  WindowState,
} from '../types.js';

export const VALID_STORE_CATEGORIES: StoreCategory[] = [
  'vision_ocr',
  'finance_freelance',
  'productivity',
  'legal_docs',
  'devtools',
  'games',
];

export interface RawGadgetRow {
  id: string;
  owner_id: string;
  slug: string;
  share_slug: string | null;
  is_shared: number;
  visibility?: string;
  unlisted_token?: string | null;
  store_slug?: string | null;
  category?: string;
  store_description?: string;
  icon_media_id?: string | null;
  screenshots_json?: string;
  installs_count?: number;
  author_display_name?: string;
  forked_from_slug: string | null;
  title: string;
  subtitle: string;
  icon_name: string;
  version: number;
  spec_json: string;
  window_state_json: string;
  created_at: string;
  updated_at: string;
  [key: string]: unknown;
}

export interface GadgetVersionEntry {
  version: number;
  spec: StoredGadgetSpec;
  createdAt: string;
  userPrompt: string;
  assistantNote: string;
}

export function generateUnlistedToken(): string {
  return `s_${crypto.randomBytes(18).toString('base64url')}`;
}

export function slugify(value: string): string {
  const base = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
  return base || 'gadget';
}

export function defaultWindowState(spec?: Partial<StoredGadgetSpec>): WindowState {
  return {
    x: 96,
    y: 72,
    width: spec?.windowSize?.width ?? 680,
    height: spec?.windowSize?.height ?? 520,
    isOpen: true,
    isMinimized: false,
    isMaximized: false,
    zIndex: 10,
  };
}

export function parseScreenshotsJson(raw: string | undefined | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string')
      : [];
  } catch {
    return [];
  }
}

export function mapGadgetRow(row: RawGadgetRow): GadgetRecord {
  const visibility: GadgetVisibility =
    row.visibility === 'public_store' || row.visibility === 'unlisted'
      ? row.visibility
      : row.is_shared === 1
        ? 'unlisted'
        : 'private';

  const category: StoreCategory = VALID_STORE_CATEGORIES.includes(row.category as StoreCategory)
    ? (row.category as StoreCategory)
    : 'productivity';

  const iconMediaId = row.icon_media_id ?? null;

  return {
    id: row.id,
    ownerId: row.owner_id,
    slug: row.slug,
    shareSlug: row.share_slug,
    isShared: row.is_shared === 1 || visibility !== 'private',
    visibility,
    unlistedToken: row.unlisted_token ?? null,
    storeSlug: row.store_slug ?? null,
    category,
    storeDescription: row.store_description ?? '',
    iconMediaId,
    iconUrl: iconMediaId ? `/api/v1/media/${iconMediaId}` : null,
    screenshotUrls: parseScreenshotsJson(row.screenshots_json),
    installsCount: Number(row.installs_count ?? 0),
    authorDisplayName: row.author_display_name || 'Creator',
    forkedFromSlug: row.forked_from_slug,
    title: row.title,
    subtitle: row.subtitle,
    iconName: row.icon_name,
    version: row.version,
    spec: JSON.parse(row.spec_json) as StoredGadgetSpec,
    windowState: JSON.parse(row.window_state_json) as WindowState,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listGadgetVersions(db: AppDatabase, gadgetId: string): GadgetVersionEntry[] {
  const rows = db.sqlite
    .prepare(
      `SELECT version, spec_json, created_at, user_prompt, assistant_note
       FROM gadget_versions
       WHERE gadget_id = ?
       ORDER BY version DESC`
    )
    .all(gadgetId) as Array<{
    version: number;
    spec_json: string;
    created_at: string;
    user_prompt?: string;
    assistant_note?: string;
  }>;

  return rows.map((v) => {
    const spec = JSON.parse(v.spec_json) as StoredGadgetSpec;
    const nanoCount = Array.isArray(spec.nanoTasks) ? spec.nanoTasks.length : 0;
    const fallbackNote =
      spec.architectSummary?.taughtToNano ||
      `${spec.title} · ${nanoCount} Local Nano task${nanoCount === 1 ? '' : 's'}`;
    return {
      version: v.version,
      spec,
      createdAt: v.created_at,
      userPrompt: v.user_prompt ?? '',
      assistantNote: v.assistant_note || fallbackNote,
    };
  });
}

export function upsertGadgetVersion(
  db: AppDatabase,
  gadgetId: string,
  version: number,
  spec: StoredGadgetSpec,
  createdAt: string,
  meta?: { userPrompt?: string; assistantNote?: string }
): void {
  const existing = db.sqlite
    .prepare(
      `SELECT id, user_prompt, assistant_note FROM gadget_versions WHERE gadget_id = ? AND version = ?`
    )
    .get(gadgetId, version) as
    | { id: number; user_prompt?: string; assistant_note?: string }
    | undefined;

  const nanoCount = Array.isArray(spec.nanoTasks) ? spec.nanoTasks.length : 0;
  const defaultNote =
    spec.architectSummary?.taughtToNano ||
    `${spec.title} · ${nanoCount} Local Nano task${nanoCount === 1 ? '' : 's'}`;
  const cleanPrompt =
    typeof meta?.userPrompt === 'string' ? meta.userPrompt.trim().slice(0, 4000) : undefined;
  const cleanNote =
    typeof meta?.assistantNote === 'string' && meta.assistantNote.trim()
      ? meta.assistantNote.trim().slice(0, 1000)
      : undefined;

  if (existing) {
    db.sqlite
      .prepare(
        `UPDATE gadget_versions
         SET spec_json = ?, created_at = ?, user_prompt = ?, assistant_note = ?
         WHERE id = ?`
      )
      .run(
        JSON.stringify(spec),
        createdAt,
        cleanPrompt ?? existing.user_prompt ?? '',
        cleanNote ?? (existing.assistant_note || defaultNote),
        existing.id
      );
  } else {
    db.sqlite
      .prepare(
        `INSERT OR REPLACE INTO gadget_versions (gadget_id, version, spec_json, created_at, user_prompt, assistant_note)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        gadgetId,
        version,
        JSON.stringify(spec),
        createdAt,
        cleanPrompt ?? '',
        cleanNote ?? defaultNote
      );
  }
}

export function namespaceDeclaredTools(
  declaredTools: unknown[] | undefined,
  forkSlug: string
): unknown[] {
  if (!Array.isArray(declaredTools) || declaredTools.length === 0) return [];
  const prefix = forkSlug.replace(/[^a-z0-9]+/gi, '_').toLowerCase();
  return declaredTools.map((raw) => {
    if (!raw || typeof raw !== 'object') return raw;
    const tool = raw as Record<string, unknown>;
    const rawName = typeof tool.name === 'string' ? tool.name : 'action';
    const leaf = rawName.includes('.') ? rawName.split('.').slice(1).join('.') : rawName;
    return { ...tool, name: `${prefix}.${leaf}` };
  });
}
