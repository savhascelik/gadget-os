import { apiRequest } from './httpClient';
import {
  ensureOfflineSession,
  generateClientUnlistedToken,
  readOfflineGadgets,
  readOfflineSharedMap,
  saveOfflineGadgets,
  saveOfflineSharedMap,
  slugify,
} from './offlineVault';
import type {
  DesktopGadgetRecord,
  GadgetVisibility,
  MediaUploadResult,
  StoreCategory,
} from './types';

const OFFLINE_MEDIA_DATA_URLS = new Map<string, string>();

export function resolveMediaPreviewUrl(url: string): string {
  return OFFLINE_MEDIA_DATA_URLS.get(url) ?? url;
}

export async function uploadMediaBase64(params: {
  dataBase64: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  purpose?: 'icon' | 'screenshot';
}): Promise<MediaUploadResult> {
  try {
    return await apiRequest<MediaUploadResult>('/media', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  } catch (err) {
    const status = (err as Error & { status?: number }).status;
    if (status && status >= 400 && status < 500) throw err;
    const mediaId = `med_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    const url = `/api/v1/media/${mediaId}`;
    const dataUrl = params.dataBase64.startsWith('data:')
      ? params.dataBase64
      : `data:${params.mimeType};base64,${params.dataBase64}`;
    OFFLINE_MEDIA_DATA_URLS.set(url, dataUrl);
    return {
      mediaId,
      url,
      mimeType: params.mimeType,
      byteSize: Math.ceil(params.dataBase64.length * 0.75),
      width: 512,
      height: 512,
    };
  }
}

async function ensureServerGadgetExists(record: DesktopGadgetRecord): Promise<string> {
  const created = await apiRequest<{ gadget: DesktopGadgetRecord }>('/gadgets', {
    method: 'POST',
    body: JSON.stringify({
      spec: record.spec,
      windowState: record.windowState,
      recordCompile: false,
    }),
  });
  return created.gadget.id;
}

export async function publishGadgetToStore(
  gadgetOrId: DesktopGadgetRecord | string,
  payload: {
    category: StoreCategory;
    storeDescription: string;
    iconMediaId?: string | null;
    screenshotUrls?: string[];
  }
): Promise<{
  storeSlug: string;
  storePath: string;
  pwaUrl: string;
  gadget: DesktopGadgetRecord;
}> {
  const targetId = typeof gadgetOrId === 'string' ? gadgetOrId : gadgetOrId.id;
  try {
    try {
      return await apiRequest(`/gadgets/${encodeURIComponent(targetId)}/publish-store`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    } catch (innerErr) {
      if (
        (innerErr as Error & { status?: number }).status === 404 &&
        typeof gadgetOrId !== 'string'
      ) {
        const seededId = await ensureServerGadgetExists(gadgetOrId);
        return await apiRequest(`/gadgets/${encodeURIComponent(seededId)}/publish-store`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      throw innerErr;
    }
  } catch (err) {
    const status = (err as Error & { status?: number }).status;
    if (status && status >= 400 && status < 500) throw err;
    const cached = readOfflineGadgets() ?? [];
    const base =
      typeof gadgetOrId !== 'string' ? gadgetOrId : cached.find((g) => g.id === targetId);
    if (!base) throw err;

    const storeSlug = slugify(base.storeSlug || base.slug || base.title);
    const iconUrl = payload.iconMediaId
      ? `/api/v1/media/${payload.iconMediaId}`
      : base.iconUrl ?? null;
    const updated: DesktopGadgetRecord = {
      ...base,
      visibility: 'public_store',
      isShared: true,
      storeSlug,
      category: payload.category,
      storeDescription: payload.storeDescription,
      iconMediaId: payload.iconMediaId ?? null,
      iconUrl,
      screenshotUrls: payload.screenshotUrls ?? [],
      authorDisplayName: ensureOfflineSession().user.displayName,
      updatedAt: new Date().toISOString(),
    };
    saveOfflineGadgets(
      cached.some((g) => g.id === updated.id)
        ? cached.map((g) => (g.id === updated.id ? updated : g))
        : [...cached, updated]
    );
    return {
      storeSlug,
      storePath: `/store/${storeSlug}`,
      pwaUrl: `/app/${storeSlug}`,
      gadget: updated,
    };
  }
}

export async function rotateUnlistedShare(
  gadgetOrId: DesktopGadgetRecord | string
): Promise<{
  shareSlug: string;
  unlistedToken: string;
  visibility: GadgetVisibility;
  sharePath: string;
  gadget: DesktopGadgetRecord;
}> {
  const targetId = typeof gadgetOrId === 'string' ? gadgetOrId : gadgetOrId.id;
  try {
    try {
      return await apiRequest(`/gadgets/${encodeURIComponent(targetId)}/share/rotate`, {
        method: 'POST',
      });
    } catch (innerErr) {
      if (
        (innerErr as Error & { status?: number }).status === 404 &&
        typeof gadgetOrId !== 'string'
      ) {
        const seededId = await ensureServerGadgetExists(gadgetOrId);
        return await apiRequest(`/gadgets/${encodeURIComponent(seededId)}/share/rotate`, {
          method: 'POST',
        });
      }
      throw innerErr;
    }
  } catch {
    const cached = readOfflineGadgets() ?? [];
    const base =
      typeof gadgetOrId !== 'string' ? gadgetOrId : cached.find((g) => g.id === targetId)!;
    const token = generateClientUnlistedToken();
    const visibility: GadgetVisibility =
      base.visibility === 'public_store' ? 'public_store' : 'unlisted';
    const updated: DesktopGadgetRecord = {
      ...base,
      shareSlug: token,
      unlistedToken: token,
      isShared: true,
      visibility,
      updatedAt: new Date().toISOString(),
    };
    const sharedMap = readOfflineSharedMap();
    if (base.unlistedToken) delete sharedMap[base.unlistedToken];
    sharedMap[token] = {
      shareSlug: token,
      author: { displayName: ensureOfflineSession().user.displayName },
      gadget: updated,
    };
    saveOfflineSharedMap(sharedMap);
    saveOfflineGadgets(cached.map((g) => (g.id === updated.id ? updated : g)));
    return {
      shareSlug: token,
      unlistedToken: token,
      visibility,
      sharePath: `/g/${token}`,
      gadget: updated,
    };
  }
}

export async function revokeUnlistedShare(
  gadgetOrId: DesktopGadgetRecord | string
): Promise<{ revoked: boolean; gadget: DesktopGadgetRecord }> {
  const targetId = typeof gadgetOrId === 'string' ? gadgetOrId : gadgetOrId.id;
  try {
    return await apiRequest(`/gadgets/${encodeURIComponent(targetId)}/share/revoke`, {
      method: 'POST',
    });
  } catch {
    const cached = readOfflineGadgets() ?? [];
    const base =
      typeof gadgetOrId !== 'string' ? gadgetOrId : cached.find((g) => g.id === targetId)!;
    const sharedMap = readOfflineSharedMap();
    if (base.shareSlug) delete sharedMap[base.shareSlug];
    if (base.unlistedToken) delete sharedMap[base.unlistedToken];
    saveOfflineSharedMap(sharedMap);
    const updated: DesktopGadgetRecord = {
      ...base,
      visibility: 'private',
      isShared: false,
      shareSlug: null,
      unlistedToken: null,
      storeSlug: null,
      updatedAt: new Date().toISOString(),
    };
    saveOfflineGadgets(cached.map((g) => (g.id === updated.id ? updated : g)));
    return { revoked: true, gadget: updated };
  }
}
