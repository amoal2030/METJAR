import { MetjarDatabaseState } from '../types/metjar';
import { addonGroupBounds, optionGroupBounds } from './pricingEngine';

const DB_STORAGE_KEY = 'metjar_catalog_cache_v2';

// Clean up legacy local auth/session keys so localStorage is never used as an auth/role source of truth.
try {
  localStorage.removeItem('metjar_session_v1');
  localStorage.removeItem('metjar_platform_db_v1');
} catch {
  // Ignore storage errors
}

export function createEmptyDatabaseState(): MetjarDatabaseState {
  return {
    platformSettings: {
      platformName: 'مِتجار | METJAR',
      supportEmail: 'support@metjar.local',
      allowPublicStoreDirectory: true,
      defaultCurrency: 'SAR',
      maintenanceMode: false,
    },
    organizations: [],
    stores: [],
    branches: [],
    categories: [],
    optionGroups: [],
    addonGroups: [],
    products: [],
    branchOverrides: [],
    offers: [],
    offerHistory: [],
    banners: [],
    accounts: [],
    invitations: [],
    orders: [],
    customers: [],
    domains: [],
    auditLogs: [],
  };
}

export function loadDatabaseState(): MetjarDatabaseState {
  try {
    const raw = localStorage.getItem(DB_STORAGE_KEY);
    if (!raw) return createEmptyDatabaseState();
    const parsed = JSON.parse(raw) as Partial<MetjarDatabaseState>;
    return {
      ...createEmptyDatabaseState(),
      ...parsed,
      // Normalize catalog slices cached before minSelect/maxSelect and
      // discountScope existed, with the same legacy defaults the
      // Firestore converters apply.
      optionGroups: (parsed.optionGroups ?? []).map((g) => {
        const bounds = optionGroupBounds(g);
        return { ...g, required: bounds.minSelect > 0, ...bounds };
      }),
      addonGroups: (parsed.addonGroups ?? []).map((g) => ({ ...g, ...addonGroupBounds(g) })),
      offers: (parsed.offers ?? []).map((o) => ({
        ...o,
        discountScope: o.discountScope === 'base_and_options' ? o.discountScope : 'base_only',
      })),
      // Never load accounts or privileged role assignments from localStorage!
      accounts: [],
      platformSettings: {
        ...createEmptyDatabaseState().platformSettings,
        ...(parsed.platformSettings ?? {}),
      },
    };
  } catch {
    return createEmptyDatabaseState();
  }
}

export function saveDatabaseState(state: MetjarDatabaseState): void {
  try {
    // Strip accounts & invitations from any browser cache so roles are never persisted in localStorage
    const sanitized: MetjarDatabaseState = {
      ...state,
      accounts: [],
      invitations: [],
    };
    localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota issues
  }
}

export function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}
