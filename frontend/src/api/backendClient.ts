import type { GadgetSpec } from '../ai/gadgetSpec';
import { apiRequest } from './httpClient';
import {
  activateOfflineGadgetVersion,
  createDefaultWindowLayout,
  ensureOfflineSession,
  forkOfflineOwnedGadget,
  getNextOfflineVersionNumber,
  getOfflineGadgetVersions,
  readOfflineGadgets,
  readOfflineMetrics,
  recordOfflineGadgetVersion,
  saveOfflineGadgets,
  saveOfflineMetrics,
  slugify,
  syncOfflineGadgetVersions,
  wrapDefaultGadgetsForDesktop,
} from './offlineVault';
import { authMeClient } from './authMeClient';
import { creditsAiClient } from './creditsAiClient';
import { sessionTelemetryClient } from './sessionTelemetryClient';
import { sharedPwaClient } from './sharedPwaClient';
import { storeMediaClient } from './storeMediaClient';
import type { DesktopGadgetRecord, GadgetVersionSnapshot, WindowLayoutState } from './types';

export * from './types';
export * from './offlineVault';
export * from './httpClient';
export * from './authMeClient';
export * from './creditsAiClient';
export * from './storeMediaClient';

const inFlightVersionFetches = new Map<string, Promise<GadgetVersionSnapshot[]>>();

