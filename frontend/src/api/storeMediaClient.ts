import type { GadgetSpec } from '../ai/gadgetSpec';
import { env } from '../config/env';
import { DEFAULT_GADGETS } from '../gadgets';
import {
  publishGadgetToStore,
  resolveMediaPreviewUrl,
  revokeUnlistedShare,
  rotateUnlistedShare,
  uploadMediaBase64,
} from './gadgetPublishShareClient';
import { apiRequest } from './httpClient';
import {
  createDefaultWindowLayout,
  ensureOfflineSession,
  OFFLINE_USER_KEY,
  readOfflineGadgets,
  saveOfflineGadgets,
  setStoredSessionToken,
  writeJson,
} from './offlineVault';
import type {
  DesktopGadgetRecord,
  StoreCategory,
  StoreListingDetail,
  StoreListingSummary,
  UserProfile,
} from './types';

export {
  publishGadgetToStore,
  resolveMediaPreviewUrl,
  revokeUnlistedShare,
  rotateUnlistedShare,
  uploadMediaBase64,
};

function inferDefaultCategory(slug: string): StoreCategory {
  if (/(?:game|arena|duel|tic-tac|chess|puzzle|quiz|rpg)/.test(slug)) return 'games';
  if (slug.includes('receipt')) return 'finance_freelance';
  if (slug.includes('nda') || slug.includes('contract')) return 'legal_docs';
  if (slug.includes('ocr') || slug.includes('vision')) return 'vision_ocr';
  if (slug.includes('dev') || slug.includes('json')) return 'devtools';
  return 'productivity';
}

function specToOfflineListing(
  spec: GadgetSpec,
  overrides: Partial<StoreListingSummary> = {}
): StoreListingSummary {
  const storeSlug = overrides.storeSlug ?? spec.slug;
  const encodedSlug = encodeURIComponent(storeSlug);
  const screenshotUrls =
    overrides.screenshotUrls && overrides.screenshotUrls.length > 0
      ? overrides.screenshotUrls
      : [`/api/v1/pwa/${encodedSlug}/preview-1.png`, `/api/v1/pwa/${encodedSlug}/preview-2.png`];
  return {
    id: overrides.id ?? `store_${spec.id}`,
    storeSlug,
    title: spec.title,
    subtitle: spec.subtitle,
    storeDescription: overrides.storeDescription ?? spec.subtitle,
    category: overrides.category ?? inferDefaultCategory(spec.slug),
    iconName: spec.iconName,
    iconUrl: overrides.iconUrl ?? `/api/v1/pwa/${encodedSlug}/icon-192.png`,
    screenshotUrls,
    authorName: overrides.authorName ?? `${env.appName} Core Team`,
    authorUsername: overrides.authorUsername ?? 'gadgetos',
    installsCount: overrides.installsCount ?? 0,
    version: spec.version,
    nanoTaskCount: spec.nanoTasks.length,
    masterTaskCount: spec.masterTasks?.length ?? 0,
    architectSummary: spec.architectSummary,
    pwaUrl: `/app/${storeSlug}`,
  };
}

function buildOfflineCatalog(): Array<{ summary: StoreListingSummary; spec: GadgetSpec }> {
  const base = DEFAULT_GADGETS.map((spec) => ({
    summary: specToOfflineListing(spec),
    spec,
  }));
  const localPublished = (readOfflineGadgets() ?? []).filter(
    (g) => g.visibility === 'public_store'
  );
  for (const pub of localPublished) {
    const storeSlug = pub.storeSlug ?? pub.slug;
    if (!base.some((b) => b.summary.storeSlug === storeSlug)) {
      base.unshift({
        summary: specToOfflineListing(pub.spec, {
          id: pub.id,
          storeSlug,
          storeDescription: pub.storeDescription || pub.subtitle,
          category: pub.category ?? 'productivity',
          iconUrl: pub.iconUrl ?? `/api/v1/pwa/${encodeURIComponent(storeSlug)}/icon-192.png`,
          screenshotUrls: pub.screenshotUrls ?? [],
          authorName: pub.authorDisplayName || ensureOfflineSession().user.displayName,
          authorUsername: ensureOfflineSession().user.username ?? 'creator',
          installsCount: pub.installsCount ?? 0,
        }),
        spec: pub.spec,
      });
    }
  }
  return base;
}

