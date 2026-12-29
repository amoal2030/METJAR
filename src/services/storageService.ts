import { MetjarDatabaseState } from '../types/metjar';
import { addonGroupBounds, optionGroupBounds } from './pricingEngine';
import { safeLocalStorage } from './safeStorage';

const DB_STORAGE_KEY = 'metjar_catalog_cache_v2';

// Clean up legacy local auth/session keys so localStorage is never used as an auth/role source of truth.
// Module init must never throw in storage-blocked/private browsers.
safeLocalStorage.remove('metjar_session_v1');
safeLocalStorage.remove('metjar_platform_db_v1');

export function createEmptyDatabaseState(): MetjarDatabaseState {
  return {
    platformSettings: {
      platformName: 'موقعي الإلكتروني',
      supportEmail: 'support@metjar.local',
      allowPublicStoreDirectory: true,
      defaultCurrency: 'SAR',
      maintenanceMode: false,
      announcementSlideSeconds: 5,
      posFeeSarMonthly: 40,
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
    const raw = safeLocalStorage.get(DB_STORAGE_KEY);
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
      // Never load orders/customers from localStorage either: they are
      // per-account Firestore data, and a stale cache resurrects phantom
      // orders (e.g. MJ-1001) for whoever signs in next on this browser.
      // Live subscriptions in PlatformContext are their only source.
      orders: [],
      customers: [],
      // Banners live in Firestore (organizations/{id}/banners) like the
      // rest of the catalog; a banner cached by the old local-only editor
      // must never be resurrected as if it were published.
      banners: [],
      // Offer history, audit logs and domain requests live in Firestore
      // (manager/admin-readable subcollections); a cached copy must
      // never resurface under another account on this browser.
      offerHistory: [],
      auditLogs: [],
      domains: [],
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
    // Strip accounts & invitations from any browser cache so roles are
    // never persisted in localStorage; strip orders & customers too so
    // one account's order/customer data can never reappear from cache
    // under another account (or signed out) on the same browser.
    // Banners are stripped as well: Firestore is their only source, so
    // a deleted banner cannot reappear from an old cache.
    // Embedded data-URL images are stripped from the cache: 188 of
    // them overflow localStorage and resurrect heavy stale catalogs.
    // Lightweight image URLs stay; live Firestore data replaces the
    // rest on load.
    const stripEmbedded = (url: string | null) =>
      url && url.startsWith('data:') ? null : url;
    const sanitized: MetjarDatabaseState = {
      ...state,
      stores: state.stores.map((st) => ({ ...st, logoDataUrl: stripEmbedded(st.logoDataUrl) })),
      products: state.products.map((pr) => ({ ...pr, imageDataUrl: stripEmbedded(pr.imageDataUrl) })),
      accounts: [],
      invitations: [],
      orders: [],
      customers: [],
      banners: [],
      offerHistory: [],
      auditLogs: [],
      domains: [],
    };
    safeLocalStorage.set(DB_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota issues
  }
}

export function generateId(prefix: string): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
    }
  } catch {
    // randomUUID can throw where crypto is restricted; fall through.
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}
