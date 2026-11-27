import type { DeclaredToolSpec, GadgetSpec } from '../ai/gadgetSpec';
import {
  ensureOfflineSession,
  OFFLINE_VERSIONS_KEY,
  readJson,
  readOfflineGadgets,
  saveOfflineGadgets,
  slugify,
  writeJson,
} from './offlineVault';
import type { DesktopGadgetRecord, GadgetVersionSnapshot } from './types';

export function recordOfflineGadgetVersion(
  gadgetId: string,
  spec: GadgetSpec,
  createdAt = new Date().toISOString(),
  meta?: { userPrompt?: string; assistantNote?: string }
): GadgetVersionSnapshot[] {
  const vault = readJson<Record<string, GadgetVersionSnapshot[]>>(OFFLINE_VERSIONS_KEY, {});
  const list = vault[gadgetId] ? [...vault[gadgetId]] : [];
  const idx = list.findIndex((entry) => entry.version === spec.version);
  const prev = idx >= 0 ? list[idx] : undefined;
  const nanoCount = Array.isArray(spec.nanoTasks) ? spec.nanoTasks.length : 0;
  const defaultNote =
    spec.architectSummary?.taughtToNano ||
    `${spec.title} · ${nanoCount} Local Nano task${nanoCount === 1 ? '' : 's'}`;
  const snapshot: GadgetVersionSnapshot = {
    version: spec.version,
    spec: { ...spec, id: gadgetId },
    createdAt,
    userPrompt:
      typeof meta?.userPrompt === 'string'
        ? meta.userPrompt.trim()
        : (prev?.userPrompt ?? ''),
    assistantNote:
      typeof meta?.assistantNote === 'string' && meta.assistantNote.trim()
        ? meta.assistantNote.trim()
        : (prev?.assistantNote || defaultNote),
  };
  if (idx >= 0) list[idx] = snapshot;
  else list.push(snapshot);
  list.sort((a, b) => b.version - a.version);
  vault[gadgetId] = list;
  writeJson(OFFLINE_VERSIONS_KEY, vault);
  return list;
}

export function syncOfflineGadgetVersions(
  gadgetId: string,
  versions: GadgetVersionSnapshot[]
): void {
  if (!versions.length) return;
  const vault = readJson<Record<string, GadgetVersionSnapshot[]>>(OFFLINE_VERSIONS_KEY, {});
  vault[gadgetId] = [...versions].sort((a, b) => b.version - a.version);
  writeJson(OFFLINE_VERSIONS_KEY, vault);
}

export function getOfflineGadgetVersions(record: DesktopGadgetRecord): GadgetVersionSnapshot[] {
  const vault = readJson<Record<string, GadgetVersionSnapshot[]>>(OFFLINE_VERSIONS_KEY, {});
  const existing = vault[record.id];
  if (existing && existing.length > 0) {
    if (!existing.some((v) => v.version === record.version)) {
      return recordOfflineGadgetVersion(record.id, record.spec, record.updatedAt);
    }
    return existing;
  }
  return recordOfflineGadgetVersion(record.id, record.spec, record.createdAt);
}

export function getNextOfflineVersionNumber(record: DesktopGadgetRecord): number {
  const existing = getOfflineGadgetVersions(record);
  const maxStored = existing.reduce((acc, v) => Math.max(acc, v.version), record.version);
  return maxStored + 1;
}

export function activateOfflineGadgetVersion(
  record: DesktopGadgetRecord,
  targetVersion: number
): { gadget: DesktopGadgetRecord; versions: GadgetVersionSnapshot[] } {
  const versions = getOfflineGadgetVersions(record);
  const match = versions.find((v) => v.version === targetVersion);
  if (!match) throw new Error(`Version v${targetVersion} not found in history.`);

  const nextSpec: GadgetSpec = { ...match.spec, id: record.id, version: targetVersion };
  const updated: DesktopGadgetRecord = {
    ...record,
    title: nextSpec.title,
    subtitle: nextSpec.subtitle,
    iconName: nextSpec.iconName,
    slug: slugify(nextSpec.slug || nextSpec.title),
    version: targetVersion,
    spec: nextSpec,
    updatedAt: new Date().toISOString(),
  };
  const cached = readOfflineGadgets() ?? [];
  const exists = cached.some((g) => g.id === record.id);
  saveOfflineGadgets(
    exists ? cached.map((g) => (g.id === record.id ? updated : g)) : [...cached, updated]
  );
  return { gadget: updated, versions };
}

function namespaceDeclaredToolsForFork(
  tools: DeclaredToolSpec[],
  forkSlug: string
): DeclaredToolSpec[] {
  const prefix = forkSlug.replace(/[^a-z0-9]+/gi, '_').toLowerCase();
  return (tools ?? []).map((t) => {
    const leaf = t.name.includes('.') ? t.name.split('.').slice(1).join('.') : t.name;
    return { ...t, name: `${prefix}.${leaf}` };
  });
}

export function forkOfflineOwnedGadget(record: DesktopGadgetRecord): DesktopGadgetRecord {
  const forkedId = `gad_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
  const shortRand = crypto.randomUUID().replace(/-/g, '').slice(0, 4);
  const forkSlug = slugify(`${record.slug}-fork-${shortRand}`);
  const forkTitle = `${record.title} (Fork)`;
  const now = new Date().toISOString();

  const forkedSpec: GadgetSpec = {
    ...record.spec,
    id: forkedId,
    slug: forkSlug,
    title: forkTitle,
    version: 1,
    declaredTools: namespaceDeclaredToolsForFork(record.spec.declaredTools, forkSlug),
  };

  const forkedRecord: DesktopGadgetRecord = {
    id: forkedId,
    ownerId: ensureOfflineSession().user.id,
    slug: forkSlug,
    shareSlug: null,
    isShared: false,
    forkedFromSlug: record.slug,
    title: forkTitle,
    subtitle: forkedSpec.subtitle,
    iconName: forkedSpec.iconName,
    version: 1,
    spec: forkedSpec,
    windowState: {
      ...record.windowState,
      x: record.windowState.x + 36,
      y: record.windowState.y + 36,
      isOpen: true,
      isMinimized: false,
      zIndex: record.windowState.zIndex + 1,
    },
    createdAt: now,
    updatedAt: now,
  };

  const cached = readOfflineGadgets() ?? [];
  saveOfflineGadgets([...cached, forkedRecord]);
  recordOfflineGadgetVersion(forkedId, forkedSpec, now, {
    userPrompt: `Forked from ${record.title} (v${record.version})`,
  });
  return forkedRecord;
}
