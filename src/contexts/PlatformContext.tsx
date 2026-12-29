import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AuthCredential } from 'firebase/auth';
import {
  AuditLogEntry,
  AuthPortalRole,
  Banner,
  Branch,
  BranchProductOverride,
  Category,
  CustomDomainRecord,
  MetjarDatabaseState,
  Offer,
  OfferHistoryEntry,
  Order,
  OrderStatus,
  Organization,
  OrgAccount,
  PaymentGatewayConfig,
  PlatformSettings,
  Product,
  ProductAddonGroup,
  ProductOptionGroup,
  RoleInvitation,
  StaffPermissionKey,
  StoreProfile,
  StoreThemePalette,
  UserSession,
} from '../types/metjar';
import {
  createEmptyDatabaseState,
  generateId,
  loadDatabaseState,
  saveDatabaseState,
} from '../services/storageService';
import {
  AuthAttemptResult,
  acceptRoleInvitation,
  completePendingCredentialLink,
  completePendingCredentialLinkUnified,
  createFirestoreInvitation,
  fetchPendingInvitationsForCurrentUser,
  linkEmailPasswordToSignedInAccount,
  linkGoogleToSignedInAccount,
  registerInvitedUserWithEmail,
  requestPasswordReset,
  resendVerificationEmail,
  signInCustomerWithGoogle,
  signInWithEmailForPortal,
  signInUnifiedWithEmail,
  signInUnifiedWithGoogle,
  signInWithGoogleForPortal,
  signOutFirebase,
  subscribeFirebaseAuthSession,
} from '../services/authService';
import { checkoutEligibility, posSaleEligibility, ORDER_PERMISSION_DENIED_AR, POS_PERMISSION_DENIED_AR } from '../services/checkoutGuard';
import { diagnosticSuffixAr, errorStageAr, firebaseErrorCode, mapFirebaseErrorToArabic, tagErrorStage } from '../services/firebaseErrors';
import { getFirebaseEnvStatus } from '../services/firebaseConfigStatus';
import { menuNameKey } from '../services/menuPdfImport';
import {
  Unsubscribe,
  createOrganizationWithStore,
  deleteAddonGroupDoc,
  deleteBannerDoc,
  deleteBranchDoc,
  deleteCategoryDoc,
  deleteOfferDoc,
  deleteOptionGroupDoc,
  deleteAllProductsDoc,
  deleteProductDoc,
  saveAddonGroupDoc,
  saveBannerDoc,
  saveBranchDoc,
  saveBranchOverrideDoc,
  saveBranchOverrideDocs,
  saveCategoryDoc,
  saveMenuImportDocs,
  saveOfferDoc,
  saveOptionGroupDoc,
  saveProductDoc,
  updateProductImageDoc,
  saveStoreDoc,
  renameAccountDoc,
  revokeInvitationDoc,
  saveStoreProfileDocs,
  setAccountActiveDoc,
  subscribeAddonGroups,
  subscribeBanners,
  subscribeBranchOverrides,
  subscribeBranches,
  subscribeCategories,
  subscribeCustomers,
  subscribeOrgAccounts,
  subscribeOrgInvitations,
  subscribePlatformInvitations,
  subscribeOffers,
  subscribeOptionGroups,
  subscribeOrders,
  subscribePlatformAccounts,
  subscribeOrganization,
  subscribeOrganizations,
  subscribeProducts,
  subscribeStores,
  updateOrganizationDoc,
  updateStaffAccountDoc,
  removeEmployeeDoc,
  deleteOrganizationCascade,
  type OrganizationDeleteResult,
  orderDocumentId,
  orderNumberForDocumentId,
  ensureSaleProductDocs,
  saveCustomerOrder,
  saveAuditLogDoc,
  saveDomainDoc,
  deleteDomainDoc,
  savePlatformSettingsDoc,
  subscribePlatformSettings,
  subscribeOfferHistory,
  subscribeAuditLogs,
  subscribeDomains,
  updateOrderStatusInFirestore,
  upsertCustomerRecordForOrder,
} from '../services/firestoreDataService';
import { primaryBranchId } from '../services/branchAvailability';
import { overridesForProductScope, type ProductBranchScope } from '../services/productBranchScope';
import { activeProductCount, exceedsProductLimit, orgLimits, orgPlanId } from '../services/planLimits';
import { subscriptionState, trialWindow } from '../services/subscription';
import { adjustStockDescription, parsePosMarker, posNotes } from '../services/groceryPos';
import type { ReturnOrderDraft } from '../services/posPhase2';
import {
  electronicCheckoutAvailable,
  validatePublishableKey,
  type TestPaymentOutcome,
} from '../services/paymentGateway';
import {
  CartSelectionInput,
  addonGroupBounds,
  optionGroupBounds,
  verifyAndBuildOrderPricing,
} from '../services/pricingEngine';
import { slugify } from '../utils/i18n';
import { LiveCatalogSlice, liveCatalogKey } from '../services/storefrontLogic';
import {
  detectChimeOrders,
  loadSoundAlertPreference,
  playNewOrderChime,
  saveSoundAlertPreference,
} from '../utils/soundAlert';

export interface CreateStoreInput {
  orgName: string;
  storeName: string;
  storeSlug?: string;
  businessType: string;
  currency: string;
  managerName: string;
  managerEmail: string;
  /** Plan chosen in the open-organization request, when approved. */
  planId?: Organization['planId'];
}

export interface PlaceOrderInput {
  orgId: string;
  storeSlug: string;
  branchId: string;
  fulfillmentType: 'pickup' | 'delivery';
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  notes: string;
  paymentMethod: 'cash_on_delivery' | 'moyasar_test';
  /** Test-mode simulation outcome; never a real charge. */
  testPaymentOutcome?: TestPaymentOutcome;
  idempotencyKey: string;
  cartItems: CartSelectionInput[];
  /** Delivery-area fee (customer's neighborhood) instead of branch fee. */
  deliveryFeeOverride?: number;
  /** Manual POS discount entered by the cashier. */
  extraDiscount?: number;
  /** True only for a sale rung up in the org's own POS cashier by its
   *  manager/authorized employee — bypasses the CUSTOMER email/Google
   *  checkout guard; firestore.rules re-checks the staff record. */
  posSale?: boolean;
}

interface PlatformContextValue {
  db: MetjarDatabaseState;
  session: UserSession | null;
  authReady: boolean;
  authError: string | null;
  firebaseReady: boolean;
  pendingInvitations: RoleInvitation[];
  /**
   * Keys (`${orgId}:${slice}`) of catalog slices whose live Firestore
   * subscription has delivered at least once. An empty live slice is
   * the truth (everything deleted) and must not fall back to a
   * slug-resolved snapshot — see pickCatalogSlice.
   */
  liveCatalogLoaded: ReadonlySet<string>;
  soundAlertEnabled: boolean;
  setSoundAlertEnabled: (enabled: boolean) => void;

  // Firebase Authentication & Role-Based Portals
  signInCustomerGoogle: () => Promise<AuthAttemptResult>;
  resendVerificationEmail: () => Promise<void>;
  signInPortalEmail: (email: string, password: string, portalRole: AuthPortalRole) => Promise<AuthAttemptResult>;
  /** Unified sign-in: one place for everyone; role resolved from Firestore. */
  signInUnifiedGoogle: () => Promise<AuthAttemptResult>;
  signInUnifiedEmail: (email: string, password: string) => Promise<AuthAttemptResult>;
  linkPendingGoogleUnified: (
    email: string,
    password: string,
    pendingCredential: AuthCredential
  ) => Promise<AuthAttemptResult>;
  signInPortalGoogle: (portalRole: AuthPortalRole) => Promise<AuthAttemptResult>;
  linkPendingGoogleWithPassword: (
    email: string,
    password: string,
    pendingCredential: AuthCredential,
    portalRole: AuthPortalRole
  ) => Promise<AuthAttemptResult>;
  registerInvitedAccount: (params: { email: string; password: string; name: string }) => Promise<{ needsVerification: boolean }>;
  registerCustomerAccount: (params: { email: string; password: string; name: string }) => Promise<{ needsVerification: boolean }>;
  requestPasswordReset: (email: string) => Promise<{ message: string }>;
  acceptInvitation: (invite: RoleInvitation) => Promise<UserSession>;
  refreshInvitations: () => Promise<void>;
  linkGoogleToCurrent: () => Promise<string[]>;
  linkPasswordToCurrent: (password: string) => Promise<string[]>;
  logout: () => Promise<void>;
  hasPermission: (perm: StaffPermissionKey) => boolean;

  // Platform Admin Actions
  createStoreWithOrganization: (input: CreateStoreInput) => Promise<{ org: Organization; store: StoreProfile; invitation: RoleInvitation }>;
  toggleOrganizationStatus: (orgId: string) => Promise<void>;
  deleteOrganization: (orgId: string, confirmationName: string) => Promise<OrganizationDeleteResult>;
  updatePlatformSettings: (settings: Partial<PlatformSettings>) => Promise<void>;
  toggleAccountActive: (accountId: string) => Promise<void>;
  renameAccount: (accountId: string, name: string) => Promise<void>;
  inviteOrganizationManager: (orgId: string, input: { name: string; email: string }) => Promise<RoleInvitation>;

  // Organization & Store Profile Actions
  updateStoreProfile: (orgId: string, updates: Partial<Pick<StoreProfile, 'name' | 'slug' | 'description' | 'logoDataUrl' | 'palette' | 'suggestedPalettes' | 'activeSuggestionIndex'>>) => Promise<void>;
  updateOrganizationSettings: (orgId: string, updates: Partial<Pick<Organization, 'name' | 'businessType' | 'status' | 'currency' | 'defaultDeliveryFee' | 'taxPercent' | 'planId' | 'productLimit' | 'branchLimit' | 'employeeLimit' | 'subscriptionKind' | 'subscriptionStartsAt' | 'subscriptionEndsAt'>>) => Promise<void>;
  setMoyasarDeferredStatus: (orgId: string, accountLabel: string) => Promise<void>;
  savePaymentGateway: (orgId: string, config: PaymentGatewayConfig) => Promise<void>;

  // Branches & Branch Sync
  saveBranch: (orgId: string, branch: Omit<Branch, 'id' | 'orgId' | 'createdAt'> & { id?: string }) => Promise<Branch>;
  deleteBranch: (orgId: string, branchId: string) => Promise<void>;
  syncAllProductsToBranch: (orgId: string, branchId: string) => Promise<number>;
  /**
   * Initialize a NEW branch's products (محمد 2026-12-26): empty by
   * default (every current product unavailable there), or copy
   * availability/prices from an existing branch when sourceBranchId
   * is given. Returns how many product overrides were written.
   */
  initializeNewBranchProducts: (orgId: string, branchId: string, sourceBranchId?: string) => Promise<number>;
  syncAllProductsToAllBranches: (orgId: string) => Promise<number>;
  upsertBranchOverride: (
    orgId: string,
    branchId: string,
    productId: string,
    updates: { isAvailable: boolean; customPrice: number | null }
  ) => Promise<BranchProductOverride>;

  // Categories, Options, Addons, Products
  saveCategory: (orgId: string, category: Omit<Category, 'id' | 'orgId' | 'createdAt'> & { id?: string }) => Promise<Category>;
  deleteCategory: (orgId: string, categoryId: string) => Promise<void>;
  saveOptionGroup: (orgId: string, group: Omit<ProductOptionGroup, 'id' | 'orgId'> & { id?: string }) => Promise<ProductOptionGroup>;
  deleteOptionGroup: (orgId: string, groupId: string) => Promise<void>;
  saveAddonGroup: (orgId: string, group: Omit<ProductAddonGroup, 'id' | 'orgId'> & { id?: string }) => Promise<ProductAddonGroup>;
  deleteAddonGroup: (orgId: string, groupId: string) => Promise<void>;
  saveProduct: (orgId: string, product: Omit<Product, 'id' | 'orgId' | 'createdAt'> & { id?: string; branchScope?: ProductBranchScope }) => Promise<Product>;
  /** Automatic-photo save: image URL field only, no audit entry per product. */
  saveProductImage: (orgId: string, product: Product, imageUrl: string) => Promise<void>;
  deleteProduct: (orgId: string, productId: string) => Promise<void>;
  deleteAllProducts: (orgId: string) => Promise<number>;
  importMenuCatalog: (
    orgId: string,
    input: {
      categoryNames: string[];
      items: Array<{ categoryName: string; name: string; description: string; price: number; sizePrices?: number[] }>;
    }
  ) => Promise<{ addedCategories: number; addedProducts: number; failedCategories: number; failedProducts: number }>;

  // Offers & Banners
  saveOffer: (orgId: string, offer: Omit<Offer, 'id' | 'orgId' | 'createdAt'> & { id?: string }) => Promise<Offer>;
  toggleOfferActive: (orgId: string, offerId: string) => Promise<void>;
  deleteOffer: (orgId: string, offerId: string) => Promise<void>;
  saveBanner: (orgId: string, banner: Omit<Banner, 'id' | 'orgId' | 'createdAt'> & { id?: string }) => Promise<Banner>;
  toggleBannerActive: (orgId: string, bannerId: string) => Promise<void>;
  deleteBanner: (orgId: string, bannerId: string) => Promise<void>;

  // Employees & Permissions (Invitation-based)
  inviteEmployee: (
    orgId: string,
    input: {
      name: string;
      email: string;
      branchIds: string[];
      permissions: StaffPermissionKey[];
    }
  ) => Promise<RoleInvitation>;
  revokeInvitation: (orgId: string, invitationId: string) => Promise<void>;
  updateStaffAccount: (
    orgId: string,
    accountId: string,
    updates: Partial<Pick<OrgAccount, 'name' | 'branchIds' | 'permissions' | 'isActive'>>
  ) => Promise<void>;
  deleteEmployee: (orgId: string, accountId: string) => Promise<void>;

  // Custom Domains
  addCustomDomain: (orgId: string, domain: string) => Promise<CustomDomainRecord>;
  deleteCustomDomain: (orgId: string, domainId: string) => Promise<void>;

  // Orders & Customer Storefront
  placeCustomerOrder: (input: PlaceOrderInput) => Promise<Order>;
  /** POS phase 2: create a return invoice (kind=return) priced from
   *  the original invoice; caller walks it to completed, and
   *  confirming restocks tracked stock. */
  createPosReturnOrder: (input: {
    orgId: string;
    storeSlug: string;
    branchId: string;
    branchName: string;
    original: Order;
    draft: ReturnOrderDraft;
    payment: 'cash' | 'card';
    shiftId: string;
    exchange?: boolean;
  }) => Promise<Order>;
  updateOrderStatus: (orgId: string, orderId: string, nextStatus: OrderStatus, note?: string, knownOrder?: Order) => Promise<Order>;

  // Maintenance
  resetCatalogCache: () => void;
}

const PlatformContext = createContext<PlatformContextValue | null>(null);