export const backendClient = {
  ...sessionTelemetryClient,
  ...authMeClient,
  ...creditsAiClient,
  ...sharedPwaClient,
  ...storeMediaClient,

  async loadDesktopGadgets(
    defaultSpecs: GadgetSpec[],
    ownerId: string
  ): Promise<DesktopGadgetRecord[]> {
    try {
      const data = await apiRequest<{ gadgets: DesktopGadgetRecord[] }>('/desktop');
      if (data.gadgets.length > 0) {
        const existingSlugs = new Set(data.gadgets.map((g) => g.slug));
        const missingDefaults = wrapDefaultGadgetsForDesktop(
          defaultSpecs.filter((d) => !existingSlugs.has(d.slug)),
          ownerId
        );
        const combined = [...missingDefaults, ...data.gadgets];
        saveOfflineGadgets(combined);
        return combined;
      }
    } catch {
      // Fall back to local cache
    }
    const cached = readOfflineGadgets();
    if (cached && cached.length > 0) return cached;

    const seeded = wrapDefaultGadgetsForDesktop(defaultSpecs, ownerId);
    saveOfflineGadgets(seeded);
    return seeded;
  },

  async saveDesktopLayout(
    windows: Record<string, Partial<WindowLayoutState>>,
    currentRecords: DesktopGadgetRecord[]
  ): Promise<void> {
    const merged = currentRecords.map((rec) =>
      windows[rec.id] ? { ...rec, windowState: { ...rec.windowState, ...windows[rec.id] } } : rec
    );
    saveOfflineGadgets(merged);
    try {
      await apiRequest('/desktop/layout', { method: 'PUT', body: JSON.stringify({ windows }) });
    } catch {
      // Offline cache already updated
    }
  },

  async createGadget(
    spec: GadgetSpec,
    windowState: Partial<WindowLayoutState>,
    recordCompile = true,
    userPrompt?: string
  ): Promise<DesktopGadgetRecord> {
    try {
      const data = await apiRequest<{ gadget: DesktopGadgetRecord }>('/gadgets', {
        method: 'POST',
        body: JSON.stringify({ spec, windowState, recordCompile, userPrompt }),
      });
      const cached = readOfflineGadgets() ?? [];
      saveOfflineGadgets([...cached.filter((g) => g.id !== data.gadget.id), data.gadget]);
      recordOfflineGadgetVersion(data.gadget.id, data.gadget.spec, data.gadget.createdAt, { userPrompt });
      return data.gadget;
    } catch (err) {
      if ((err as Error & { status?: number }).status === 429) throw err;
      const now = new Date().toISOString();
      const record: DesktopGadgetRecord = {
        id: spec.id,
        ownerId: ensureOfflineSession().user.id,
        slug: slugify(spec.slug || spec.title),
        shareSlug: null,
        isShared: false,
        forkedFromSlug: null,
        title: spec.title,
        subtitle: spec.subtitle,
        iconName: spec.iconName,
        version: spec.version,
        spec,
        windowState: { ...createDefaultWindowLayout(spec, 2, true), ...windowState },
        createdAt: now,
        updatedAt: now,
      };
      const cached = readOfflineGadgets() ?? [];
      saveOfflineGadgets([...cached.filter((g) => g.id !== record.id), record]);
      recordOfflineGadgetVersion(record.id, record.spec, now, { userPrompt });
      if (recordCompile) {
        const metrics = readOfflineMetrics();
        saveOfflineMetrics({ ...metrics, cloudCompiles: metrics.cloudCompiles + 1 });
      }
      return record;
    }
  },

  async updateGadget(
    existingRecord: DesktopGadgetRecord,
    patch: {
      spec?: GadgetSpec;
      windowState?: Partial<WindowLayoutState>;
      recordCompile?: boolean;
      userPrompt?: string;
    }
  ): Promise<DesktopGadgetRecord> {
    recordOfflineGadgetVersion(existingRecord.id, existingRecord.spec, existingRecord.updatedAt);

    try {
      const data = await apiRequest<{ gadget: DesktopGadgetRecord }>(
        `/gadgets/${encodeURIComponent(existingRecord.id)}`,
        { method: 'PUT', body: JSON.stringify(patch) }
      );
      const cached = readOfflineGadgets() ?? [];
      saveOfflineGadgets(cached.map((g) => (g.id === existingRecord.id ? data.gadget : g)));
      recordOfflineGadgetVersion(data.gadget.id, data.gadget.spec, data.gadget.updatedAt, {
        userPrompt: patch.userPrompt,
      });
      return data.gadget;
    } catch (err) {
      const status = (err as Error & { status?: number }).status;
      if (status === 404 && patch.spec) {
        try {
          const seeded = await this.createGadget(
            existingRecord.spec,
            existingRecord.windowState,
            false
          );
          return await this.updateGadget(seeded, patch);
        } catch {
          // Fall through to offline update
        }
      }
      if (status === 429) throw err;

      const nextVersion = patch.spec
        ? getNextOfflineVersionNumber(existingRecord)
        : existingRecord.version;
      const nextSpec: GadgetSpec = patch.spec
        ? { ...patch.spec, id: existingRecord.id, version: nextVersion }
        : existingRecord.spec;
      const now = new Date().toISOString();
      const updated: DesktopGadgetRecord = {
        ...existingRecord,
        title: nextSpec.title,
        subtitle: nextSpec.subtitle,
        iconName: nextSpec.iconName,
        slug: slugify(nextSpec.slug || nextSpec.title),
        version: nextVersion,
        spec: nextSpec,
        windowState: patch.windowState
          ? { ...existingRecord.windowState, ...patch.windowState }
          : existingRecord.windowState,
        updatedAt: now,
      };
      const cached = readOfflineGadgets() ?? [];
      const exists = cached.some((g) => g.id === existingRecord.id);
      saveOfflineGadgets(
        exists ? cached.map((g) => (g.id === existingRecord.id ? updated : g)) : [...cached, updated]
      );
      if (patch.spec) {
        recordOfflineGadgetVersion(updated.id, updated.spec, now, { userPrompt: patch.userPrompt });
      }
      if (patch.recordCompile) {
        const metrics = readOfflineMetrics();
        saveOfflineMetrics({ ...metrics, cloudCompiles: metrics.cloudCompiles + 1 });
      }
      return updated;
    }
  },

  async fetchGadgetVersions(record: DesktopGadgetRecord): Promise<GadgetVersionSnapshot[]> {
    const key = `${record.id}:v${record.version}`;
    const existing = inFlightVersionFetches.get(key);
    if (existing) return existing;

    const promise = (async () => {
      try {
        const data = await apiRequest<{
          gadget: DesktopGadgetRecord;
          versions: GadgetVersionSnapshot[];
        }>(`/gadgets/${encodeURIComponent(record.id)}`);
        if (data.versions && data.versions.length > 0) {
          syncOfflineGadgetVersions(record.id, data.versions);
          return data.versions;
        }
      } catch {
        // Offline or default built-in Gadget
      } finally {
        inFlightVersionFetches.delete(key);
      }
      return getOfflineGadgetVersions(record);
    })();

    inFlightVersionFetches.set(key, promise);
    return promise;
  },

  async activateGadgetVersion(
    record: DesktopGadgetRecord,
    version: number
  ): Promise<{ gadget: DesktopGadgetRecord; versions: GadgetVersionSnapshot[] }> {
    recordOfflineGadgetVersion(record.id, record.spec, record.updatedAt);
    try {
      const data = await apiRequest<{
        gadget: DesktopGadgetRecord;
        versions: GadgetVersionSnapshot[];
      }>(`/gadgets/${encodeURIComponent(record.id)}/versions/${version}/activate`, {
        method: 'POST',
      });
      const cached = readOfflineGadgets() ?? [];
      saveOfflineGadgets(cached.map((g) => (g.id === record.id ? data.gadget : g)));
      syncOfflineGadgetVersions(record.id, data.versions);
      return data;
    } catch {
      return activateOfflineGadgetVersion(record, version);
    }
  },

  async forkOwnedGadget(record: DesktopGadgetRecord): Promise<DesktopGadgetRecord> {
    try {
      let sourceId = record.id;
      try {
        const data = await apiRequest<{ gadget: DesktopGadgetRecord }>(
          `/gadgets/${encodeURIComponent(sourceId)}/fork`,
          { method: 'POST' }
        );
        const cached = readOfflineGadgets() ?? [];
        saveOfflineGadgets([...cached, data.gadget]);
        recordOfflineGadgetVersion(data.gadget.id, data.gadget.spec, data.gadget.createdAt);
        return data.gadget;
      } catch (innerErr) {
        if ((innerErr as Error & { status?: number }).status === 404) {
          const seeded = await apiRequest<{ gadget: DesktopGadgetRecord }>('/gadgets', {
            method: 'POST',
            body: JSON.stringify({
              spec: record.spec,
              windowState: record.windowState,
              recordCompile: false,
            }),
          });
          sourceId = seeded.gadget.id;
          const forked = await apiRequest<{ gadget: DesktopGadgetRecord }>(
            `/gadgets/${encodeURIComponent(sourceId)}/fork`,
            { method: 'POST' }
          );
          const cached = readOfflineGadgets() ?? [];
          saveOfflineGadgets([...cached, forked.gadget]);
          recordOfflineGadgetVersion(forked.gadget.id, forked.gadget.spec, forked.gadget.createdAt);
          return forked.gadget;
        }
        throw innerErr;
      }
    } catch {
      return forkOfflineOwnedGadget(record);
    }
  },
};
