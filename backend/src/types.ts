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
  preferredArchitectModel?: string;
  locale?: string;
  [key: string]: unknown;
}

export interface UserRecord {
  id: string;
  username: string | null;
  role: UserRole;
  email: string | null;
  displayName: string;
  avatarColor: string;
  createdAt: string;
}

export interface RolePermissions {
  role: UserRole;
  can_run_local_nano: boolean;
  can_install_store_apps: boolean;
  can_compile: boolean;
  can_publish_store: boolean;
  can_use_carbon_models: boolean;
  can_access_admin: boolean;
  architect_model_id: string;
  fallback_model_id: string;
  max_gadgets: number;
  initial_bonus_credits: number;
  hourly_credit_limit: number;
  daily_credit_limit: number;
  max_daily_compiles: number;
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
  kind: 'bonus_grant' | 'purchase' | 'ai_spend' | 'on_device_free' | 'admin_adjustment';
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
  enabled: boolean;
  unlockedForUser: boolean;
  serverSponsoredAvailable: boolean;
}

export interface WindowState {
  x: number;
  y: number;
  width: number;
  height: number;
  isOpen: boolean;
  isMinimized: boolean;
  isMaximized: boolean;
  zIndex: number;
}

export interface StoredGadgetSpec {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  iconName: string;
  version: number;
  windowSize?: { width: number; height: number };
  nanoTasks: unknown[];
  masterTasks?: unknown[];
  declaredTools?: unknown[];
  inboxSchema?: unknown[];
  outboxSchema?: unknown[];
  architectSummary: {
    deterministicJs: string;
    taughtToNano: string;
    reservedForMaster: string;
  };
  htmlCode: string;
}

export interface GadgetRecord {
  id: string;
  ownerId: string;
  slug: string;
  shareSlug: string | null;
  isShared: boolean;
  visibility: GadgetVisibility;
  unlistedToken: string | null;
  storeSlug: string | null;
  category: StoreCategory;
  storeDescription: string;
  iconMediaId: string | null;
  iconUrl: string | null;
  screenshotUrls: string[];
  installsCount: number;
  authorDisplayName: string;
  forkedFromSlug: string | null;
  title: string;
  subtitle: string;
  iconName: string;
  version: number;
  spec: StoredGadgetSpec;
  windowState: WindowState;
  createdAt: string;
  updatedAt: string;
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
