import type { GadgetSpec } from '../ai/gadgetSpec';

export type BuiltInUserRole = 'guest' | 'free_user' | 'member' | 'pro_user' | 'judge' | 'admin';

export type UserRole = BuiltInUserRole | (string & {});

export type GadgetVisibility = 'private' | 'unlisted' | 'public_store';

export type StoreCategory =
  | 'vision_ocr'
  | 'finance_freelance'
  | 'productivity'
  | 'legal_docs'
  | 'devtools'
  | 'games';

export interface UserSettings {
  theme?: 'dark' | 'light';
  locale?: string;
  [key: string]: unknown;
}

export interface UserProfile {
  id: string;
  username?: string | null;
  role: UserRole;
  email: string | null;
  displayName: string;
  avatarColor?: string;
  createdAt: string;
}

export interface RolePermissions {
  role: UserRole;
  can_run_local_nano: boolean;
  can_install_store_apps: boolean;
  can_compile: boolean;
  can_publish_store: boolean;
  can_use_carbon_models: boolean;
  can_access_admin?: boolean;
  max_gadgets: number;
  initial_bonus_credits: number;
  architect_model_id?: string;
  fallback_model_id?: string;
}

export interface CreditWallet {
  userId: string;
  bonusCredits: number;
  purchasedCredits: number;
  totalBalance: number;
  totalEarnedBonus: number;
  totalPurchased: number;
  totalSpent: number;
  updatedAt: string;
}

export interface CreditTransaction {
  id: string;
  userId: string;
  kind: 'bonus_grant' | 'purchase' | 'ai_spend' | 'on_device_free';
  amount: number;
  bonusDelta: number;
  purchasedDelta: number;
  balanceAfter: number;
  description: string;
  modelId: string | null;
  createdAt: string;
}

export interface AiModelCatalogItem {
  id: string;
  displayName: string;
  tier: 'local_free' | 'standard_cloud' | 'carbon_vip';
  creditsPer1kInput: number;
  creditsPer1kOutput: number;
  minCharge: number;
  requiresCarbonPermission: boolean;
  unlockedForUser: boolean;
  serverSponsoredAvailable: boolean;
}

export interface WindowLayoutState {
  x: number;
  y: number;
  width: number;
  height: number;
  isOpen: boolean;
  isMinimized: boolean;
  isMaximized: boolean;
  zIndex: number;
}

export interface DesktopGadgetRecord {
  id: string;
  ownerId: string;
  slug: string;
  shareSlug: string | null;
  isShared: boolean;
  visibility?: GadgetVisibility;
  unlistedToken?: string | null;
  storeSlug?: string | null;
  category?: StoreCategory;
  storeDescription?: string;
  iconMediaId?: string | null;
  iconUrl?: string | null;
  screenshotUrls?: string[];
  installsCount?: number;
  authorDisplayName?: string;
  forkedFromSlug: string | null;
  title: string;
  subtitle: string;
  iconName: string;
  version: number;
  spec: GadgetSpec;
  windowState: WindowLayoutState;
  createdAt: string;
  updatedAt: string;
}

export interface StoreListingSummary {
  id: string;
  storeSlug: string;
  title: string;
  subtitle: string;
  storeDescription: string;
  category: StoreCategory;
  iconName: string;
  iconUrl: string;
  screenshotUrls: string[];
  authorName: string;
  authorUsername: string | null;
  installsCount: number;
  version: number;
  nanoTaskCount: number;
  masterTaskCount: number;
  architectSummary: GadgetSpec['architectSummary'];
  pwaUrl: string;
}

export interface StoreListingDetail extends StoreListingSummary {
  spec: GadgetSpec;
  createdAt: string;
  updatedAt: string;
}

export interface MediaUploadResult {
  mediaId: string;
  url: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  byteSize: number;
  width: number;
  height: number;
}

export interface GadgetVersionSnapshot {
  version: number;
  spec: GadgetSpec;
  createdAt: string;
  userPrompt?: string;
  assistantNote?: string;
}

export interface QuotaStatus {
  role: UserRole;
  dailyCompileLimit: number;
  compilesUsedToday: number;
  compilesRemaining: number;
  canCompile: boolean;
  dayUtc: string;
}

export interface CommunityMetrics {
  cloudCompiles: number;
  onDeviceRuns: number;
  cloudFallbacks: number;
  masterEscalations: number;
  estimatedUsdSaved: number;
  sharedGadgets: number;
}

export interface SessionState {
  token: string;
  user: UserProfile;
  quota: QuotaStatus;
  backendOnline: boolean;
  permissions?: RolePermissions;
  wallet?: CreditWallet;
  settings?: UserSettings;
}

export interface SharedGadgetPayload {
  shareSlug: string;
  author: { displayName: string };
  gadget: DesktopGadgetRecord;
}

export function isAuthenticatedSession(session: SessionState | null | undefined): boolean {
  if (!session) return false;
  if (session.user.email || session.user.username) return true;
  return Boolean(
    session.permissions?.can_compile ||
      session.permissions?.can_publish_store ||
      session.permissions?.can_use_carbon_models ||
      session.permissions?.can_access_admin
  );
}

export function hasCarbonAccess(session: SessionState | null | undefined): boolean {
  return Boolean(session?.permissions?.can_use_carbon_models);
}
