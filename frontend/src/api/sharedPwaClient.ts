import type { GadgetSpec } from '../ai/gadgetSpec';
import { env } from '../config/env';
import { apiRequest } from './httpClient';
import {
  createDefaultWindowLayout,
  ensureOfflineSession,
  generateClientUnlistedToken,
  OFFLINE_USER_KEY,
  readOfflineGadgets,
  readOfflineMetrics,
  readOfflinePwaGadgetCache,
  readOfflineSharedMap,
  saveOfflineGadgets,
  saveOfflineMetrics,
  saveOfflinePwaGadgetCache,
  saveOfflineSharedMap,
  setStoredSessionToken,
  wrapDefaultGadgetsForDesktop,
  writeJson,
} from './offlineVault';
import type { DesktopGadgetRecord, SharedGadgetPayload, UserProfile } from './types';

export const sharedPwaClient = {
  async shareGadget(
    record: DesktopGadgetRecord
  ): Promise<{ shareSlug: string; sharePath: string; gadget: DesktopGadgetRecord }> {
    let targetRecord = record;
    try {
      let res: { shareSlug: string; sharePath: string; gadget: DesktopGadgetRecord };
      try {
        res = await apiRequest(`/gadgets/${encodeURIComponent(targetRecord.id)}/share`, {
          method: 'POST',
        });
      } catch (innerErr) {
        if ((innerErr as Error & { status?: number }).status === 404) {
          targetRecord = (
            await apiRequest<{ gadget: DesktopGadgetRecord }>('/gadgets', {
              method: 'POST',
              body: JSON.stringify({
                spec: record.spec,
                windowState: record.windowState,
                recordCompile: false,
              }),
            })
          ).gadget;
          res = await apiRequest(`/gadgets/${encodeURIComponent(targetRecord.id)}/share`, {
            method: 'POST',
          });
        } else {
          throw innerErr;
        }
      }
      const sharedMap = readOfflineSharedMap();
      sharedMap[res.shareSlug] = {
        shareSlug: res.shareSlug,
        author: { displayName: ensureOfflineSession().user.displayName },
        gadget: res.gadget,
      };
      saveOfflineSharedMap(sharedMap);
      return res;
    } catch {
      const shareSlug =
        record.unlistedToken && record.unlistedToken.startsWith('s_')
          ? record.unlistedToken
          : generateClientUnlistedToken();
      const sharedGadget: DesktopGadgetRecord = {
        ...record,
        shareSlug,
        unlistedToken: shareSlug,
        visibility: record.visibility === 'public_store' ? 'public_store' : 'unlisted',
        isShared: true,
        updatedAt: new Date().toISOString(),
      };
      const sharedMap = readOfflineSharedMap();
      sharedMap[shareSlug] = {
        shareSlug,
        author: { displayName: ensureOfflineSession().user.displayName },
        gadget: sharedGadget,
      };
      saveOfflineSharedMap(sharedMap);
      const metrics = readOfflineMetrics();
      saveOfflineMetrics({ ...metrics, sharedGadgets: metrics.sharedGadgets + 1 });
      return { shareSlug, sharePath: `/g/${shareSlug}`, gadget: sharedGadget };
    }
  },

  async getSharedGadget(
    slug: string,
    fallbackSpecs: GadgetSpec[] = []
  ): Promise<SharedGadgetPayload | null> {
    try {
      return await apiRequest<SharedGadgetPayload>(`/shared/${encodeURIComponent(slug)}`);
    } catch {
      const sharedMap = readOfflineSharedMap();
      if (sharedMap[slug]) return sharedMap[slug];

      const cached = readOfflineGadgets() ?? [];
      const fromCache = cached.find((g) => g.shareSlug === slug || g.slug === slug);
      if (fromCache) {
        return { shareSlug: slug, author: { displayName: 'Workspace Creator' }, gadget: fromCache };
      }

      const fromDefaults = fallbackSpecs.find((s) => s.slug === slug || s.id === slug);
      if (fromDefaults) {
        const [wrapped] = wrapDefaultGadgetsForDesktop([fromDefaults], 'system');
        return {
          shareSlug: slug,
          author: { displayName: env.appName },
          gadget: { ...wrapped, shareSlug: slug, isShared: true },
        };
      }
      return null;
    }
  },

  async forkSharedGadget(
    slug: string,
    fallbackSpecs: GadgetSpec[] = []
  ): Promise<DesktopGadgetRecord> {
    try {
      const data = await apiRequest<{
        gadget: DesktopGadgetRecord;
        token?: string;
        user?: UserProfile;
      }>(`/shared/${encodeURIComponent(slug)}/fork`, { method: 'POST' });
      if (data.token) setStoredSessionToken(data.token);
      if (data.user) writeJson(OFFLINE_USER_KEY, data.user);
      const cached = readOfflineGadgets() ?? [];
      saveOfflineGadgets([
        ...cached,
        { ...data.gadget, windowState: { ...data.gadget.windowState, isOpen: true } },
      ]);
      return data.gadget;
    } catch {
      const resolved = await this.getSharedGadget(slug, fallbackSpecs);
      if (!resolved) throw new Error(`Shared Gadget "${slug}" could not be found.`);
      const forkedId = `gad_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      const forkedSpec: GadgetSpec = { ...resolved.gadget.spec, id: forkedId, version: 1 };
      const now = new Date().toISOString();
      const forkedRecord: DesktopGadgetRecord = {
        id: forkedId,
        ownerId: ensureOfflineSession().user.id,
        slug: resolved.gadget.slug,
        shareSlug: null,
        isShared: false,
        forkedFromSlug: slug,
        title: forkedSpec.title,
        subtitle: forkedSpec.subtitle,
        iconName: forkedSpec.iconName,
        version: 1,
        spec: forkedSpec,
        windowState: createDefaultWindowLayout(forkedSpec, 3, true),
        createdAt: now,
        updatedAt: now,
      };
      const cached = readOfflineGadgets() ?? [];
      saveOfflineGadgets([...cached, forkedRecord]);
      return forkedRecord;
    }
  },

  async fetchPwaGadgetSpec(
    slug: string,
    fallbackSpecs: GadgetSpec[] = []
  ): Promise<DesktopGadgetRecord | null> {
    try {
      const res = await apiRequest<{ gadget: DesktopGadgetRecord }>(
        `/pwa/${encodeURIComponent(slug)}/spec`
      );
      if (res.gadget) {
        saveOfflinePwaGadgetCache(slug, res.gadget);
        return res.gadget;
      }
    } catch {
      // Fall back to local cache or defaults
    }

    const pwaCached = readOfflinePwaGadgetCache(slug);
    if (pwaCached) return pwaCached;

    const desktopCached = readOfflineGadgets() ?? [];
    const fromDesktop = desktopCached.find(
      (g) => g.slug === slug || g.shareSlug === slug || g.id === slug
    );
    if (fromDesktop) {
      saveOfflinePwaGadgetCache(slug, fromDesktop);
      return fromDesktop;
    }

    const fromDefaults = fallbackSpecs.find((s) => s.slug === slug || s.id === slug);
    if (fromDefaults) {
      const [wrapped] = wrapDefaultGadgetsForDesktop([fromDefaults], 'system');
      saveOfflinePwaGadgetCache(slug, wrapped);
      return wrapped;
    }
    return null;
  },
};