const DEFAULT_PALETTE: StoreThemePalette = {
  primary: '#171512',
  secondary: '#8A6508',
  accent: '#C9A227',
  surface: '#FAF7F0',
  acceptedFromLogo: false,
};

export const PlatformProvider: React.FC<{ children: React.ReactNode; storefrontSlug?: string | null }> = ({ children, storefrontSlug = null }) => {
  const [db, setDb] = useState<MetjarDatabaseState>(() => loadDatabaseState());
  const [session, setSession] = useState<UserSession | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [pendingInvitations, setPendingInvitations] = useState<RoleInvitation[]>([]);
  const [liveCatalogLoaded, setLiveCatalogLoaded] = useState<ReadonlySet<string>>(new Set());
  const [soundAlertEnabled, setSoundAlertEnabledState] = useState<boolean>(() =>
    loadSoundAlertPreference()
  );
  const soundAlertRef = useRef(soundAlertEnabled);
  const setSoundAlertEnabled = useCallback((enabled: boolean) => {
    soundAlertRef.current = enabled;
    saveSoundAlertPreference(enabled);
    setSoundAlertEnabledState(enabled);
  }, []);

  const firebaseReady = getFirebaseEnvStatus().isConfigured;

  useEffect(() => {
    saveDatabaseState(db);
  }, [db]);

  const refreshInvitations = useCallback(async () => {
    if (!firebaseReady) {
      setPendingInvitations([]);
      return;
    }
    try {
      const list = await fetchPendingInvitationsForCurrentUser();
      setPendingInvitations(list);
    } catch {
      setPendingInvitations([]);
    }
  }, [firebaseReady]);

  useEffect(() => {
    const unsubscribe = subscribeFirebaseAuthSession(({ ready, session: nextSession, error }) => {
      setAuthReady(ready);
      setSession(nextSession);
      setAuthError(error ?? null);
      if (nextSession && nextSession.emailVerified) {
        void refreshInvitations();
      } else {
        setPendingInvitations([]);
      }
    });
    return unsubscribe;
  }, [refreshInvitations]);

  // Orders/customers/accounts/invitations belong to the signed-in
  // account: drop them from memory whenever the session identity
  // changes (sign-in, sign-out, role/org switch) so one account's data
  // never lingers into the next account on the same page. Authorized
  // subscriptions below repopulate them from Firestore; nothing is
  // restored from localStorage.
  useEffect(() => {
    setDb((prev) =>
      prev.orders.length === 0 &&
      prev.customers.length === 0 &&
      prev.accounts.length === 0 &&
      prev.invitations.length === 0
        ? prev
        : { ...prev, orders: [], customers: [], accounts: [], invitations: [] }
    );
  }, [session?.userId, session?.role, session?.orgId]);

  // Platform settings are real Firestore data (platformSettings/global,
  // publicly readable per rules): the landing directory gate and the
  // default currency follow the admin's saved values on every device,
  // not just this browser. Until the document exists, defaults apply.
  useEffect(() => {
    // Landing/admin only: a storefront visitor never displays platform
    // settings, so do not spend a read on every store visit.
    if (!firebaseReady || storefrontSlug) return;
    let unsub: Unsubscribe | undefined;
    try {
      unsub = subscribePlatformSettings(
        (settings) => {
          if (settings) {
            setDb((prev) => ({ ...prev, platformSettings: settings }));
          }
        },
        (error) => console.error('[METJAR] Platform settings subscription error:', error.message)
      );
    } catch (error) {
      console.error('[METJAR] Platform settings subscription error:', error);
    }
    return () => unsub?.();
  }, [firebaseReady, storefrontSlug]);

  // Firestore is the source of truth for organizations/stores/branches/
  // categories/products/option groups/add-on groups/branch overrides/
  // offers/banners. localStorage only caches the last snapshot for a
  // fast first paint; every slice below is replaced by live snapshots and
  // pruned to organizations that actually exist in Firestore.
  useEffect(() => {
    if (!firebaseReady) return;
    const onError = (error: Error) =>
      console.error('[METJAR] Firestore subscription error:', error.message);
    const orgSubs = new Map<string, Unsubscribe[]>();
    // First orders snapshot per org seeds silently; only genuinely new
    // live orders after that chime (see detectChimeOrders).
    const seenOrderIds = new Map<string, Set<string>>();
    const handleOrders = (orgId: string, items: Order[]) => {
      const previous = seenOrderIds.get(orgId) ?? null;
      const isOwnOrgOperator =
        (session?.role === 'organization_manager' || session?.role === 'employee') &&
        session.orgId === orgId;
      if (
        isOwnOrgOperator &&
        soundAlertRef.current &&
        detectChimeOrders(previous, items).length > 0
      ) {
        playNewOrderChime();
      }
      seenOrderIds.set(orgId, new Set(items.map((o) => o.id)));
      setDb((prev) => ({ ...prev, orders: [...items, ...prev.orders.filter((x) => x.orgId !== orgId)] }));
    };

    const markLoaded = (orgId: string, slice: LiveCatalogSlice) => {
      const key = liveCatalogKey(orgId, slice);
      setLiveCatalogLoaded((prev) => (prev.has(key) ? prev : new Set(prev).add(key)));
    };

    const ensureOrgSubs = (orgId: string) => {
      if (orgSubs.has(orgId)) return;
      // Catalog slices are heavy (every product document). A landing-page
      // guest needs only stores/branches; subscribing every visitor to
      // every organization's full catalog burns the Firestore daily read
      // quota, after which even sign-in role checks fail. Load catalog
      // only on a storefront route or for admin/org sessions.
      // A public storefront loads ONLY its own organization's catalog
      // once via the slug resolver (CustomerStorefront); subscribing a
      // guest to every active organization's catalog burned the daily
      // read quota. Live catalog subscriptions are for the platform
      // admin and the organization's own session only.
      const needsCatalog =
        session?.role === 'platform_admin' || session?.orgId === orgId;
      orgSubs.set(orgId, [
        subscribeStores(orgId, (items) => {
          markLoaded(orgId, 'stores');
          setDb((prev) => ({ ...prev, stores: [...items, ...prev.stores.filter((x) => x.orgId !== orgId)] }));
        }, onError),
        subscribeBranches(orgId, (items) => {
          markLoaded(orgId, 'branches');
          setDb((prev) => ({ ...prev, branches: [...items, ...prev.branches.filter((x) => x.orgId !== orgId)] }));
        }, onError),
        ...(needsCatalog
          ? [
          subscribeCategories(orgId, (items) => {
            markLoaded(orgId, 'categories');
            setDb((prev) => ({ ...prev, categories: [...items, ...prev.categories.filter((x) => x.orgId !== orgId)] }));
          }, onError),
          subscribeProducts(orgId, (items) => {
            markLoaded(orgId, 'products');
            setDb((prev) => ({ ...prev, products: [...items, ...prev.products.filter((x) => x.orgId !== orgId)] }));
          }, onError),
          subscribeOptionGroups(orgId, (items) => {
            markLoaded(orgId, 'optionGroups');
            setDb((prev) => ({ ...prev, optionGroups: [...items, ...prev.optionGroups.filter((x) => x.orgId !== orgId)] }));
          }, onError),
          subscribeAddonGroups(orgId, (items) => {
            markLoaded(orgId, 'addonGroups');
            setDb((prev) => ({ ...prev, addonGroups: [...items, ...prev.addonGroups.filter((x) => x.orgId !== orgId)] }));
          }, onError),
          subscribeBranchOverrides(orgId, (items) => {
            markLoaded(orgId, 'branchOverrides');
            setDb((prev) => ({ ...prev, branchOverrides: [...items, ...prev.branchOverrides.filter((x) => x.orgId !== orgId)] }));
          }, onError),
          subscribeOffers(orgId, (items) => {
            markLoaded(orgId, 'offers');
            setDb((prev) => ({ ...prev, offers: [...items, ...prev.offers.filter((x) => x.orgId !== orgId)] }));
          }, onError),
          // Banners: rules allow listing for an active org (public
          // storefront) or its staff/admin, which is exactly the set of
          // orgs handleOrgs feeds here. Never from localStorage.
          subscribeBanners(orgId, (items) => {
            markLoaded(orgId, 'banners');
            setDb((prev) => ({ ...prev, banners: [...items, ...prev.banners.filter((x) => x.orgId !== orgId)] }));
          }, onError),
            ]
          : []),
        // Orders/customers are live Firestore data only (never cached;
        // see storageService). Rules allow listing them to the platform
        // admin (any org) and to the org's own manager (handleOrgs only
        // ever feeds a manager their own org, and the orgId check below
        // keeps that explicit). An employee may list orders only with
        // 'orders.view' and only for assigned branches (empty branchIds
        // = all branches), so their subscription is branch-constrained;
        // customers are never subscribed for employees (rules deny it),
        // so no unauthorized subscription fails silently for them. A
        // customer/guest subscribes to neither.
        ...(session?.role === 'platform_admin' ||
        (session?.role === 'organization_manager' && session.orgId === orgId)
          ? [
              subscribeOrders(orgId, (items) => handleOrders(orgId, items), onError),
              subscribeCustomers(orgId, (items) =>
                setDb((prev) => ({ ...prev, customers: [...items, ...prev.customers.filter((x) => x.orgId !== orgId)] })), onError),
            ]
          : session?.role === 'employee' &&
              session.orgId === orgId &&
              session.permissions.includes('orders.view')
            ? [
                subscribeOrders(
                  orgId,
                  (items) => handleOrders(orgId, items),
                  onError,
                  session.branchIds
                ),
              ]
            : []),
        // Offer history, audit log and domain requests: rules allow
        // listing only to the platform admin or the org's own manager,
        // so subscribe exactly for those roles (never for employees,
        // customers or guests, whose subscriptions would just fail).
        ...(session?.role === 'platform_admin' ||
        (session?.role === 'organization_manager' && session.orgId === orgId)
          ? [
              subscribeOfferHistory(orgId, (items) =>
                setDb((prev) => ({
                  ...prev,
                  offerHistory: [
                    ...items.sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
                    ...prev.offerHistory.filter((x) => x.orgId !== orgId),
                  ],
                })), onError),
              subscribeAuditLogs(orgId, (items) =>
                setDb((prev) => ({
                  ...prev,
                  auditLogs: [
                    ...items.sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
                    ...prev.auditLogs.filter((x) => x.orgId !== orgId),
                  ],
                })), onError),
              subscribeDomains(orgId, (items) =>
                setDb((prev) => ({
                  ...prev,
                  domains: [
                    ...items.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
                    ...prev.domains.filter((x) => x.orgId !== orgId),
                  ],
                })), onError),
            ]
          : []),
      ]);
    };

    const handleOrgs = (orgs: Organization[]) => {
      const ids = new Set(orgs.map((o) => o.id));
      setDb((prev) => ({
        ...prev,
        organizations: orgs,
        stores: prev.stores.filter((x) => ids.has(x.orgId)),
        branches: prev.branches.filter((x) => ids.has(x.orgId)),
        categories: prev.categories.filter((x) => ids.has(x.orgId)),
        products: prev.products.filter((x) => ids.has(x.orgId)),
        optionGroups: prev.optionGroups.filter((x) => ids.has(x.orgId)),
        addonGroups: prev.addonGroups.filter((x) => ids.has(x.orgId)),
        branchOverrides: prev.branchOverrides.filter((x) => ids.has(x.orgId)),
        offers: prev.offers.filter((x) => ids.has(x.orgId)),
        banners: prev.banners.filter((x) => ids.has(x.orgId)),
        // Prune orders/customers to organizations that still exist for
        // every role: keeping them for non-admins is what let a cached
        // phantom order survive into an org manager's dashboard.
        orders: prev.orders.filter((x) => ids.has(x.orgId)),
        customers: prev.customers.filter((x) => ids.has(x.orgId)),
        offerHistory: prev.offerHistory.filter((x) => ids.has(x.orgId)),
        domains: prev.domains.filter((x) => ids.has(x.orgId)),
        // Platform-level audit entries (orgId null) exist only on this
        // device; org entries are pruned with their organization.
        auditLogs: prev.auditLogs.filter((x) => x.orgId === null || ids.has(x.orgId)),
      }));
      // Slices of organizations that no longer exist are no longer
      // "live-loaded"; their cached items were pruned above.
      setLiveCatalogLoaded((prev) => {
        const kept = [...prev].filter((key) => ids.has(key.slice(0, key.lastIndexOf(':'))));
        return kept.length === prev.size ? prev : new Set(kept);
      });
      orgs.forEach((o) => ensureOrgSubs(o.id));
      for (const [id, fns] of orgSubs) {
        if (!ids.has(id)) {
          fns.forEach((f) => f());
          orgSubs.delete(id);
        }
      }
    };

    let orgUnsub: Unsubscribe | undefined;
    try {
      if (storefrontSlug && session?.role !== 'platform_admin' && !session?.orgId) {
        // Guest/customer storefront: the slug resolver fetches this one
        // store's catalog once. Listing every active organization plus
        // its stores/branches here multiplied reads per visitor.
      } else if (session?.role === 'platform_admin') {
        orgUnsub = subscribeOrganizations('all', handleOrgs, onError);
      } else if (session?.orgId) {
        orgUnsub = subscribeOrganization(session.orgId, (org) => handleOrgs(org ? [org] : []), onError);
      } else {
        // Public storefront/directory: rules only allow listing active orgs.
        orgUnsub = subscribeOrganizations('active', handleOrgs, onError);
      }
    } catch (error) {
      onError(error instanceof Error ? error : new Error(String(error)));
    }
    return () => {
      orgUnsub?.();
      orgSubs.forEach((fns) => fns.forEach((f) => f()));
      orgSubs.clear();
    };
  }, [
    firebaseReady,
    session?.role,
    session?.orgId,
    // Employee orders subscription also depends on their permission and
    // branch assignment; joined keys keep the deps primitive/stable.
    session?.permissions.join(','),
    session?.branchIds.join(','),
    storefrontSlug,
  ]);

  // Platform-admin oversight: real manager/employee accounts and manager
  // invitations from Firestore (rules: active platform admin only). Without
  // this the console showed '-' for every organization's manager.
  useEffect(() => {
    if (!firebaseReady || session?.role !== 'platform_admin') return;
    const onError = (error: Error) =>
      console.error('[METJAR] Firestore subscription error:', error.message);
    let unsubs: Unsubscribe[] = [];
    try {
      unsubs = [
      subscribePlatformAccounts(
        (items) => setDb((prev) => ({ ...prev, accounts: items })),
        onError
      ),
      subscribePlatformInvitations(
        (items) => setDb((prev) => ({ ...prev, invitations: items })),
        onError
      ),
      ];
    } catch (error) {
      onError(error instanceof Error ? error : new Error(String(error)));
    }
    return () => unsubs.forEach((f) => f());
  }, [firebaseReady, session?.role]);

  // Organization manager: their own org's staff accounts and invitations
  // from Firestore (rules: manager lists users/invitations constrained
  // to organizationId == own org). Without this the staff section was
  // empty after a refresh — accounts/invitations were only ever loaded
  // for the platform admin, and an invited employee vanished from view
  // until they happened to be re-invited in the same session.
  useEffect(() => {
    if (!firebaseReady || session?.role !== 'organization_manager' || !session.orgId) return;
    const orgId = session.orgId;
    const onError = (error: Error) =>
      console.error('[METJAR] Firestore subscription error:', error.message);
    let unsubs: Unsubscribe[] = [];
    try {
      unsubs = [
        subscribeOrgAccounts(
          orgId,
          (items) => setDb((prev) => ({ ...prev, accounts: items })),
          onError
        ),
        subscribeOrgInvitations(
          orgId,
          (items) => setDb((prev) => ({ ...prev, invitations: items })),
          onError
        ),
      ];
    } catch (error) {
      onError(error instanceof Error ? error : new Error(String(error)));
    }
    return () => unsubs.forEach((f) => f());
  }, [firebaseReady, session?.role, session?.orgId]);

  /**
   * Records an audit entry locally and, for org-scoped actions, in
   * Firestore (organizations/{id}/auditLogs, create-only per rules).
   * The Firestore write is best-effort: the audited action itself has
   * already succeeded, so a failed log write is reported to the
   * console instead of failing the action. Platform-level entries
   * (orgId null) have no collection in the rules and stay on this
   * device only — the admin UI labels them as such.
   */
  const recordAudit = (orgId: string | null, action: string, target: string) => {
    if (!session || session.role === 'customer') return;
    const entry: AuditLogEntry = {
      id: generateId('aud'),
      orgId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action,
      target,
      timestamp: new Date().toISOString(),
    };
    setDb((prev) => ({
      ...prev,
      auditLogs: [entry, ...prev.auditLogs.filter((l) => l.id !== entry.id)],
    }));
    if (orgId) {
      void saveAuditLogDoc(entry).catch((error) =>
        console.error('[METJAR] Audit log save failed:', error)
      );
    }
  };

  const requireRole = useCallback(
    (allowed: UserSession['role'][], targetOrgId?: string | null) => {
      if (!session) throw new Error('يرجى تسجيل الدخول عبر Firebase Authentication أولاً.');
      if (!allowed.includes(session.role)) {
        throw new Error('غير مصرح لك بتنفيذ هذا الإجراء.');
      }
      if (targetOrgId && session.role !== 'platform_admin' && session.orgId !== targetOrgId) {
        throw new Error('عزل المؤسسات: لا يمكن الوصول إلى بيانات مؤسسة أخرى.');
      }
    },
    [session]
  );

  const hasPermission = useCallback(
    (perm: StaffPermissionKey): boolean => {
      if (!session) return false;
      if (session.role === 'organization_manager') return true;
      if (session.role === 'employee') return session.permissions.includes(perm);
      return false;
    },
    [session]
  );

  const signInCustomerGoogle = async () => {
    const res = await signInCustomerWithGoogle();
    if (res.session) setSession(res.session);
    return res;
  };

  const signInPortalEmail = async (email: string, password: string, portalRole: AuthPortalRole) => {
    const res = await signInWithEmailForPortal(email, password, portalRole);
    if (res.session) setSession(res.session);
    return res;
  };

  const signInPortalGoogle = async (portalRole: AuthPortalRole) => {
    const res = await signInWithGoogleForPortal(portalRole);
    if (res.session) setSession(res.session);
    return res;
  };

  const signInUnifiedGoogle = async () => {
    const res = await signInUnifiedWithGoogle();
    if (res.session) setSession(res.session);
    return res;
  };

  const signInUnifiedEmail = async (email: string, password: string) => {
    const res = await signInUnifiedWithEmail(email, password);
    if (res.session) setSession(res.session);
    return res;
  };

  const linkPendingGoogleUnified = async (
    email: string,
    password: string,
    pendingCredential: AuthCredential
  ) => {
    const res = await completePendingCredentialLinkUnified(email, password, pendingCredential);
    if (res.session) setSession(res.session);
    return res;
  };

  const linkPendingGoogleWithPassword = async (
    email: string,
    password: string,
    pendingCredential: AuthCredential,
    portalRole: AuthPortalRole
  ) => {
    const res = await completePendingCredentialLink(email, password, pendingCredential, portalRole);
    if (res.session) setSession(res.session);
    return res;
  };

  const registerInvitedAccount = async (params: { email: string; password: string; name: string }) => {
    return registerInvitedUserWithEmail(params);
  };

  // New customer self sign-up from the unified sign-in card. Creates
  // only an email/password credential and sends verification; the
  // role is resolved as customer from Firestore after sign-in, so
  // this can never self-promote anyone to staff/manager/admin.
  const registerCustomerAccount = async (params: { email: string; password: string; name: string }) => {
    return registerInvitedUserWithEmail(params);
  };

  const requestPasswordResetForPortal = async (email: string) => {
    return requestPasswordReset(email);
  };

  const acceptInvitation = async (invite: RoleInvitation) => {
    const updatedSession = await acceptRoleInvitation(invite);
    setSession(updatedSession);
    await refreshInvitations();
    return updatedSession;
  };

  const linkGoogleToCurrent = async () => {
    const providerIds = await linkGoogleToSignedInAccount();
    setSession((prev) => (prev ? { ...prev, providerIds } : prev));
    return providerIds;
  };

  const linkPasswordToCurrent = async (password: string) => {
    const providerIds = await linkEmailPasswordToSignedInAccount(password);
    setSession((prev) => (prev ? { ...prev, providerIds } : prev));
    return providerIds;
  };

  const logout = async () => {
    await signOutFirebase();
    setSession(null);
    setPendingInvitations([]);
  };

  const createStoreWithOrganization = async (input: CreateStoreInput) => {
    requireRole(['platform_admin']);
    if (!firebaseReady) {
      // No local-only fallback: a store that only exists in this browser
      // must never be reported as created.
      throw new Error('إعدادات Firebase غير مكتملة؛ لا يمكن إنشاء مؤسسة دون حفظها فعلياً في Firestore.');
    }
    const cleanEmail = input.managerEmail.trim().toLowerCase();
    if (!input.orgName.trim() || !input.storeName.trim() || !input.managerName.trim() || !cleanEmail) {
      throw new Error('جميع الحقول الأساسية مطلوبة لإنشاء المتجر والمؤسسة.');
    }

    const baseSlug = slugify(input.storeSlug?.trim() || input.storeName);
    const uniqueSlug = db.stores.some((s) => s.slug === baseSlug)
      ? `${baseSlug}-${Date.now().toString(36).slice(-4)}`
      : baseSlug;

    const orgId = generateId('org');
    const storeId = generateId('str');
    // Predetermined so organization.managerId can reference the pending
    // manager invitation until it is accepted.
    const inviteId = generateId('inv');
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    // Approving/creating the account starts the approved 15-day free
    // trial automatically (محمد 2026-12-26), full platform use.
    const trial = trialWindow(new Date(now));
    const org: Organization = {
      id: orgId,
      name: input.orgName.trim(),
      slug: uniqueSlug,
      status: 'active',
      businessType: input.businessType.trim() || 'متجر تجاري',
      createdAt: now,
      managerId: inviteId,
      currency: input.currency || db.platformSettings.defaultCurrency || 'SAR',
      defaultDeliveryFee: 0,
      taxPercent: 0,
      ...(input.planId ? { planId: input.planId } : {}),
      subscriptionKind: trial.kind,
      subscriptionStartsAt: trial.startsAt,
      subscriptionEndsAt: trial.endsAt,
    };

    const store: StoreProfile = {
      id: storeId,
      orgId,
      name: input.storeName.trim(),
      slug: uniqueSlug,
      description: '',
      logoDataUrl: null,
      palette: { ...DEFAULT_PALETTE },
      suggestedPalettes: [],
      activeSuggestionIndex: 0,
      moyasarStatus: 'not_configured',
      updatedAt: now,
    };

    // 1) Organization + store + slug index first, atomically. The
    //    invitation rule requires exists(organizations/{id}), which cannot
    //    see writes from the same uncommitted batch, so the invitation
    //    cannot go first or in the same batch. If any write in the batch
    //    is rejected (e.g. the slug is already taken) nothing is created
    //    and no success is reported.
    try {
      await createOrganizationWithStore(org, store);
    } catch (firstError) {
      // Until the prepared subscription rules are published, the
      // published org shape rejects the subscription fields. The
      // batch is atomic, so retry once without them: the trial is
      // then derived from createdAt (+15 days) by subscriptionState.
      try {
        const { subscriptionKind: _k, subscriptionStartsAt: _s, subscriptionEndsAt: _e, ...orgWithoutSubscription } = org;
        await createOrganizationWithStore(orgWithoutSubscription, store);
      } catch {
        const reason = firstError instanceof Error ? firstError.message : String(firstError);
        throw new Error(
          `تعذر إنشاء المؤسسة والمتجر في Firestore (قد يكون معرّف الرابط "${uniqueSlug}" مستخدماً من متجر آخر): ${reason}`
        );
      }
    }

    // 2) Only now issue the manager invitation against the existing org.
    try {
      await createFirestoreInvitation({
        organizationId: orgId,
        organizationName: org.name,
        invitedEmail: cleanEmail,
        invitedName: input.managerName.trim(),
        targetRole: 'organization_manager',
        branchIds: [],
        permissions: [],
        actorName: session?.name ?? 'Platform Admin',
        inviteId,
      });
    } catch (error) {
      // The org/store DO exist now (and will arrive via subscription);
      // surface the partial failure honestly instead of claiming success.
      setDb((prev) => ({
        ...prev,
        organizations: [org, ...prev.organizations.filter((o) => o.id !== orgId)],
        stores: [store, ...prev.stores.filter((st) => st.id !== storeId)],
      }));
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(
        `تم إنشاء المؤسسة والمتجر فعلياً (${orgId}) لكن فشل إصدار دعوة المدير: ${reason}`
      );
    }

    const invitation: RoleInvitation = {
      id: inviteId,
      organizationId: orgId,
      organizationName: org.name,
      invitedEmail: cleanEmail,
      invitedName: input.managerName.trim(),
      targetRole: 'organization_manager',
      branchIds: [],
      permissions: [],
      status: 'pending',
      createdByUid: session?.userId ?? 'platform_admin',
      createdByName: session?.name ?? 'Platform Admin',
      createdAt: now,
      expiresAt,
    };

    recordAudit(orgId, 'platform.store_created_with_manager_invite', `${store.name} (${cleanEmail})`);
    setDb((prev) => ({
      ...prev,
      organizations: [org, ...prev.organizations.filter((o) => o.id !== orgId)],
      stores: [store, ...prev.stores.filter((st) => st.id !== storeId)],
      invitations: [invitation, ...prev.invitations],
    }));

    return { org, store, invitation };
  };

  const toggleOrganizationStatus = async (orgId: string) => {
    requireRole(['platform_admin']);
    const target = db.organizations.find((o) => o.id === orgId);
    if (!target) throw new Error('المؤسسة غير موجودة.');
    const updated: Organization = {
      ...target,
      status: target.status === 'active' ? 'suspended' : 'active',
    };
    await updateOrganizationDoc(updated);
    recordAudit(orgId, 'platform.org_status_changed', `${target.name} -> ${updated.status}`);
    setDb((prev) => ({
      ...prev,
      organizations: prev.organizations.map((o) => (o.id === orgId ? updated : o)),
    }));
  };

  const updatePlatformSettings = async (settings: Partial<PlatformSettings>) => {
    requireRole(['platform_admin']);
    if (!firebaseReady) {
      throw new Error('إعدادات Firebase غير مكتملة؛ لا يمكن حفظ إعدادات المنصة دون Firestore.');
    }
    const next: PlatformSettings = { ...db.platformSettings, ...settings };
    // Firestore first (platformSettings/global): the landing directory
    // gate reads this document on every device, so "saved" must mean
    // the write landed — a failure throws and nothing is claimed.
    try {
      await savePlatformSettingsDoc(next);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`تعذر حفظ إعدادات المنصة في Firestore: ${reason}`);
    }
    recordAudit(null, 'platform.settings_updated', 'PlatformSettings');
    setDb((prev) => ({ ...prev, platformSettings: next }));
  };

  const toggleAccountActive = async (accountId: string) => {
    requireRole(['platform_admin']);
    const target = db.accounts.find((a) => a.id === accountId);
    if (!target) throw new Error('الحساب غير موجود.');
    if (target.role === 'platform_admin') {
      throw new Error('لا يمكن إيقاف حساب مدير المنصة من هذه اللوحة.');
    }
    await setAccountActiveDoc(accountId, !target.isActive);
    recordAudit(target.orgId, 'platform.account_toggled', `${target.email} -> ${!target.isActive}`);
    setDb((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) => (a.id === accountId ? { ...a, isActive: !a.isActive } : a)),
    }));
  };

  const renameAccount = async (accountId: string, name: string) => {
    requireRole(['platform_admin']);
    const target = db.accounts.find((a) => a.id === accountId);
    if (!target) throw new Error('الحساب غير موجود.');
    if (target.role === 'platform_admin') {
      throw new Error('لا يمكن تعديل حساب مدير المنصة من هذه اللوحة.');
    }
    const cleanName = name.trim();
    if (!cleanName || cleanName.length > 120) {
      throw new Error('اسم الحساب يجب أن يكون بين حرف واحد و120 حرفاً.');
    }
    await renameAccountDoc(accountId, cleanName);
    recordAudit(target.orgId, 'platform.account_renamed', `${target.email} -> ${cleanName}`);
    setDb((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) => (a.id === accountId ? { ...a, name: cleanName } : a)),
    }));
  };

  const inviteOrganizationManager = async (
    orgId: string,
    input: { name: string; email: string }
  ): Promise<RoleInvitation> => {
    requireRole(['platform_admin']);
    if (!firebaseReady) {
      throw new Error('إعدادات Firebase غير مكتملة؛ لا يمكن إصدار دعوة دون حفظها فعلياً في Firestore.');
    }
    const org = db.organizations.find((o) => o.id === orgId);
    if (!org) throw new Error('المؤسسة غير موجودة.');
    const cleanEmail = input.email.trim().toLowerCase();
    if (!input.name.trim() || !cleanEmail) {
      throw new Error('يرجى إدخال اسم المدير وبريده الإلكتروني.');
    }
    if (session && cleanEmail === session.email.toLowerCase()) {
      throw new Error('حساب مدير المنصة لا يمكن أن يكون مدير مؤسسة؛ أدخل بريد مدير المؤسسة.');
    }
    const inviteId = await createFirestoreInvitation({
      organizationId: orgId,
      organizationName: org.name,
      invitedEmail: cleanEmail,
      invitedName: input.name.trim(),
      targetRole: 'organization_manager',
      branchIds: [],
      permissions: [],
      actorName: session?.name ?? 'Platform Admin',
    });
    // Point the organization at the pending invitation until it is claimed.
    await updateOrganizationDoc({ ...org, managerId: inviteId });
    const now = new Date().toISOString();
    const invitation: RoleInvitation = {
      id: inviteId,
      organizationId: orgId,
      organizationName: org.name,
      invitedEmail: cleanEmail,
      invitedName: input.name.trim(),
      targetRole: 'organization_manager',
      branchIds: [],
      permissions: [],
      status: 'pending',
      createdByUid: session?.userId ?? 'platform_admin',
      createdByName: session?.name ?? 'Platform Admin',
      createdAt: now,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    };
    recordAudit(orgId, 'platform.manager_invited', cleanEmail);
    setDb((prev) => ({
      ...prev,
      organizations: prev.organizations.map((o) => (o.id === orgId ? { ...o, managerId: inviteId } : o)),
      invitations: [invitation, ...prev.invitations.filter((inv) => inv.id !== inviteId)],
    }));
    return invitation;
  };

  const updateStoreProfile = async (
    orgId: string,
    updates: Partial<
      Pick<
        StoreProfile,
        'name' | 'slug' | 'description' | 'logoDataUrl' | 'palette' | 'suggestedPalettes' | 'activeSuggestionIndex'
      >
    >
  ) => {
    requireRole(['organization_manager', 'platform_admin'], orgId);
    if (updates.name !== undefined && !updates.name.trim()) {
      throw new Error('اسم المتجر لا يمكن أن يكون فارغاً.');
    }
    if (updates.name !== undefined && updates.name.trim().length > 140) {
      throw new Error('اسم المتجر لا يمكن أن يتجاوز 140 حرفاً.');
    }
    if (updates.description !== undefined && updates.description.length > 1000) {
      throw new Error('وصف المتجر لا يمكن أن يتجاوز 1000 حرف.');
    }
    const current = db.stores.find((st) => st.orgId === orgId);
    if (!current) throw new Error('المتجر غير موجود.');
    const nextSlug = updates.slug ? slugify(updates.slug) : undefined;
    if (nextSlug && db.stores.some((st) => st.slug === nextSlug && st.orgId !== orgId)) {
      throw new Error('معرّف الرابط (Slug) مستخدم من متجر آخر.');
    }
    const updated: StoreProfile = {
      ...current,
      ...updates,
      slug: nextSlug ?? current.slug,
      updatedAt: new Date().toISOString(),
    };
    // Store + organization slug + slug index move together in one batch,
    // so the public link never points at a stale or missing slug. Saving
    // also backfills the index for stores created before it existed.
    let updatedOrg: Organization | null = null;
    if (nextSlug && nextSlug !== current.slug) {
      const org = db.organizations.find((o) => o.id === orgId);
      if (org) {
        updatedOrg = { ...org, slug: nextSlug };
      }
    }
    const orgForIndex =
      updatedOrg ?? db.organizations.find((o) => o.id === orgId) ?? null;
    if (orgForIndex && orgForIndex.slug !== updated.slug) {
      // Organization slug drifted from the store slug (legacy data):
      // realign it so organizationSlugs resolves to this store.
      updatedOrg = { ...orgForIndex, slug: updated.slug };
    }
    try {
      await saveStoreProfileDocs(
        updated,
        updatedOrg ?? orgForIndex,
        current.slug,
        updatedOrg !== null
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      // Only hint at a slug collision when the slug actually changed;
      // blaming the link for e.g. an oversized logo misleads the manager.
      const slugChanged = nextSlug !== undefined && nextSlug !== current.slug;
      throw new Error(
        slugChanged
          ? `تعذر حفظ بيانات المتجر في Firestore (قد يكون معرّف الرابط "${updated.slug}" مستخدماً من متجر آخر): ${reason}`
          : `تعذر حفظ بيانات المتجر في Firestore: ${reason}`
      );
    }
    recordAudit(orgId, 'org.store_profile_updated', orgId);
    setDb((prev) => ({
      ...prev,
      stores: prev.stores.map((st) => (st.id === updated.id ? updated : st)),
      organizations: updatedOrg
        ? prev.organizations.map((o) => (o.id === orgId ? updatedOrg! : o))
        : prev.organizations,
    }));
  };

  const updateOrganizationSettings = async (
    orgId: string,
    updates: Partial<Pick<Organization, 'name' | 'businessType' | 'status' | 'currency' | 'defaultDeliveryFee' | 'taxPercent' | 'planId' | 'productLimit' | 'branchLimit' | 'employeeLimit' | 'subscriptionKind' | 'subscriptionStartsAt' | 'subscriptionEndsAt'>>
  ) => {
    requireRole(['organization_manager', 'platform_admin'], orgId);
    if (session?.role !== 'platform_admin' && updates.status !== undefined) {
      throw new Error('حالة المؤسسة يديرها مدير المنصة فقط.');
    }
    if (
      session?.role !== 'platform_admin' &&
      (updates.planId !== undefined || updates.productLimit !== undefined ||
        updates.branchLimit !== undefined || updates.employeeLimit !== undefined ||
        updates.subscriptionKind !== undefined ||
        updates.subscriptionStartsAt !== undefined ||
        updates.subscriptionEndsAt !== undefined)
    ) {
      throw new Error('الباقة وحدودها والاشتراك يديرها صاحب المنصة فقط.');
    }
    if (updates.name !== undefined && !updates.name.trim()) {
      throw new Error('اسم المؤسسة لا يمكن أن يكون فارغاً.');
    }
    if (updates.currency !== undefined && !updates.currency.trim()) {
      throw new Error('عملة المؤسسة لا يمكن أن تكون فارغة.');
    }
    if (
      updates.defaultDeliveryFee !== undefined &&
      (!Number.isFinite(updates.defaultDeliveryFee) || updates.defaultDeliveryFee < 0)
    ) {
      throw new Error('رسم التوصيل الافتراضي يجب أن يكون رقماً لا يقل عن صفر.');
    }
    if (
      updates.taxPercent !== undefined &&
      (!Number.isFinite(updates.taxPercent) || updates.taxPercent < 0 || updates.taxPercent > 100)
    ) {
      throw new Error('نسبة الضريبة يجب أن تكون بين صفر و100.');
    }
    const current = db.organizations.find((o) => o.id === orgId);
    if (!current) throw new Error('المؤسسة غير موجودة.');
    const updated: Organization = { ...current, ...updates };
    await updateOrganizationDoc(updated);
    recordAudit(orgId, 'org.settings_updated', orgId);
    setDb((prev) => ({
      ...prev,
      organizations: prev.organizations.map((o) => (o.id === orgId ? updated : o)),
    }));
  };

  const setMoyasarDeferredStatus = async (orgId: string, accountLabel: string) => {
    requireRole(['organization_manager'], orgId);
    const current = db.stores.find((st) => st.orgId === orgId);
    if (!current) throw new Error('المتجر غير موجود.');
    // Deferred only: no real payment integration in this stage.
    const updated: StoreProfile = {
      ...current,
      moyasarStatus: 'deferred',
      moyasarAccountLabel: accountLabel.trim() || undefined,
      updatedAt: new Date().toISOString(),
    };
    await saveStoreDoc(updated);
    recordAudit(orgId, 'org.moyasar_deferred_configured', accountLabel || orgId);
    setDb((prev) => ({
      ...prev,
      stores: prev.stores.map((st) => (st.id === updated.id ? updated : st)),
    }));
  };

  const savePaymentGateway = async (orgId: string, config: PaymentGatewayConfig) => {
    requireRole(['organization_manager'], orgId);
    const current = db.stores.find((st) => st.orgId === orgId);
    if (!current) throw new Error('المتجر غير موجود.');
    const clean: PaymentGatewayConfig = {
      provider: 'moyasar',
      enabled: config.enabled,
      mode: config.mode,
      publishableKey: config.publishableKey.trim(),
    };
    if (clean.publishableKey) {
      const keyError = validatePublishableKey(clean.publishableKey, clean.mode);
      if (keyError) throw new Error(keyError);
    }
    if (clean.enabled && !clean.publishableKey) {
      throw new Error('أدخل المفتاح القابل للنشر قبل تفعيل الدفع الإلكتروني.');
    }
    const updated: StoreProfile = {
      ...current,
      moyasarStatus: 'deferred',
      paymentGateway: clean,
      updatedAt: new Date().toISOString(),
    };
    await saveStoreDoc(updated);
    recordAudit(orgId, 'org.payment_gateway_saved', `${clean.mode}:${clean.enabled ? 'on' : 'off'}`);
    setDb((prev) => ({
      ...prev,
      stores: prev.stores.map((st) => (st.id === updated.id ? updated : st)),
    }));
  };

  const saveBranch = async (
    orgId: string,
    branch: Omit<Branch, 'id' | 'orgId' | 'createdAt'> & { id?: string }
  ): Promise<Branch> => {
    requireRole(['organization_manager', 'platform_admin'], orgId);
    const existing = branch.id
      ? db.branches.find((b) => b.id === branch.id && b.orgId === orgId)
      : undefined;
    // Extra branches are paid and created ONLY by the platform owner
    // after payment (محمد 2026-12-26): an organization manager may
    // create only their first (included) branch, never an extra one,
    // and there is no self-approval path.
    if (!existing && session?.role !== 'platform_admin' &&
        db.branches.some((b) => b.orgId === orgId)) {
      throw new Error('الفرع الإضافي بطلب مدفوع: أرسل طلب إضافة فرع، وبعد الدفع ينشئه صاحب المنصة من لوحته. لا يمكن إنشاؤه من حساب المؤسسة.');
    }
    if (!existing) {
      const org = db.organizations.find((o) => o.id === orgId);
      const limit = org ? orgLimits(org).branches : null;
      const count = db.branches.filter((b) => b.orgId === orgId).length;
      if (limit !== null && count + 1 > limit) {
        throw new Error(`بلغت المؤسسة حد فروع باقتها (${limit}). رقِّ الباقة أو زد حد الفروع قبل إنشاء فرع جديد.`);
      }
    }
    const saved: Branch = {
      id: branch.id || generateId('br'),
      orgId,
      name: branch.name.trim(),
      address: branch.address.trim(),
      phone: branch.phone.trim(),
      workingHours: branch.workingHours.trim(),
      status: branch.status,
      supportsPickup: branch.supportsPickup,
      supportsDelivery: branch.supportsDelivery,
      deliveryFee: Number(Math.max(0, branch.deliveryFee).toFixed(2)),
      // Rules require createdAt to stay unchanged on update.
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    await saveBranchDoc(saved);
    recordAudit(orgId, existing ? 'org.branch_updated' : 'org.branch_created', saved.name);
    setDb((prev) => ({
      ...prev,
      branches: existing
        ? prev.branches.map((b) => (b.id === saved.id ? saved : b))
        : [saved, ...prev.branches],
    }));
    return saved;
  };

  const deleteBranch = async (orgId: string, branchId: string) => {
    requireRole(['organization_manager'], orgId);
    // Clean the branch's overrides in the same batch(es): an orphan
    // override would keep pricing/availability for a deleted branch.
    const overrideIds = db.branchOverrides
      .filter((o) => o.orgId === orgId && o.branchId === branchId)
      .map((o) => o.id);
    await deleteBranchDoc(orgId, branchId, overrideIds);
    recordAudit(orgId, 'org.branch_deleted', branchId);
    setDb((prev) => ({
      ...prev,
      branches: prev.branches.filter((b) => !(b.id === branchId && b.orgId === orgId)),
      branchOverrides: prev.branchOverrides.filter((o) => !(o.branchId === branchId && o.orgId === orgId)),
    }));
  };

  // Deterministic override id so repeated upserts/syncs converge on one
  // document per branch+product instead of accumulating duplicates.
  // An existing override keeps its current id (legacy random ids included).
  const branchOverrideId = (branchId: string, productId: string) =>
    `${branchId}__${productId}`;

  // A new branch starts EMPTY (محمد 2026-12-26): without overrides the
  // storefront would fall back to each product's own availability, so
  // every current product gets an explicit isAvailable=false override.
  // With a source branch, its effective availability/custom price per
  // product is copied instead. One batched write, existing rules.
  const initializeNewBranchProducts = async (
    orgId: string,
    branchId: string,
    sourceBranchId?: string
  ): Promise<number> => {
    requireRole(['organization_manager', 'platform_admin'], orgId);
    const orgProducts = db.products.filter((p) => p.orgId === orgId);
    if (orgProducts.length === 0) return 0;
    const now = new Date().toISOString();
    const overrides: BranchProductOverride[] = orgProducts.map((product) => {
      const source = sourceBranchId
        ? db.branchOverrides.find(
            (o) => o.orgId === orgId && o.branchId === sourceBranchId && o.productId === product.id
          )
        : undefined;
      return {
        id: branchOverrideId(branchId, product.id),
        orgId,
        branchId,
        productId: product.id,
        isAvailable: sourceBranchId
          ? (source ? source.isAvailable
              : primaryBranchId(db.branches.filter((b) => b.orgId === orgId)) === sourceBranchId
                ? product.isAvailable : false)
          : false,
        customPrice: sourceBranchId ? (source?.customPrice ?? null) : null,
        updatedAt: now,
      };
    });
    await saveBranchOverrideDocs(overrides);
    recordAudit(
      orgId,
      sourceBranchId ? 'org.branch_products_copied' : 'org.branch_started_empty',
      branchId
    );
    setDb((prev) => ({
      ...prev,
      branchOverrides: [
        ...overrides,
        ...prev.branchOverrides.filter((o) => !(o.orgId === orgId && o.branchId === branchId)),
      ],
    }));
    return overrides.length;
  };

  const syncAllProductsToBranch = async (orgId: string, branchId: string): Promise<number> => {
    requireRole(['organization_manager', 'employee'], orgId);
    if (session?.role === 'employee' && !hasPermission('inventory.manage')) {
      throw new Error('لا تملك صلاحية إدارة المخزون ومزامنة الفروع.');
    }
    if (session?.role === 'employee' && session.branchIds.length > 0 && !session.branchIds.includes(branchId)) {
      throw new Error('لا يمكنك مزامنة فرع غير مرتبط بحسابك.');
    }
    const orgProducts = db.products.filter((p) => p.orgId === orgId);
    const now = new Date().toISOString();
    const nextOverrides: BranchProductOverride[] = orgProducts.map((product) => {
      const existing = db.branchOverrides.find(
        (o) => o.orgId === orgId && o.branchId === branchId && o.productId === product.id
      );
      return {
        id: existing?.id ?? branchOverrideId(branchId, product.id),
        orgId,
        branchId,
        productId: product.id,
        // Existing overrides are re-enabled at the base price; brand-new
        // ones mirror the product's own availability (previous behavior).
        isAvailable: existing ? true : product.isAvailable,
        customPrice: null,
        updatedAt: now,
      };
    });
    // Firestore first: no local success if the batch is rejected.
    await saveBranchOverrideDocs(nextOverrides);
    recordAudit(orgId, 'org.branch_synced_all', branchId);
    setDb((prev) => ({
      ...prev,
      branchOverrides: [
        ...nextOverrides,
        ...prev.branchOverrides.filter((o) => !(o.orgId === orgId && o.branchId === branchId)),
      ],
    }));
    return orgProducts.length;
  };

  const syncAllProductsToAllBranches = async (orgId: string): Promise<number> => {
    requireRole(['organization_manager'], orgId);
    const orgBranches = db.branches.filter((b) => b.orgId === orgId);
    const orgProducts = db.products.filter((p) => p.orgId === orgId);
    const now = new Date().toISOString();
    const rebuilt: BranchProductOverride[] = [];
    for (const br of orgBranches) {
      for (const pr of orgProducts) {
        const existing = db.branchOverrides.find(
          (o) => o.orgId === orgId && o.branchId === br.id && o.productId === pr.id
        );
        rebuilt.push({
          // Preserve an existing document id; never orphan the old doc
          // by minting a fresh random id on every sync.
          id: existing?.id ?? branchOverrideId(br.id, pr.id),
          orgId,
          branchId: br.id,
          productId: pr.id,
          isAvailable: pr.isAvailable,
          customPrice: null,
          updatedAt: now,
        });
      }
    }
    await saveBranchOverrideDocs(rebuilt);
    recordAudit(orgId, 'org.all_branches_synced', `${rebuilt.length} items`);
    setDb((prev) => ({
      ...prev,
      branchOverrides: [...rebuilt, ...prev.branchOverrides.filter((o) => o.orgId !== orgId)],
    }));
    return rebuilt.length;
  };

  const upsertBranchOverride = async (
    orgId: string,
    branchId: string,
    productId: string,
    updates: { isAvailable: boolean; customPrice: number | null }
  ): Promise<BranchProductOverride> => {
    requireRole(['organization_manager', 'employee'], orgId);
    if (session?.role === 'employee') {
      if (!hasPermission('inventory.manage')) {
        throw new Error('لا تملك صلاحية تعديل توفر أو أسعار الفرع.');
      }
      if (session.branchIds.length > 0 && !session.branchIds.includes(branchId)) {
        throw new Error('لا يمكنك تعديل فرع غير مرتبط بحسابك.');
      }
    }
    const existing = db.branchOverrides.find(
      (o) => o.orgId === orgId && o.branchId === branchId && o.productId === productId
    );
    const saved: BranchProductOverride = {
      id: existing?.id ?? branchOverrideId(branchId, productId),
      orgId,
      branchId,
      productId,
      isAvailable: updates.isAvailable,
      customPrice:
        updates.customPrice === null
          ? null
          : Number(Math.max(0, updates.customPrice).toFixed(2)),
      updatedAt: new Date().toISOString(),
    };
    await saveBranchOverrideDoc(saved);
    setDb((prev) => ({
      ...prev,
      branchOverrides: prev.branchOverrides.some((o) => o.id === saved.id && o.orgId === orgId)
        ? prev.branchOverrides.map((o) => (o.id === saved.id && o.orgId === orgId ? saved : o))
        : [saved, ...prev.branchOverrides],
    }));
    return saved;
  };

  const saveCategory = async (
    orgId: string,
    category: Omit<Category, 'id' | 'orgId' | 'createdAt'> & { id?: string }
  ): Promise<Category> => {
    requireRole(['organization_manager', 'employee'], orgId);
    if (session?.role === 'employee' && !hasPermission('products.manage')) {
      throw new Error('لا تملك صلاحية إدارة التصنيفات والمنتجات.');
    }
    const existing = category.id
      ? db.categories.find((c) => c.id === category.id && c.orgId === orgId)
      : undefined;
    const saved: Category = {
      id: category.id || generateId('cat'),
      orgId,
      name: category.name.trim(),
      description: category.description.trim(),
      sortOrder: category.sortOrder,
      isVisible: category.isVisible,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    await saveCategoryDoc(saved);
    setDb((prev) => ({
      ...prev,
      categories: existing
        ? prev.categories.map((c) => (c.id === saved.id ? saved : c))
        : [saved, ...prev.categories],
    }));
    return saved;
  };

  const deleteCategory = async (orgId: string, categoryId: string) => {
    requireRole(['organization_manager', 'employee'], orgId);
    if (session?.role === 'employee' && !hasPermission('products.manage')) {
      throw new Error('لا تملك صلاحية حذف التصنيفات.');
    }
    await deleteCategoryDoc(orgId, categoryId);
    setDb((prev) => ({
      ...prev,
      categories: prev.categories.filter((c) => !(c.id === categoryId && c.orgId === orgId)),
    }));
  };

  const saveOptionGroup = async (
    orgId: string,
    group: Omit<ProductOptionGroup, 'id' | 'orgId'> & { id?: string }
  ): Promise<ProductOptionGroup> => {
    requireRole(['organization_manager', 'employee'], orgId);
    if (session?.role === 'employee' && !hasPermission('products.manage')) {
      throw new Error('لا تملك صلاحية إدارة خيارات المنتجات.');
    }
    const bounds = optionGroupBounds(group);
    const saved: ProductOptionGroup = {
      id: group.id || generateId('opt'),
      orgId,
      name: group.name.trim(),
      required: bounds.minSelect > 0,
      minSelect: bounds.minSelect,
      maxSelect: bounds.maxSelect,
      choices: group.choices.map((c) => ({
        ...c,
        label: c.label.trim(),
        priceDelta: Number(c.priceDelta.toFixed(2)),
      })),
    };
    // Firestore first (serializer validates bounds/prices); only then
    // reflect locally, so a rejected write never looks saved.
    await saveOptionGroupDoc(saved);
    setDb((prev) => {
      const exists = prev.optionGroups.some((g) => g.id === saved.id && g.orgId === orgId);
      return {
        ...prev,
        optionGroups: exists
          ? prev.optionGroups.map((g) => (g.id === saved.id && g.orgId === orgId ? saved : g))
          : [saved, ...prev.optionGroups],
      };
    });
    return saved;
  };

  const deleteOptionGroup = async (orgId: string, groupId: string) => {
    requireRole(['organization_manager', 'employee'], orgId);
    if (session?.role === 'employee' && !hasPermission('products.manage')) {
      throw new Error('لا تملك صلاحية حذف خيارات المنتجات.');
    }
    // Remove the reference from every linked product and write those
    // products in the same batch as the group deletion.
    const updatedProducts = db.products
      .filter((p) => p.orgId === orgId && p.optionGroupIds.includes(groupId))
      .map((p) => ({ ...p, optionGroupIds: p.optionGroupIds.filter((id) => id !== groupId) }));
    await deleteOptionGroupDoc(orgId, groupId, updatedProducts);
    setDb((prev) => ({
      ...prev,
      optionGroups: prev.optionGroups.filter((g) => !(g.id === groupId && g.orgId === orgId)),
      products: prev.products.map((p) =>
        p.orgId === orgId ? { ...p, optionGroupIds: p.optionGroupIds.filter((id) => id !== groupId) } : p
      ),
    }));
  };

  const saveAddonGroup = async (
    orgId: string,
    group: Omit<ProductAddonGroup, 'id' | 'orgId'> & { id?: string }
  ): Promise<ProductAddonGroup> => {
    requireRole(['organization_manager', 'employee'], orgId);
    if (session?.role === 'employee' && !hasPermission('products.manage')) {
      throw new Error('لا تملك صلاحية إدارة الإضافات.');
    }
    const bounds = addonGroupBounds(group);
    const saved: ProductAddonGroup = {
      id: group.id || generateId('add'),
      orgId,
      name: group.name.trim(),
      minSelect: bounds.minSelect,
      maxSelect: bounds.maxSelect,
      items: group.items.map((i) => ({
        ...i,
        label: i.label.trim(),
        price: Number(Math.max(0, i.price).toFixed(2)),
      })),
    };
    await saveAddonGroupDoc(saved);
    setDb((prev) => {
      const exists = prev.addonGroups.some((g) => g.id === saved.id && g.orgId === orgId);
      return {
        ...prev,
        addonGroups: exists
          ? prev.addonGroups.map((g) => (g.id === saved.id && g.orgId === orgId ? saved : g))
          : [saved, ...prev.addonGroups],
      };
    });
    return saved;
  };

  const deleteAddonGroup = async (orgId: string, groupId: string) => {
    requireRole(['organization_manager', 'employee'], orgId);
    if (session?.role === 'employee' && !hasPermission('products.manage')) {
      throw new Error('لا تملك صلاحية حذف الإضافات.');
    }
    const updatedProducts = db.products
      .filter((p) => p.orgId === orgId && p.addonGroupIds.includes(groupId))
      .map((p) => ({ ...p, addonGroupIds: p.addonGroupIds.filter((id) => id !== groupId) }));
    await deleteAddonGroupDoc(orgId, groupId, updatedProducts);
    setDb((prev) => ({
      ...prev,
      addonGroups: prev.addonGroups.filter((g) => !(g.id === groupId && g.orgId === orgId)),
      products: prev.products.map((p) =>
        p.orgId === orgId ? { ...p, addonGroupIds: p.addonGroupIds.filter((id) => id !== groupId) } : p
      ),
    }));
  };

  const saveProduct = async (
    orgId: string,
    product: Omit<Product, 'id' | 'orgId' | 'createdAt'> & { id?: string; branchScope?: ProductBranchScope }
  ): Promise<Product> => {
    requireRole(['organization_manager', 'employee'], orgId);
    if (session?.role === 'employee' && !hasPermission('products.manage')) {
      throw new Error('لا تملك صلاحية إدارة المنتجات.');
    }
    if (!product.categoryId) {
      throw new Error('اختر تصنيفاً للمنتج أولاً.');
    }
    // Plan product limit (محمد 2026-12-26): active products only.
    const orgForLimit = db.organizations.find((o) => o.id === orgId);
    if (orgForLimit && exceedsProductLimit(orgForLimit, db.products, product)) {
      const limit = orgLimits(orgForLimit).products;
      throw new Error(
        `بلغت حد باقة ${orgPlanId(orgForLimit)} للمنتجات النشطة (${limit}). عطّل منتجاً أو اطلب ترقية الباقة/زيادة منتجات من صاحب المنصة.`
      );
    }
    if (product.branchScope && product.branchScope !== 'all' && product.branchScope !== '__none__') {
      const orgBranches = db.branches.filter((b) => b.orgId === orgId);
      const scopeIds = product.branchScope.split(',');
      if (scopeIds.some((id) => !orgBranches.some((b) => b.id === id))) {
        throw new Error('الفرع المحدد للمنتج غير موجود.');
      }
      if (session?.role === 'employee' && session.branchIds.length > 0 &&
          scopeIds.some((id) => !session.branchIds.includes(id))) {
        throw new Error('لا يمكنك تحديد نطاق منتج خارج فروعك المرتبطة بحسابك.');
      }
    }
    if (product.branchScope === 'all' && session?.role === 'employee' && session.branchIds.length > 0) {
      throw new Error('لا يمكنك تحديد نطاق منتج خارج فروعك المرتبطة بحسابك.');
    }
    const existing = product.id
      ? db.products.find((pr) => pr.id === product.id && pr.orgId === orgId)
      : undefined;
    const saved: Product = {
      id: product.id || generateId('prd'),
      orgId,
      name: product.name.trim(),
      description: product.description.trim(),
      imageDataUrl: product.imageDataUrl,
      basePrice: Number(Math.max(0, product.basePrice).toFixed(2)),
      categoryId: product.categoryId,
      isAvailable: product.isAvailable,
      isVisibleInStore: product.isVisibleInStore,
      optionGroupIds: product.optionGroupIds,
      addonGroupIds: product.addonGroupIds,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    await saveProductDoc(saved);
    // Branch scope (محمد 2026-12-26): one branch or all branches,
    // saved as explicit availability overrides per branch.
    let scopeOverrides: BranchProductOverride[] = [];
    if (product.branchScope) {
      const orgBranches = db.branches.filter((b) => b.orgId === orgId);
      scopeOverrides = overridesForProductScope({
        orgId, productId: saved.id, branches: orgBranches,
        scope: product.branchScope, existing: db.branchOverrides,
        now: new Date().toISOString(),
      });
      await saveBranchOverrideDocs(scopeOverrides);
    }
    recordAudit(orgId, existing ? 'org.product_updated' : 'org.product_created', saved.name);
    setDb((prev) => ({
      ...prev,
      products: existing
        ? prev.products.map((pr) => (pr.id === saved.id ? saved : pr))
        : [saved, ...prev.products],
      branchOverrides: scopeOverrides.length
        ? [...scopeOverrides, ...prev.branchOverrides.filter(
            (o) => !(o.orgId === orgId && o.productId === saved.id))]
        : prev.branchOverrides,
    }));
    return saved;
  };

  const saveProductImage = async (orgId: string, product: Product, imageUrl: string) => {
    requireRole(['organization_manager', 'employee'], orgId);
    if (session?.role === 'employee' && !hasPermission('products.manage')) {
      throw new Error('لا تملك صلاحية إدارة المنتجات.');
    }
    await updateProductImageDoc(orgId, product.id, imageUrl);
    setDb((prev) => ({
      ...prev,
      products: prev.products.map((pr) =>
        pr.id === product.id && pr.orgId === orgId ? { ...pr, imageDataUrl: imageUrl } : pr
      ),
    }));
  };

  const deleteProduct = async (orgId: string, productId: string) => {
    requireRole(['organization_manager', 'employee'], orgId);
    if (session?.role === 'employee' && !hasPermission('products.manage')) {
      throw new Error('لا تملك صلاحية حذف المنتجات.');
    }
    // Full cleanup (overrides + offer productIds) in the same batch.
    // Rules only let the org manager update offers and delete other
    // branches' overrides, so an employee delete removes the product
    // only and leaves that cleanup to the manager — local state then
    // mirrors Firestore honestly instead of hiding the leftovers.
    const isManager = session?.role === 'organization_manager';
    const overrideIds = isManager
      ? db.branchOverrides
          .filter((o) => o.orgId === orgId && o.productId === productId)
          .map((o) => o.id)
      : [];
    const updatedOffers = isManager
      ? db.offers
          .filter((o) => o.orgId === orgId && o.productIds.includes(productId))
          .map((o) => ({ ...o, productIds: o.productIds.filter((id) => id !== productId) }))
      : [];
    await deleteProductDoc(orgId, productId, overrideIds, updatedOffers);
    recordAudit(orgId, 'org.product_deleted', productId);
    setDb((prev) => ({
      ...prev,
      products: prev.products.filter((pr) => !(pr.id === productId && pr.orgId === orgId)),
      branchOverrides: isManager
        ? prev.branchOverrides.filter((o) => !(o.productId === productId && o.orgId === orgId))
        : prev.branchOverrides,
      offers: isManager
        ? prev.offers.map((o) =>
            o.orgId === orgId
              ? { ...o, productIds: o.productIds.filter((id) => id !== productId) }
              : o
          )
        : prev.offers,
    }));
  };


  /**
   * Deletes EVERY product of the org (e.g. cleaning a garbled import
   * before re-importing the menu). Same permission and cleanup rules
   * as deleteProduct: manager also removes branch overrides and takes
   * the products out of offers; an employee with products.manage
   * deletes the products only. Batched in chunks by the service.
   * Returns how many products were deleted.
   */
  const deleteAllProducts = async (orgId: string): Promise<number> => {
    requireRole(['organization_manager', 'employee'], orgId);
    if (session?.role === 'employee' && !hasPermission('products.manage')) {
      throw new Error('لا تملك صلاحية حذف المنتجات.');
    }
    const productIds = db.products.filter((pr) => pr.orgId === orgId).map((pr) => pr.id);
    if (productIds.length === 0) return 0;
    const isManager = session?.role === 'organization_manager';
    const idSet = new Set(productIds);
    const overrideIds = isManager
      ? db.branchOverrides
          .filter((o) => o.orgId === orgId && idSet.has(o.productId))
          .map((o) => o.id)
      : [];
    const updatedOffers = isManager
      ? db.offers
          .filter((o) => o.orgId === orgId && o.productIds.some((id) => idSet.has(id)))
          .map((o) => ({ ...o, productIds: o.productIds.filter((id) => !idSet.has(id)) }))
      : [];
    try {
      await deleteAllProductsDoc(orgId, productIds, overrideIds, updatedOffers);
    } catch {
      // Batches commit sequentially, so a late failure may leave some
      // products already deleted; the live subscription shows the
      // truth. Say so plainly instead of a raw Firebase error.
      throw new Error(
        'تعذّر حذف كل المنتجات. قد يكون بعضها حُذف فعلاً؛ حدّث الصفحة لترى المتبقي ثم حاول مرة أخرى.'
      );
    }
    recordAudit(orgId, 'org.products_deleted_all', String(productIds.length));
    setDb((prev) => ({
      ...prev,
      products: prev.products.filter((pr) => pr.orgId !== orgId),
      branchOverrides: isManager
        ? prev.branchOverrides.filter((o) => !(o.orgId === orgId && idSet.has(o.productId)))
        : prev.branchOverrides,
      offers: isManager
        ? prev.offers.map((o) =>
            o.orgId === orgId
              ? { ...o, productIds: o.productIds.filter((id) => !idSet.has(id)) }
              : o
          )
        : prev.offers,
    }));
    return productIds.length;
  };

  /**
   * Imports a reviewed menu (PDF import preview) into the catalog:
   * reuses existing categories by normalized name, creates missing ones
   * visible in menu order after current categories, and creates products
   * visible/available. Like a manually created product, an imported one
   * has no branch override, which the pricing engine treats as available
   * in every branch at the base price. Existing data is never replaced.
   */
  const importMenuCatalog = async (
    orgId: string,
    input: {
      categoryNames: string[];
      items: Array<{ categoryName: string; name: string; description: string; price: number; sizePrices?: number[] }>;
    }
  ): Promise<{ addedCategories: number; addedProducts: number; failedCategories: number; failedProducts: number }> => {
    requireRole(['organization_manager', 'employee'], orgId);
    if (session?.role === 'employee' && !hasPermission('products.manage')) {
      throw new Error('لا تملك صلاحية إدارة التصنيفات والمنتجات.');
    }
    const existingCategories = db.categories.filter((c) => c.orgId === orgId);
    const byKey = new Map(existingCategories.map((c) => [menuNameKey(c.name), c]));
    const now = new Date().toISOString();
    let nextSort = existingCategories.reduce((max, c) => Math.max(max, c.sortOrder), 0);
    const newCategories: Category[] = [];
    const categoryIdByName = new Map<string, string>();
    for (const rawName of input.categoryNames) {
      const name = rawName.trim();
      if (!name || categoryIdByName.has(name)) continue;
      const existing = byKey.get(menuNameKey(name));
      if (existing) {
        categoryIdByName.set(name, existing.id);
      } else {
        const created: Category = {
          id: generateId('cat'),
          orgId,
          name,
          description: '',
          sortOrder: ++nextSort,
          isVisible: true,
          createdAt: now,
        };
        newCategories.push(created);
        byKey.set(menuNameKey(name), created);
        categoryIdByName.set(name, created.id);
      }
    }
    // Size prices become a required "size" option group; the base price
    // is the smallest size. Import never creates an offer/discount: any
    // offer price shown later comes from an offer the manager created.
    const sizeLabels = ['صغير', 'وسط', 'كبير', 'عائلي'];
    const newOptionGroups: ProductOptionGroup[] = [];
    const newProducts: Product[] = input.items
      .filter((item) => item.name.trim() && categoryIdByName.has(item.categoryName.trim()))
      .map((item) => {
        const sizes = [...new Set((item.sizePrices ?? []).filter((x) => x > 0))].sort((a, b) => a - b);
        const basePrice = Number(Math.max(0, sizes[0] ?? item.price).toFixed(2));
        const optionGroupIds: string[] = [];
        if (sizes.length > 1) {
          const group: ProductOptionGroup = {
            id: generateId('opt'),
            orgId,
            name: 'الحجم',
            required: true,
            minSelect: 1,
            maxSelect: 1,
            choices: sizes.map((price, idx) => ({
              id: generateId('choice'),
              label: sizeLabels[idx] ?? `حجم ${idx + 1}`,
              priceDelta: Number((price - basePrice).toFixed(2)),
            })),
          };
          newOptionGroups.push(group);
          optionGroupIds.push(group.id);
        }
        return {
          id: generateId('prd'),
          orgId,
          name: item.name.trim(),
          description: item.description.trim(),
          imageDataUrl: null,
          basePrice,
          categoryId: categoryIdByName.get(item.categoryName.trim()) as string,
          isAvailable: true,
          isVisibleInStore: true,
          optionGroupIds,
          addonGroupIds: [],
          createdAt: now,
        };
      });
    const orgForImport = db.organizations.find((o) => o.id === orgId);
    const importLimit = orgForImport ? orgLimits(orgForImport).products : null;
    if (importLimit !== null && activeProductCount(db.products, orgId) + newProducts.length > importLimit) {
      throw new Error(`الاستيراد يتجاوز حد منتجات باقتك النشطة (${importLimit}). قلّل المنتجات المستوردة أو اطلب ترقية الباقة.`);
    }
    const result = await saveMenuImportDocs(newCategories, newProducts, newOptionGroups);
    const savedCategories = newCategories.filter((c) => result.savedCategoryIds.includes(c.id));
    const savedProducts = newProducts.filter((p) => result.savedProductIds.includes(p.id));
    if (savedCategories.length > 0 || savedProducts.length > 0) {
      recordAudit(orgId, 'org.menu_pdf_imported', `${savedProducts.length} products`);
      setDb((prev) => ({
        ...prev,
        categories: [...savedCategories, ...prev.categories],
        products: [...savedProducts, ...prev.products],
        optionGroups: [
          ...newOptionGroups.filter((g) => result.savedOptionGroupIds.includes(g.id)),
          ...prev.optionGroups,
        ],
      }));
    }
    return {
      addedCategories: savedCategories.length,
      addedProducts: savedProducts.length,
      failedCategories: result.failedCategoryIds.length,
      failedProducts: result.failedProductIds.length + (input.items.length - newProducts.length),
    };
  };

  // Offers and their history both live in Firestore; each offer write
  // carries its history entry in the same batch (see saveOfferDoc).
  const makeOfferHistoryEntry = (
    entry: Omit<OfferHistoryEntry, 'id' | 'timestamp' | 'actorName'>
  ): OfferHistoryEntry => ({
    ...entry,
    id: generateId('oh'),
    actorName: session?.name ?? 'Admin',
    timestamp: new Date().toISOString(),
  });

  const saveOffer = async (
    orgId: string,
    offer: Omit<Offer, 'id' | 'orgId' | 'createdAt'> & { id?: string }
  ): Promise<Offer> => {
    requireRole(['organization_manager'], orgId);
    const existing = offer.id
      ? db.offers.find((o) => o.id === offer.id && o.orgId === orgId)
      : undefined;
    const saved: Offer = {
      id: offer.id || generateId('ofr'),
      orgId,
      title: offer.title.trim(),
      description: offer.description.trim(),
      discountType: offer.discountType,
      discountValue: Number(Math.max(0, offer.discountValue).toFixed(2)),
      discountScope: offer.discountScope === 'base_and_options' ? 'base_and_options' : 'base_only',
      scopeType: offer.scopeType,
      productIds: offer.productIds,
      branchIds: offer.branchIds,
      startDate: offer.startDate,
      endDate: offer.endDate,
      isActive: offer.isActive,
      // Rules require createdAt to stay unchanged on update.
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    const historyEntry = makeOfferHistoryEntry({
      orgId,
      offerId: saved.id,
      offerTitle: saved.title,
      action: existing ? 'updated' : 'created',
      details: `${saved.discountType}: ${saved.discountValue} (${saved.discountScope}) (${saved.startDate || '-'} → ${saved.endDate || '-'})`,
    });
    await saveOfferDoc(saved, historyEntry);
    setDb((prev) => ({
      ...prev,
      offers: existing
        ? prev.offers.map((o) => (o.id === saved.id && o.orgId === orgId ? saved : o))
        : [saved, ...prev.offers],
      offerHistory: [historyEntry, ...prev.offerHistory.filter((h) => h.id !== historyEntry.id)],
    }));
    return saved;
  };

  const toggleOfferActive = async (orgId: string, offerId: string) => {
    requireRole(['organization_manager'], orgId);
    const target = db.offers.find((o) => o.id === offerId && o.orgId === orgId);
    if (!target) throw new Error('العرض غير موجود.');
    const updated: Offer = { ...target, isActive: !target.isActive };
    const historyEntry = makeOfferHistoryEntry({
      orgId,
      offerId: target.id,
      offerTitle: target.title,
      action: updated.isActive ? 'activated' : 'deactivated',
      details: updated.isActive ? 'تم تفعيل العرض' : 'تم تعطيل العرض',
    });
    await saveOfferDoc(updated, historyEntry);
    setDb((prev) => ({
      ...prev,
      offers: prev.offers.map((o) => (o.id === offerId && o.orgId === orgId ? updated : o)),
      offerHistory: [historyEntry, ...prev.offerHistory.filter((h) => h.id !== historyEntry.id)],
    }));
  };

  const deleteOffer = async (orgId: string, offerId: string) => {
    requireRole(['organization_manager'], orgId);
    const target = db.offers.find((o) => o.id === offerId && o.orgId === orgId);
    if (!target) throw new Error('العرض غير موجود.');
    const historyEntry = makeOfferHistoryEntry({
      orgId,
      offerId: target.id,
      offerTitle: target.title,
      action: 'deleted',
      details: 'تم حذف العرض',
    });
    await deleteOfferDoc(orgId, offerId, historyEntry);
    setDb((prev) => ({
      ...prev,
      offers: prev.offers.filter((o) => !(o.id === offerId && o.orgId === orgId)),
      offerHistory: [historyEntry, ...prev.offerHistory.filter((h) => h.id !== historyEntry.id)],
    }));
  };

  const saveBanner = async (
    orgId: string,
    banner: Omit<Banner, 'id' | 'orgId' | 'createdAt'> & { id?: string }
  ): Promise<Banner> => {
    requireRole(['organization_manager'], orgId);
    const existing = banner.id
      ? db.banners.find((b) => b.id === banner.id && b.orgId === orgId)
      : undefined;
    const saved: Banner = {
      id: banner.id || generateId('bnr'),
      orgId,
      title: banner.title.trim(),
      description: banner.description.trim(),
      imageDataUrl: banner.imageDataUrl,
      targetType: banner.targetType,
      targetId: banner.targetType === 'none' ? '' : banner.targetId,
      startDate: banner.startDate,
      endDate: banner.endDate,
      isActive: banner.isActive,
      // Rules require createdAt to stay unchanged on update.
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    // Firestore first: a banner that only exists in this browser must
    // never be reported as saved (customers would never see it).
    try {
      await saveBannerDoc(saved);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`تعذر حفظ البنر في Firestore: ${reason}`);
    }
    recordAudit(orgId, existing ? 'org.banner_updated' : 'org.banner_created', saved.title);
    setDb((prev) => ({
      ...prev,
      banners: prev.banners.some((b) => b.id === saved.id && b.orgId === orgId)
        ? prev.banners.map((b) => (b.id === saved.id && b.orgId === orgId ? saved : b))
        : [saved, ...prev.banners],
    }));
    return saved;
  };

  const toggleBannerActive = async (orgId: string, bannerId: string) => {
    requireRole(['organization_manager'], orgId);
    const target = db.banners.find((b) => b.id === bannerId && b.orgId === orgId);
    if (!target) throw new Error('البنر غير موجود.');
    const updated: Banner = { ...target, isActive: !target.isActive };
    try {
      await saveBannerDoc(updated);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(
        `تعذر ${updated.isActive ? 'تفعيل' : 'إيقاف'} البنر في Firestore: ${reason}`
      );
    }
    recordAudit(orgId, updated.isActive ? 'org.banner_activated' : 'org.banner_deactivated', target.title);
    setDb((prev) => ({
      ...prev,
      banners: prev.banners.map((b) =>
        b.id === bannerId && b.orgId === orgId ? updated : b
      ),
    }));
  };

  const deleteBanner = async (orgId: string, bannerId: string) => {
    requireRole(['organization_manager'], orgId);
    const target = db.banners.find((b) => b.id === bannerId && b.orgId === orgId);
    if (!target) throw new Error('البنر غير موجود.');
    try {
      await deleteBannerDoc(orgId, bannerId);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`تعذر حذف البنر من Firestore: ${reason}`);
    }
    recordAudit(orgId, 'org.banner_deleted', target.title);
    setDb((prev) => ({
      ...prev,
      banners: prev.banners.filter((b) => !(b.id === bannerId && b.orgId === orgId)),
    }));
  };

  const inviteEmployee = async (
    orgId: string,
    input: {
      name: string;
      email: string;
      branchIds: string[];
      permissions: StaffPermissionKey[];
    }
  ): Promise<RoleInvitation> => {
    requireRole(['organization_manager'], orgId);
    if (!firebaseReady) {
      // No local-only fallback: an invitation that only exists in this
      // browser can never be accepted by the employee. Note no email is
      // sent either way — the manager must tell the employee to sign in
      // from the employee portal with this exact email.
      throw new Error('إعدادات Firebase غير مكتملة؛ لا يمكن إنشاء دعوة دون حفظها فعلياً في Firestore.');
    }
    const cleanEmail = input.email.trim().toLowerCase();
    if (!input.name.trim() || !cleanEmail) {
      throw new Error('يرجى إدخال اسم الموظف وبريده الإلكتروني.');
    }
    const org = db.organizations.find((o) => o.id === orgId);
    const employeeLimit = org ? orgLimits(org).employees : null;
    const currentEmployees = db.accounts.filter((m) => m.orgId === orgId && m.role === 'employee').length +
      db.invitations.filter((i) => i.organizationId === orgId && i.targetRole === 'employee' && i.status === 'pending').length;
    if (employeeLimit !== null && currentEmployees + 1 > employeeLimit) {
      throw new Error(`بلغت حد موظفي باقتك (${employeeLimit}). رقِّ الباقة أو زد حد الموظفين من صاحب المنصة.`);
    }
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const inviteId = await createFirestoreInvitation({
      organizationId: orgId,
      organizationName: org?.name ?? 'Organization',
      invitedEmail: cleanEmail,
      invitedName: input.name.trim(),
      targetRole: 'employee',
      branchIds: input.branchIds,
      permissions: input.permissions,
      actorName: session?.name ?? 'Organization Manager',
    });

    const invitation: RoleInvitation = {
      id: inviteId,
      organizationId: orgId,
      organizationName: org?.name ?? 'Organization',
      invitedEmail: cleanEmail,
      invitedName: input.name.trim(),
      targetRole: 'employee', // Strictly employee, never manager or platform_admin
      branchIds: input.branchIds,
      permissions: input.permissions,
      status: 'pending',
      createdByUid: session?.userId ?? 'org_manager',
      createdByName: session?.name ?? 'Organization Manager',
      createdAt: now,
      expiresAt,
    };

    recordAudit(orgId, 'org.employee_invited', cleanEmail);
    setDb((prev) => ({
      ...prev,
      invitations: [invitation, ...prev.invitations.filter((inv) => inv.id !== inviteId)],
    }));

    return invitation;
  };

  const revokeInvitation = async (orgId: string, invitationId: string) => {
    requireRole(['organization_manager', 'platform_admin'], orgId);
    if (firebaseReady) {
      await revokeInvitationDoc(invitationId);
    }
    recordAudit(orgId, 'org.invitation_revoked', invitationId);
    setDb((prev) => ({
      ...prev,
      invitations: prev.invitations.map((inv) =>
        inv.id === invitationId && inv.organizationId === orgId
          ? { ...inv, status: 'revoked' }
          : inv
      ),
    }));
  };

  const updateStaffAccount = async (
    orgId: string,
    accountId: string,
    updates: Partial<Pick<OrgAccount, 'name' | 'branchIds' | 'permissions' | 'isActive'>>
  ): Promise<void> => {
    requireRole(['organization_manager'], orgId);
    const target = db.accounts.find(
      (a) => a.id === accountId && a.orgId === orgId && a.role === 'employee'
    );
    if (!target) throw new Error('الموظف غير موجود في مؤسستك.');
    const firestoreUpdates: {
      name?: string;
      branchIds?: string[];
      permissions?: StaffPermissionKey[];
      isActive?: boolean;
    } = {};
    if (updates.name !== undefined) firestoreUpdates.name = updates.name.trim();
    if (updates.branchIds !== undefined) firestoreUpdates.branchIds = updates.branchIds;
    if (updates.permissions !== undefined) firestoreUpdates.permissions = updates.permissions;
    if (updates.isActive !== undefined) firestoreUpdates.isActive = updates.isActive;
    // Firestore first: branch/permission/active changes that only exist
    // in this browser would leave the employee's real access unchanged
    // while the dashboard claimed otherwise.
    try {
      await updateStaffAccountDoc(accountId, firestoreUpdates);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`تعذر حفظ تغييرات الموظف: ${reason} إن غيّرت الاسم ولم تكن قواعد موقعي الإلكتروني المحدّثة منشورة بعد، فتعديل الاسم يعمل بعد نشرها على قاعدة موقعي الإلكتروني فقط.`);
    }
    recordAudit(orgId, 'org.employee_updated', target.email);
    setDb((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) =>
        a.id === accountId && a.orgId === orgId && a.role === 'employee'
          ? { ...a, ...firestoreUpdates }
          : a
      ),
    }));
  };

  const deleteEmployee = async (orgId: string, accountId: string): Promise<void> => {
    requireRole(['organization_manager'], orgId);
    const target = db.accounts.find(
      (a) => a.id === accountId && a.orgId === orgId && a.role === 'employee'
    );
    if (!target) {
      throw new Error('الموظف غير موجود في مؤسستك، أو أنه مدير المؤسسة نفسه فلا يُحذف من هنا.');
    }
    if (session?.userId === accountId) throw new Error('لا يمكنك حذف حسابك بنفسك.');
    await removeEmployeeDoc(accountId);
    recordAudit(orgId, 'org.employee_deleted', target.email);
    setDb((prev) => ({
      ...prev,
      accounts: prev.accounts.filter((a) => a.id !== accountId),
    }));
  };

  const deleteOrganization = async (
    orgId: string,
    confirmationName: string
  ): Promise<OrganizationDeleteResult> => {
    requireRole(['platform_admin']);
    const target = db.organizations.find((o) => o.id === orgId);
    if (!target) throw new Error('المؤسسة غير موجودة.');
    if (confirmationName.trim() !== target.name.trim()) {
      throw new Error('اكتب اسم المؤسسة حرفياً كما هو لتأكيد الحذف النهائي.');
    }
    const result = await deleteOrganizationCascade(orgId, target.name, {
      uid: session?.userId ?? 'platform_admin',
      name: session?.name ?? 'Platform Admin',
    });
    if (result.failures.length > 0) {
      throw new Error(
        `لم يكتمل حذف المؤسسة. حُذف ${result.deletedDocuments} مستنداً وفُصل ${result.detachedAccounts} حساباً، وبقي: ${result.failures.join('، ')}. غالباً تحتاج نشر قواعد موقعي الإلكتروني المجهزة على قاعدة موقعي الإلكتروني فقط ثم إعادة المحاولة؛ لم تُحذف المؤسسة نفسها بعد.`
      );
    }
    recordAudit(null, 'platform.organization_deleted', `${target.name} (${orgId})`);
    setDb((prev) => ({
      ...prev,
      organizations: prev.organizations.filter((o) => o.id !== orgId),
      stores: prev.stores.filter((x) => x.orgId !== orgId),
      branches: prev.branches.filter((x) => x.orgId !== orgId),
      categories: prev.categories.filter((x) => x.orgId !== orgId),
      optionGroups: prev.optionGroups.filter((x) => x.orgId !== orgId),
      addonGroups: prev.addonGroups.filter((x) => x.orgId !== orgId),
      products: prev.products.filter((x) => x.orgId !== orgId),
      branchOverrides: prev.branchOverrides.filter((x) => x.orgId !== orgId),
      offers: prev.offers.filter((x) => x.orgId !== orgId),
      offerHistory: prev.offerHistory.filter((x) => x.orgId !== orgId),
      banners: prev.banners.filter((x) => x.orgId !== orgId),
      accounts: prev.accounts.filter((x) => x.orgId !== orgId),
      invitations: prev.invitations.filter((x) => x.organizationId !== orgId),
      orders: prev.orders.filter((x) => x.orgId !== orgId),
      customers: prev.customers.filter((x) => x.orgId !== orgId),
      domains: prev.domains.filter((x) => x.orgId !== orgId),
      auditLogs: prev.auditLogs.filter((x) => x.orgId !== orgId),
    }));
    return result;
  };

  /**
   * Records a custom-domain REQUEST in Firestore. This does not
   * reserve the domain and does not serve the store: DNS/hosting
   * wiring is a later stage, the rules keep every record
   * pending_verification until the platform admin moves it, and the
   * default store link remains the working address meanwhile.
   */
  const addCustomDomain = async (
    orgId: string,
    domain: string
  ): Promise<CustomDomainRecord> => {
    requireRole(['organization_manager'], orgId);
    const cleanDomain = domain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (!cleanDomain || !cleanDomain.includes('.') || cleanDomain.length > 200) {
      throw new Error('يرجى إدخال اسم نطاق صالح مثل store.example.com');
    }
    if (db.domains.some((d) => d.orgId === orgId && d.domain.toLowerCase() === cleanDomain)) {
      throw new Error('سجّلت طلباً لهذا النطاق من قبل؛ لا حاجة لتكراره.');
    }
    const record: CustomDomainRecord = {
      id: generateId('dom'),
      orgId,
      domain: cleanDomain,
      verificationToken: `metjar-verify=${generateId('tok')}`,
      dnsStatus: 'pending_verification',
      sslStatus: 'pending',
      createdAt: new Date().toISOString(),
    };
    try {
      await saveDomainDoc(record);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`تعذر تسجيل طلب النطاق في Firestore: ${reason}`);
    }
    recordAudit(orgId, 'org.domain_requested', cleanDomain);
    setDb((prev) => ({
      ...prev,
      domains: [record, ...prev.domains.filter((d) => d.id !== record.id)],
    }));
    return record;
  };

  const deleteCustomDomain = async (orgId: string, domainId: string) => {
    requireRole(['organization_manager'], orgId);
    try {
      await deleteDomainDoc(orgId, domainId);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`تعذر حذف طلب النطاق من Firestore: ${reason}`);
    }
    recordAudit(orgId, 'org.domain_request_deleted', domainId);
    setDb((prev) => ({
      ...prev,
      domains: prev.domains.filter((d) => !(d.id === domainId && d.orgId === orgId)),
    }));
  };

  const placeCustomerOrder = async (input: PlaceOrderInput): Promise<Order> => {
    // Customer orders enforce the Google/verified-email guard; a POS
    // sale by the org's own manager/authorized employee does not
    // (محمد 2026-12-29) — rules re-check the staff record server-side.
    const eligibility = input.posSale
      ? posSaleEligibility(session, input.orgId, input.branchId)
      : checkoutEligibility(session, input.orgId);
    if (!session || !eligibility.allowed) {
      const denied = new Error(eligibility.messageAr ?? 'سجّل الدخول بحساب Google لإتمام الطلب.');
      // POS errors always carry their stage (محمد 2026-12-29 18:35).
      throw input.posSale ? tagErrorStage(denied, 'التحقق من أهلية البيع') : denied;
    }
    const electronic = input.paymentMethod === 'moyasar_test';
    if (electronic) {
      const store = db.stores.find((st) => st.orgId === input.orgId);
      if (!electronicCheckoutAvailable(store?.paymentGateway)) {
        throw new Error('الدفع الإلكتروني غير مفعّل لهذا المتجر؛ المتاح الدفع عند الاستلام.');
      }
      if (input.testPaymentOutcome !== 'paid_test' && input.testPaymentOutcome !== 'failed') {
        throw new Error('اختر نتيجة الدفع الاختباري: نجاح أو فشل. لا خصم حقيقي في وضع الاختبار.');
      }
    }

    const existing = db.orders.find(
      (o) => o.orgId === input.orgId && o.idempotencyKey === input.idempotencyKey
    );
    if (existing) {
      return existing;
    }

    const org = db.organizations.find((o) => o.id === input.orgId && o.status === 'active');
    if (!org) throw new Error('المتجر غير متاح حالياً.');
    // Expired trial/subscription: organization closed and suspended
    // for 30 days, no orders until renewal (محمد 2026-12-26).
    if (subscriptionState(org).locked) {
      throw new Error('هذا المتجر مغلق تحت التعليق لانتهاء اشتراكه؛ لا تُقبل طلبات جديدة حتى يجدد صاحبه الاشتراك ويعيد صاحب المنصة فتحه.');
    }

    const branch = db.branches.find(
      (b) => b.id === input.branchId && b.orgId === input.orgId && b.status === 'open'
    );
    if (!branch) throw new Error('الفرع المختار مغلق أو غير متاح لاستقبال الطلبات.');

    if (!input.customerName.trim() || !input.customerPhone.trim()) {
      throw new Error('يرجى إدخال اسم العميل ورقم الجوال.');
    }
    if (input.fulfillmentType === 'delivery' && !input.customerAddress.trim()) {
      throw new Error('يرجى إدخال عنوان التوصيل.');
    }

    let verified: ReturnType<typeof verifyAndBuildOrderPricing>;
    try {
      verified = verifyAndBuildOrderPricing({
        orgId: input.orgId,
        branch,
        fulfillmentType: input.fulfillmentType,
        cartItems: input.cartItems,
        products: db.products,
        optionGroups: db.optionGroups,
        addonGroups: db.addonGroups,
        overrides: db.branchOverrides,
        offers: db.offers,
        branches: db.branches,
        deliveryFeeOverride: input.deliveryFeeOverride,
        extraDiscount: input.extraDiscount,
        // POS phase 1: org taxPercent applies at the cashier only,
        // folded into the lines (no rules change). Website orders
        // keep their current totals until a later phase.
        taxPercent: input.posSale ? org.taxPercent : undefined,
      });
    } catch (error) {
      throw input.posSale ? tagErrorStage(error, 'تسعير سلة البيع') : error;
    }

    const now = new Date().toISOString();
    // Document id + order number derive from uid + idempotency key:
    // retries never duplicate, numbers never collide between customers.
    const orderId = orderDocumentId(session.userId, input.idempotencyKey);
    const order: Order = {
      id: orderId,
      orderNumber: orderNumberForDocumentId(orderId),
      idempotencyKey: input.idempotencyKey,
      orgId: input.orgId,
      storeSlug: input.storeSlug,
      branchId: branch.id,
      branchName: branch.name,
      // The customer record document id is the uid (rules require it).
      customerId: session.userId,
      customerUid: session.userId,
      customerName: input.customerName.trim(),
      customerPhone: input.customerPhone.trim(),
      customerAddress: input.customerAddress.trim(),
      fulfillmentType: input.fulfillmentType,
      items: verified.items,
      subtotal: verified.subtotal,
      discountTotal: verified.discountTotal,
      deliveryFee: verified.deliveryFee,
      grandTotal: verified.grandTotal,
      status: 'new',
      paymentStatus: electronic ? input.testPaymentOutcome! : 'unpaid_cod',
      paymentMethod: electronic ? 'moyasar_test' : 'cash_on_delivery',
      notes: input.notes.trim(),
      createdAt: now,
      updatedAt: now,
      timeline: [
        {
          status: 'new',
          timestamp: now,
          actorName: input.customerName.trim(),
          actorRole: 'customer',
          note: electronic
            ? input.testPaymentOutcome === 'paid_test'
              ? 'دفع إلكتروني اختباري ناجح عبر ميسر (لا خصم حقيقي)'
              : 'فشل الدفع الإلكتروني الاختباري عبر ميسر (لا خصم حقيقي)'
            : 'تم إنشاء الطلب من واجهة المتجر بعد التحقق من حساب العميل',
        },
      ],
    };

    // POS preflight: a cart product cached locally but missing its
    // Firestore doc shows sellable yet isValidOrderCreate denies
    // the sale on exists(products/{id}) alone (محمد 2026-12-29
    // 18:23, 11+28 cart). Re-save any missing product doc first.
    if (input.posSale) {
      await ensureSaleProductDocs(
        input.cartItems
          .map((item) => db.products.find((p) => p.id === item.productId && p.orgId === input.orgId))
          .filter((p): p is NonNullable<typeof p> => Boolean(p))
      );
    }

    // Real write first: no local success before Firestore accepts the
    // order, so the org dashboard subscription sees it live and it
    // survives refresh. A failure throws and the cart stays intact.
    let saved: Order;
    try {
      saved = await saveCustomerOrder(order);
    } catch (error) {
      // A POS denial must name the failing stage + Firebase code:
      // the bare generic message survived two rules publishes
      // because nothing said WHICH await was rejected (2026-12-29).
      const base =
        firebaseErrorCode(error) === 'permission-denied'
          ? (input.posSale ? POS_PERMISSION_DENIED_AR : ORDER_PERMISSION_DENIED_AR)
          : mapFirebaseErrorToArabic(error, 'تعذر إرسال الطلب؛ تحقق من اتصالك وحاول مجدداً. سلتك محفوظة كما هي.');
      // Name the first line's sent components too: isValidOrderCreate
      // checks items[0] only, so a denial screenshot then identifies
      // the exact rejected condition (محمد 2026-12-29, sized POS cart).
      const first = verified.items[0];
      // Every scalar isValidOrderCreate / canPosSell can reject on,
      // so one denial screenshot names the condition instead of
      // another round of guessing (محمد 2026-12-29 18:04: multi-line
      // 41 SAR cart denied at create while the same first line alone
      // and a two-line sized cart succeeded — the first-line shape
      // alone cannot explain it; branch, totals, notes/customer
      // lengths and the sign-in provider are the remaining inputs).
      const shape = input.posSale && first
        ? ` [البند الأول: منتج ${first.productId}، أساس ${first.unitBasePrice} + خيارات ${first.optionsTotal} + إضافات ${first.addonsTotal} − خصم ${first.discountPerUnit} = ${first.lineTotal}، المجموع ${verified.subtotal}]` +
          ` [بنود ${verified.items.length}: ${verified.items.map((i) => `${i.productId}=${i.lineTotal}`).join('، ')}، خصم كلي ${verified.discountTotal}، توصيل ${verified.deliveryFee}، إجمالي ${verified.grandTotal}، فرع ${branch.id}، ملاحظات ${order.notes.trim().length} حرفاً، اسم ${order.customerName.length}، جوال ${order.customerPhone.length}، دخول ${session.signInProvider ?? 'غير معروف'}، بريد موثق ${session.rawEmailVerified ? 'نعم' : 'لا'}]`
        : '';
      // Diagnostic FIRST: a long toast can be cropped in a
      // screenshot, and the stage/code are the part that must
      // survive (محمد 2026-12-29 18:23: denial message arrived
      // with no visible stage despite the published diagnostic).
      const message = input.posSale
        ? `${diagnosticSuffixAr(error, 'إنشاء الطلب').trim()} ${base}${shape}`
        : base;
      const staged = tagErrorStage(new Error(message), errorStageAr(error) ?? 'إنشاء الطلب');
      const code = firebaseErrorCode(error);
      if (code) staged.code = code;
      throw staged;
    }

    // Contact record is best-effort and stats-free (rules forbid the
    // customer from writing ordersCount/totalSpent).
    try {
      await upsertCustomerRecordForOrder(saved);
    } catch (error) {
      console.error('[METJAR] Customer record save failed:', error);
    }

    setDb((prev) => ({
      ...prev,
      orders: [saved, ...prev.orders.filter((o) => o.id !== saved.id)],
    }));
    return saved;
  };


  const createPosReturnOrder = async (input: {
    orgId: string;
    storeSlug: string;
    branchId: string;
    branchName: string;
    original: Order;
    draft: ReturnOrderDraft;
    payment: 'cash' | 'card';
    shiftId: string;
    exchange?: boolean;
  }): Promise<Order> => {
    const eligibility = posSaleEligibility(session, input.orgId, input.branchId);
    if (!session || !eligibility.allowed) {
      throw tagErrorStage(
        new Error(eligibility.messageAr ?? 'لا تملك صلاحية المرتجع من الكاشير.'),
        'التحقق من أهلية المرتجع'
      );
    }
    // Rules check the first line's product exists + visible +
    // available at create. A sold-out product is exactly what a
    // return restocks, so re-enable availability first (stock-only
    // update the rules allow order staff); a hidden product stays a
    // manager decision and is reported plainly.
    for (const item of input.draft.items) {
      const product = db.products.find((pr) => pr.id === item.productId && pr.orgId === input.orgId);
      if (!product) {
        throw tagErrorStage(
          new Error(`منتج «${item.productName}» لم يعد في الكتالوج؛ لا يمكن إصدار مرتجع له من الكاشير.`),
          'التحقق من منتج المرتجع'
        );
      }
      if (!product.isVisibleInStore) {
        throw tagErrorStage(
          new Error(`منتج «${product.name}» مخفي من المتجر؛ أظهره من قسم المنتجات أولاً ثم أعد المرتجع.`),
          'التحقق من منتج المرتجع'
        );
      }
      if (!product.isAvailable) {
        try {
          await saveProductDoc({ ...product, isAvailable: true });
        } catch (error) {
          console.error('[METJAR] Return availability preflight failed:', error);
        }
      }
    }
    const now = new Date().toISOString();
    const idempotencyKey = generateId('posret');
    const orderId = orderDocumentId(session.userId, idempotencyKey);
    const order: Order = {
      id: orderId,
      orderNumber: orderNumberForDocumentId(orderId),
      idempotencyKey,
      orgId: input.orgId,
      storeSlug: input.storeSlug,
      branchId: input.branchId,
      branchName: input.branchName,
      customerId: session.userId,
      customerUid: session.userId,
      customerName: input.original.customerName,
      customerPhone: [input.original.customerPhone].find(
        (ph) => ph.trim().length >= 6 && ph.trim().length <= 32
      ) ?? '0500000000',
      customerAddress: '',
      fulfillmentType: 'pickup',
      items: input.draft.items,
      subtotal: input.draft.subtotal,
      discountTotal: input.draft.discountTotal,
      deliveryFee: 0,
      grandTotal: input.draft.grandTotal,
      status: 'new',
      paymentStatus: 'unpaid_cod',
      paymentMethod: 'cash_on_delivery',
      notes: posNotes({
        payment: input.payment,
        shiftId: input.shiftId,
        kind: 'return',
        ofOrder: input.original.id,
        cashier: session.name ?? '',
      }, `${input.exchange ? 'استبدال' : 'مرتجع'} من فاتورة ${input.original.orderNumber}`),
      createdAt: now,
      updatedAt: now,
      timeline: [{
        status: 'new',
        timestamp: now,
        actorName: session.name ?? '',
        actorRole: session.role,
        note: `${input.exchange ? 'استبدال' : 'مرتجع'} كاشير من فاتورة ${input.original.orderNumber}`,
      }],
    };
    let saved: Order;
    try {
      saved = await saveCustomerOrder(order);
    } catch (error) {
      const message = firebaseErrorCode(error) === 'permission-denied'
        ? POS_PERMISSION_DENIED_AR
        : mapFirebaseErrorToArabic(error, 'تعذر إصدار فاتورة المرتجع؛ حاول مجدداً.');
      const staged = tagErrorStage(new Error(message), errorStageAr(error) ?? 'إنشاء فاتورة المرتجع');
      const code = firebaseErrorCode(error);
      if (code) staged.code = code;
      throw staged;
    }
    setDb((prev) => ({
      ...prev,
      orders: [saved, ...prev.orders.filter((o) => o.id !== saved.id)],
    }));
    return saved;
  };

  const updateOrderStatus = async (
    orgId: string,
    orderId: string,
    nextStatus: OrderStatus,
    note = '',
    knownOrder?: Order
  ): Promise<Order> => {
    requireRole(['organization_manager', 'employee', 'platform_admin'], orgId);
    if (session?.role === 'employee' && !hasPermission('orders.update_status')) {
      throw new Error('لا تملك صلاحية تغيير حالة الطلب.');
    }
    // A just-created POS sale is not in this closure's db.orders yet
    // (the provider re-renders after setDb, but the running sell()
    // still holds the pre-sale functions), so the caller passes the
    // order it just created and chains the returned order through
    // the lifecycle walk (محمد 2026-12-29).
    const targetOrder =
      knownOrder && knownOrder.id === orderId && knownOrder.orgId === orgId
        ? knownOrder
        : db.orders.find((o) => o.id === orderId && o.orgId === orgId);
    if (!targetOrder) throw new Error('الطلب غير موجود.');
    if (
      session?.role === 'employee' &&
      session.branchIds.length > 0 &&
      !session.branchIds.includes(targetOrder.branchId)
    ) {
      throw new Error('لا يمكنك تعديل طلب خاص بفرع غير مرتبط بك.');
    }

    // Firestore first (validates the lifecycle transition); local
    // state only mirrors a write the rules accepted, so the customer
    // tracking subscription reflects the same status.
    const updated = await updateOrderStatusInFirestore(
      targetOrder,
      nextStatus,
      { name: session?.name ?? 'Employee', role: session?.role ?? 'employee' },
      note
    );
    recordAudit(orgId, 'org.order_status_updated', `${targetOrder.orderNumber} -> ${nextStatus}`);
    // Stock sync (محمد 2026-12-27, every activity): confirming an
    // order — online or POS cashier — decrements tracked stock so
    // the storefront and cashier never sell what ran out; cancelling
    // a confirmed order returns it. POS returns restock on cancel of
    // their return order. Best-effort per product: an employee
    // without products.manage cannot write products under the
    // published rules (prepared rules widen this), so a failure is
    // logged, never hidden as success in the UI copy.
    const isReturn = parsePosMarker(targetOrder.notes)?.kind === 'return';
    const stockDelta =
      targetOrder.status === 'new' && nextStatus === 'confirming'
        ? isReturn ? 1 : -1
        : nextStatus === 'cancelled' && targetOrder.status !== 'new'
          ? isReturn ? -1 : 1
          : 0;
    if (stockDelta !== 0) {
      const byProduct = new Map<string, number>();
      for (const item of targetOrder.items) {
        byProduct.set(item.productId, (byProduct.get(item.productId) ?? 0) + item.quantity);
      }
      const adjusted: typeof db.products = [];
      for (const [productId, qty] of byProduct) {
        const product = db.products.find((pr) => pr.id === productId && pr.orgId === orgId);
        if (!product) continue;
        const result = adjustStockDescription(product.description, stockDelta * qty);
        if (!result.changed) continue;
        const next = {
          ...product,
          description: result.description,
          isAvailable: result.stock !== null && result.stock <= 0 ? false : product.isAvailable || stockDelta > 0,
        };
        try {
          await saveProductDoc(next);
          adjusted.push(next);
        } catch (error) {
          console.error('[METJAR] Stock sync failed for', product.name, error);
        }
      }
      if (adjusted.length > 0) {
        setDb((prev) => ({
          ...prev,
          products: prev.products.map(
            (pr) => adjusted.find((a) => a.id === pr.id && a.orgId === pr.orgId) ?? pr
          ),
        }));
      }
    }
    setDb((prev) => ({
      ...prev,
      orders: prev.orders.some((o) => o.id === orderId && o.orgId === orgId)
        ? prev.orders.map((o) => (o.id === orderId && o.orgId === orgId ? updated : o))
        : [updated, ...prev.orders],
    }));
    return updated;
  };

  const resetCatalogCache = () => {
    // Clears local-only slices; Firestore-backed slices stay, as live
    // subscriptions are their source of truth and would not re-emit.
    setDb((prev) => ({
      ...createEmptyDatabaseState(),
      platformSettings: prev.platformSettings,
      organizations: prev.organizations,
      stores: prev.stores,
      branches: prev.branches,
      categories: prev.categories,
      optionGroups: prev.optionGroups,
      addonGroups: prev.addonGroups,
      products: prev.products,
      branchOverrides: prev.branchOverrides,
      offers: prev.offers,
      offerHistory: prev.offerHistory,
      banners: prev.banners,
      domains: prev.domains,
      auditLogs: prev.auditLogs,
    }));
  };

  return (
    <PlatformContext.Provider
      value={{
        db,
        session,
        authReady,
        authError,
        firebaseReady,
        pendingInvitations,
        liveCatalogLoaded,
        soundAlertEnabled,
        setSoundAlertEnabled,
        signInCustomerGoogle,
        resendVerificationEmail,
        signInPortalEmail,
        signInPortalGoogle,
        signInUnifiedGoogle,
        signInUnifiedEmail,
        linkPendingGoogleUnified,
        linkPendingGoogleWithPassword,
        registerInvitedAccount,
        registerCustomerAccount,
        requestPasswordReset: requestPasswordResetForPortal,
        acceptInvitation,
        refreshInvitations,
        linkGoogleToCurrent,
        linkPasswordToCurrent,
        logout,
        hasPermission,
        createStoreWithOrganization,
        toggleOrganizationStatus,
        deleteOrganization,
        updatePlatformSettings,
        toggleAccountActive,
        renameAccount,
        inviteOrganizationManager,
        updateStoreProfile,
        updateOrganizationSettings,
        setMoyasarDeferredStatus,
        savePaymentGateway,
        saveBranch,
        deleteBranch,
        syncAllProductsToBranch,
        initializeNewBranchProducts,
        syncAllProductsToAllBranches,
        upsertBranchOverride,
        saveCategory,
        deleteCategory,
        saveOptionGroup,
        deleteOptionGroup,
        saveAddonGroup,
        deleteAddonGroup,
        saveProduct,
        saveProductImage,
        deleteProduct,
        deleteAllProducts,
        importMenuCatalog,
        saveOffer,
        toggleOfferActive,
        deleteOffer,
        saveBanner,
        toggleBannerActive,
        deleteBanner,
        inviteEmployee,
        revokeInvitation,
        updateStaffAccount,
        deleteEmployee,
        addCustomDomain,
        deleteCustomDomain,
        placeCustomerOrder,
        createPosReturnOrder,
        updateOrderStatus,
        resetCatalogCache,
      }}
    >
      {children}
    </PlatformContext.Provider>
  );
};

export function usePlatform(): PlatformContextValue {
  const ctx = useContext(PlatformContext);
  if (!ctx) throw new Error('usePlatform must be used inside PlatformProvider');
  return ctx;
}
