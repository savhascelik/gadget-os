import type { DesktopGadgetRecord } from '../api/types';
import { DEFAULT_GADGETS } from '../gadgets';

export type GadgetOwnershipKind = 'mine' | 'forked' | 'starter';
export type GadgetVisibilityKind = 'public_store' | 'unlisted' | 'private';

export interface GadgetOwnershipBadgeMeta {
  kind: GadgetOwnershipKind;
  label: string;
  shortLabel: string;
}

export interface GadgetVisibilityBadgeMeta {
  kind: GadgetVisibilityKind;
  label: string;
  shortLabel: string;
}

const BUILTIN_STARTER_IDS = new Set<string>(DEFAULT_GADGETS.map((g) => g.id));

export function isStarterDefaultGadget(
  record: Pick<
    DesktopGadgetRecord,
    'id' | 'ownerId' | 'version' | 'visibility' | 'isShared' | 'storeSlug' | 'forkedFromSlug'
  >
): boolean {
  if (record.ownerId === 'system' || record.id.startsWith('default_')) return true;
  if (!BUILTIN_STARTER_IDS.has(record.id)) return false;
  if (record.forkedFromSlug) return false;
  const hasUserCustomizationOrShare =
    (record.version ?? 1) > 1 ||
    record.visibility === 'public_store' ||
    record.visibility === 'unlisted' ||
    Boolean(record.isShared) ||
    Boolean(record.storeSlug);
  return !hasUserCustomizationOrShare;
}

export function resolveGadgetOwnershipMeta(
  record: Pick<
    DesktopGadgetRecord,
    'id' | 'ownerId' | 'version' | 'visibility' | 'isShared' | 'storeSlug' | 'forkedFromSlug'
  >,
  currentUserId?: string | null
): GadgetOwnershipBadgeMeta {
  if (isStarterDefaultGadget(record)) {
    return { kind: 'starter', label: 'OS Starter', shortLabel: 'Starter' };
  }
  if (record.forkedFromSlug) {
    return { kind: 'forked', label: 'From Store', shortLabel: 'Store' };
  }
  if (
    !currentUserId ||
    !record.ownerId ||
    record.ownerId === currentUserId ||
    record.ownerId === 'local_owner'
  ) {
    return { kind: 'mine', label: 'My App', shortLabel: 'Mine' };
  }
  return { kind: 'forked', label: 'Shared Copy', shortLabel: 'Copy' };
}

export function resolveGadgetVisibilityMeta(
  record: Pick<DesktopGadgetRecord, 'visibility' | 'isShared'>
): GadgetVisibilityBadgeMeta {
  if (record.visibility === 'public_store') {
    return { kind: 'public_store', label: 'Public in Store', shortLabel: 'Public' };
  }
  if (record.visibility === 'unlisted' || record.isShared) {
    return { kind: 'unlisted', label: 'Shared Link', shortLabel: 'Link' };
  }
  return { kind: 'private', label: 'Private', shortLabel: 'Private' };
}