export async function fetchStoreListings(
  params: { category?: string; q?: string; featured?: boolean } = {}
): Promise<{ listings: StoreListingSummary[]; categories: StoreCategory[] }> {
  const search = new URLSearchParams();
  if (params.category && params.category !== 'all') search.set('category', params.category);
  if (params.q?.trim()) search.set('q', params.q.trim());
  if (params.featured) search.set('featured', 'true');
  const qs = search.toString();

  try {
    return await apiRequest<{ listings: StoreListingSummary[]; categories: StoreCategory[] }>(
      `/store${qs ? `?${qs}` : ''}`
    );
  } catch {
    let items = buildOfflineCatalog().map((x) => x.summary);
    if (params.category && params.category !== 'all') {
      items = items.filter((i) => i.category === params.category);
    }
    if (params.q?.trim()) {
      const qLower = params.q.trim().toLowerCase();
      items = items.filter((i) =>
        `${i.title} ${i.subtitle} ${i.storeDescription} ${i.category}`.toLowerCase().includes(qLower)
      );
    }
    if (params.featured) items = items.slice(0, 4);
    return {
      listings: items,
      categories: ['vision_ocr', 'finance_freelance', 'productivity', 'legal_docs', 'devtools', 'games'],
    };
  }
}

export async function fetchStoreDetail(storeSlug: string): Promise<StoreListingDetail | null> {
  try {
    const res = await apiRequest<{ listing: StoreListingDetail }>(
      `/store/${encodeURIComponent(storeSlug)}`
    );
    return res.listing;
  } catch {
    const match = buildOfflineCatalog().find((x) => x.summary.storeSlug === storeSlug);
    if (!match) return null;
    const now = new Date().toISOString();
    return { ...match.summary, spec: match.spec, createdAt: now, updatedAt: now };
  }
}

export async function installStoreGadget(
  storeSlug: string
): Promise<{ gadget: DesktopGadgetRecord; installsCount: number }> {
  try {
    const res = await apiRequest<{
      gadget: DesktopGadgetRecord;
      installsCount: number;
      token?: string;
      user?: UserProfile;
    }>(`/store/${encodeURIComponent(storeSlug)}/install`, { method: 'POST' });
    if (res.token) setStoredSessionToken(res.token);
    if (res.user) writeJson(OFFLINE_USER_KEY, res.user);
    const cached = readOfflineGadgets() ?? [];
    saveOfflineGadgets([
      ...cached,
      { ...res.gadget, windowState: { ...res.gadget.windowState, isOpen: true } },
    ]);
    return { gadget: res.gadget, installsCount: res.installsCount };
  } catch {
    const detail = await fetchStoreDetail(storeSlug);
    if (!detail) throw new Error(`Store application "${storeSlug}" not found.`);
    const clonedId = `gad_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
    const clonedSpec: GadgetSpec = { ...detail.spec, id: clonedId, version: 1 };
    const now = new Date().toISOString();
    const gadget: DesktopGadgetRecord = {
      id: clonedId,
      ownerId: ensureOfflineSession().user.id,
      slug: detail.spec.slug,
      shareSlug: null,
      isShared: false,
      visibility: 'private',
      unlistedToken: null,
      storeSlug: null,
      category: detail.category,
      storeDescription: detail.storeDescription,
      iconUrl: detail.iconUrl,
      forkedFromSlug: storeSlug,
      title: clonedSpec.title,
      subtitle: clonedSpec.subtitle,
      iconName: clonedSpec.iconName,
      version: 1,
      spec: clonedSpec,
      windowState: createDefaultWindowLayout(clonedSpec, 3, true),
      createdAt: now,
      updatedAt: now,
    };
    const cached = readOfflineGadgets() ?? [];
    saveOfflineGadgets([...cached, gadget]);
    return { gadget, installsCount: detail.installsCount + 1 };
  }
}

export const storeMediaClient = {
  fetchStoreListings,
  fetchStoreDetail,
  installStoreGadget,
  uploadMediaBase64,
  publishGadgetToStore,
  rotateUnlistedShare,
  revokeUnlistedShare,
};
