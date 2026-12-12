import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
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
  createFirestoreInvitation,
  fetchPendingInvitationsForCurrentUser,
  linkEmailPasswordToSignedInAccount,
  linkGoogleToSignedInAccount,
  registerInvitedUserWithEmail,
  signInCustomerWithGoogle,
  signInWithEmailForPortal,
  signInWithGoogleForPortal,
  signOutFirebase,
  subscribeFirebaseAuthSession,
} from '../services/authService';
import { getFirebaseEnvStatus } from '../services/firebaseConfigStatus';
import { CartSelectionInput, verifyAndBuildOrderPricing } from '../services/pricingEngine';
import { slugify } from '../utils/i18n';
import { playNewOrderChime } from '../utils/soundAlert';

export interface CreateStoreInput {
  orgName: string;
  storeName: string;
  storeSlug?: string;
  businessType: string;
  currency: string;
  managerName: string;
  managerEmail: string;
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
  paymentMethod: 'cash_on_delivery' | 'moyasar_deferred';
  idempotencyKey: string;
  cartItems: CartSelectionInput[];
}

interface PlatformContextValue {
  db: MetjarDatabaseState;
  session: UserSession | null;
  authReady: boolean;
  authError: string | null;
  firebaseReady: boolean;
  pendingInvitations: RoleInvitation[];
  soundAlertEnabled: boolean;
  setSoundAlertEnabled: (enabled: boolean) => void;

  // Firebase Authentication & Role-Based Portals
  signInCustomerGoogle: () => Promise<AuthAttemptResult>;
  signInPortalEmail: (email: string, password: string, portalRole: AuthPortalRole) => Promise<AuthAttemptResult>;
  signInPortalGoogle: (portalRole: AuthPortalRole) => Promise<AuthAttemptResult>;
  linkPendingGoogleWithPassword: (
    email: string,
    password: string,
    pendingCredential: AuthCredential,
    portalRole: AuthPortalRole
  ) => Promise<AuthAttemptResult>;
  registerInvitedAccount: (params: { email: string; password: string; name: string }) => Promise<{ needsVerification: boolean }>;
  acceptInvitation: (invite: RoleInvitation) => Promise<UserSession>;
  refreshInvitations: () => Promise<void>;
  linkGoogleToCurrent: () => Promise<string[]>;
  linkPasswordToCurrent: (password: string) => Promise<string[]>;
  logout: () => Promise<void>;
  hasPermission: (perm: StaffPermissionKey) => boolean;

  // Platform Admin Actions
  createStoreWithOrganization: (input: CreateStoreInput) => Promise<{ org: Organization; store: StoreProfile; invitation: RoleInvitation }>;
  toggleOrganizationStatus: (orgId: string) => void;
  updatePlatformSettings: (settings: Partial<PlatformSettings>) => void;
  toggleAccountActive: (accountId: string) => void;

  // Organization & Store Profile Actions
  updateStoreProfile: (orgId: string, updates: Partial<Pick<StoreProfile, 'name' | 'slug' | 'description' | 'logoDataUrl' | 'palette' | 'suggestedPalettes' | 'activeSuggestionIndex'>>) => void;
  updateOrganizationSettings: (orgId: string, updates: Partial<Pick<Organization, 'name' | 'businessType' | 'currency' | 'defaultDeliveryFee' | 'taxPercent'>>) => void;
  setMoyasarDeferredStatus: (orgId: string, accountLabel: string) => void;

  // Branches & Branch Sync
  saveBranch: (orgId: string, branch: Omit<Branch, 'id' | 'orgId' | 'createdAt'> & { id?: string }) => Branch;
  deleteBranch: (orgId: string, branchId: string) => void;
  syncAllProductsToBranch: (orgId: string, branchId: string) => number;
  syncAllProductsToAllBranches: (orgId: string) => number;
  upsertBranchOverride: (
    orgId: string,
    branchId: string,
    productId: string,
    updates: { isAvailable: boolean; customPrice: number | null }
  ) => void;

  // Categories, Options, Addons, Products
  saveCategory: (orgId: string, category: Omit<Category, 'id' | 'orgId' | 'createdAt'> & { id?: string }) => Category;
  deleteCategory: (orgId: string, categoryId: string) => void;
  saveOptionGroup: (orgId: string, group: Omit<ProductOptionGroup, 'id' | 'orgId'> & { id?: string }) => ProductOptionGroup;
  deleteOptionGroup: (orgId: string, groupId: string) => void;
  saveAddonGroup: (orgId: string, group: Omit<ProductAddonGroup, 'id' | 'orgId'> & { id?: string }) => ProductAddonGroup;
  deleteAddonGroup: (orgId: string, groupId: string) => void;
  saveProduct: (orgId: string, product: Omit<Product, 'id' | 'orgId' | 'createdAt'> & { id?: string }) => Product;
  deleteProduct: (orgId: string, productId: string) => void;

  // Offers & Banners
  saveOffer: (orgId: string, offer: Omit<Offer, 'id' | 'orgId' | 'createdAt'> & { id?: string }) => Offer;
  toggleOfferActive: (orgId: string, offerId: string) => void;
  deleteOffer: (orgId: string, offerId: string) => void;
  saveBanner: (orgId: string, banner: Omit<Banner, 'id' | 'orgId' | 'createdAt'> & { id?: string }) => Banner;
  toggleBannerActive: (orgId: string, bannerId: string) => void;
  deleteBanner: (orgId: string, bannerId: string) => void;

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
  revokeInvitation: (orgId: string, invitationId: string) => void;
  updateStaffAccount: (
    orgId: string,
    accountId: string,
    updates: Partial<Pick<OrgAccount, 'name' | 'branchIds' | 'permissions' | 'isActive'>>
  ) => void;

  // Custom Domains
  addCustomDomain: (orgId: string, domain: string) => CustomDomainRecord;
  verifyCustomDomain: (orgId: string, domainId: string) => void;
  deleteCustomDomain: (orgId: string, domainId: string) => void;

  // Orders & Customer Storefront
  placeCustomerOrder: (input: PlaceOrderInput) => Order;
  updateOrderStatus: (orgId: string, orderId: string, nextStatus: OrderStatus, note?: string) => void;

  // Maintenance
  resetCatalogCache: () => void;
}

const PlatformContext = createContext<PlatformContextValue | null>(null);

const DEFAULT_PALETTE: StoreThemePalette = {
  primary: '#10243A',
  secondary: '#1764FF',
  accent: '#08C99B',
  surface: '#F4F7FC',
  acceptedFromLogo: false,
};

export const PlatformProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [db, setDb] = useState<MetjarDatabaseState>(() => loadDatabaseState());
  const [session, setSession] = useState<UserSession | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [pendingInvitations, setPendingInvitations] = useState<RoleInvitation[]>([]);
  const [soundAlertEnabled, setSoundAlertEnabled] = useState<boolean>(true);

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

  const appendAudit = (
    prev: MetjarDatabaseState,
    orgId: string | null,
    action: string,
    target: string,
    actorOverride?: { id: string; name: string; role: UserSession['role'] }
  ): AuditLogEntry => ({
    id: generateId('aud'),
    orgId,
    actorId: actorOverride?.id ?? session?.userId ?? 'system',
    actorName: actorOverride?.name ?? session?.name ?? 'System',
    actorRole: actorOverride?.role ?? session?.role ?? 'customer',
    action,
    target,
    timestamp: new Date().toISOString(),
  });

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
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    let inviteId = generateId('inv');
    if (firebaseReady) {
      inviteId = await createFirestoreInvitation({
        organizationId: orgId,
        organizationName: input.orgName.trim(),
        invitedEmail: cleanEmail,
        invitedName: input.managerName.trim(),
        targetRole: 'organization_manager',
        branchIds: [],
        permissions: [],
        actorName: session?.name ?? 'Platform Admin',
      });
    }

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

    setDb((prev) => ({
      ...prev,
      organizations: [org, ...prev.organizations],
      stores: [store, ...prev.stores],
      invitations: [invitation, ...prev.invitations],
      auditLogs: [
        appendAudit(prev, orgId, 'platform.store_created_with_manager_invite', `${store.name} (${cleanEmail})`),
        ...prev.auditLogs,
      ],
    }));

    return { org, store, invitation };
  };

  const toggleOrganizationStatus = (orgId: string) => {
    requireRole(['platform_admin']);
    setDb((prev) => {
      const target = prev.organizations.find((o) => o.id === orgId);
      if (!target) return prev;
      const nextStatus = target.status === 'active' ? 'suspended' : 'active';
      return {
        ...prev,
        organizations: prev.organizations.map((o) =>
          o.id === orgId ? { ...o, status: nextStatus } : o
        ),
        auditLogs: [
          appendAudit(prev, orgId, 'platform.org_status_changed', `${target.name} -> ${nextStatus}`),
          ...prev.auditLogs,
        ],
      };
    });
  };

  const updatePlatformSettings = (settings: Partial<PlatformSettings>) => {
    requireRole(['platform_admin']);
    setDb((prev) => ({
      ...prev,
      platformSettings: { ...prev.platformSettings, ...settings },
      auditLogs: [appendAudit(prev, null, 'platform.settings_updated', 'PlatformSettings'), ...prev.auditLogs],
    }));
  };

  const toggleAccountActive = (accountId: string) => {
    requireRole(['platform_admin']);
    setDb((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) => (a.id === accountId ? { ...a, isActive: !a.isActive } : a)),
      auditLogs: [appendAudit(prev, null, 'platform.account_toggled', accountId), ...prev.auditLogs],
    }));
  };

  const updateStoreProfile = (
    orgId: string,
    updates: Partial<
      Pick<
        StoreProfile,
        'name' | 'slug' | 'description' | 'logoDataUrl' | 'palette' | 'suggestedPalettes' | 'activeSuggestionIndex'
      >
    >
  ) => {
    requireRole(['organization_manager'], orgId);
    setDb((prev) => {
      const nextSlug = updates.slug ? slugify(updates.slug) : undefined;
      if (nextSlug && prev.stores.some((s) => s.slug === nextSlug && s.orgId !== orgId)) {
        throw new Error('معرّف الرابط (Slug) مستخدم من متجر آخر.');
      }
      return {
        ...prev,
        stores: prev.stores.map((s) =>
          s.orgId === orgId
            ? {
                ...s,
                ...updates,
                slug: nextSlug ?? s.slug,
                updatedAt: new Date().toISOString(),
              }
            : s
        ),
        organizations: nextSlug
          ? prev.organizations.map((o) => (o.id === orgId ? { ...o, slug: nextSlug } : o))
          : prev.organizations,
        auditLogs: [appendAudit(prev, orgId, 'org.store_profile_updated', orgId), ...prev.auditLogs],
      };
    });
  };

  const updateOrganizationSettings = (
    orgId: string,
    updates: Partial<Pick<Organization, 'name' | 'businessType' | 'currency' | 'defaultDeliveryFee' | 'taxPercent'>>
  ) => {
    requireRole(['organization_manager'], orgId);
    setDb((prev) => ({
      ...prev,
      organizations: prev.organizations.map((o) => (o.id === orgId ? { ...o, ...updates } : o)),
      auditLogs: [appendAudit(prev, orgId, 'org.settings_updated', orgId), ...prev.auditLogs],
    }));
  };

  const setMoyasarDeferredStatus = (orgId: string, accountLabel: string) => {
    requireRole(['organization_manager'], orgId);
    setDb((prev) => ({
      ...prev,
      stores: prev.stores.map((s) =>
        s.orgId === orgId
          ? {
              ...s,
              moyasarStatus: 'deferred',
              moyasarAccountLabel: accountLabel.trim() || undefined,
              updatedAt: new Date().toISOString(),
            }
          : s
      ),
      auditLogs: [appendAudit(prev, orgId, 'org.moyasar_deferred_configured', accountLabel || orgId), ...prev.auditLogs],
    }));
  };

  const saveBranch = (
    orgId: string,
    branch: Omit<Branch, 'id' | 'orgId' | 'createdAt'> & { id?: string }
  ): Branch => {
    requireRole(['organization_manager'], orgId);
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
      createdAt: new Date().toISOString(),
    };
    setDb((prev) => {
      const exists = prev.branches.some((b) => b.id === saved.id && b.orgId === orgId);
      return {
        ...prev,
        branches: exists
          ? prev.branches.map((b) => (b.id === saved.id && b.orgId === orgId ? { ...b, ...saved, createdAt: b.createdAt } : b))
          : [saved, ...prev.branches],
        auditLogs: [appendAudit(prev, orgId, exists ? 'org.branch_updated' : 'org.branch_created', saved.name), ...prev.auditLogs],
      };
    });
    return saved;
  };

  const deleteBranch = (orgId: string, branchId: string) => {
    requireRole(['organization_manager'], orgId);
    setDb((prev) => ({
      ...prev,
      branches: prev.branches.filter((b) => !(b.id === branchId && b.orgId === orgId)),
      branchOverrides: prev.branchOverrides.filter((o) => !(o.branchId === branchId && o.orgId === orgId)),
      auditLogs: [appendAudit(prev, orgId, 'org.branch_deleted', branchId), ...prev.auditLogs],
    }));
  };

  const syncAllProductsToBranch = (orgId: string, branchId: string): number => {
    requireRole(['organization_manager', 'employee'], orgId);
    if (session?.role === 'employee' && !hasPermission('inventory.manage')) {
      throw new Error('لا تملك صلاحية إدارة المخزون ومزامنة الفروع.');
    }
    let count = 0;
    setDb((prev) => {
      const orgProducts = prev.products.filter((p) => p.orgId === orgId);
      const existingKeys = new Set(
        prev.branchOverrides
          .filter((o) => o.orgId === orgId && o.branchId === branchId)
          .map((o) => o.productId)
      );
      const now = new Date().toISOString();
      const additions: BranchProductOverride[] = [];
      for (const product of orgProducts) {
        if (!existingKeys.has(product.id)) {
          additions.push({
            id: generateId('bpo'),
            orgId,
            branchId,
            productId: product.id,
            isAvailable: product.isAvailable,
            customPrice: null,
            updatedAt: now,
          });
        }
      }
      count = orgProducts.length;
      const updated = prev.branchOverrides.map((o) =>
        o.orgId === orgId && o.branchId === branchId
          ? { ...o, isAvailable: true, customPrice: null, updatedAt: now }
          : o
      );
      return {
        ...prev,
        branchOverrides: [...additions, ...updated],
        auditLogs: [appendAudit(prev, orgId, 'org.branch_synced_all', branchId), ...prev.auditLogs],
      };
    });
    return count;
  };

  const syncAllProductsToAllBranches = (orgId: string): number => {
    requireRole(['organization_manager'], orgId);
    let syncedPairs = 0;
    setDb((prev) => {
      const orgBranches = prev.branches.filter((b) => b.orgId === orgId);
      const orgProducts = prev.products.filter((p) => p.orgId === orgId);
      const now = new Date().toISOString();
      const keptOtherOrgOverrides = prev.branchOverrides.filter((o) => o.orgId !== orgId);
      const rebuilt: BranchProductOverride[] = [];
      for (const br of orgBranches) {
        for (const pr of orgProducts) {
          rebuilt.push({
            id: generateId('bpo'),
            orgId,
            branchId: br.id,
            productId: pr.id,
            isAvailable: pr.isAvailable,
            customPrice: null,
            updatedAt: now,
          });
          syncedPairs += 1;
        }
      }
      return {
        ...prev,
        branchOverrides: [...rebuilt, ...keptOtherOrgOverrides],
        auditLogs: [appendAudit(prev, orgId, 'org.all_branches_synced', `${syncedPairs} items`), ...prev.auditLogs],
      };
    });
    return syncedPairs;
  };

  const upsertBranchOverride = (
    orgId: string,
    branchId: string,
    productId: string,
    updates: { isAvailable: boolean; customPrice: number | null }
  ) => {
    requireRole(['organization_manager', 'employee'], orgId);
    if (session?.role === 'employee') {
      if (!hasPermission('inventory.manage')) {
        throw new Error('لا تملك صلاحية تعديل توفر أو أسعار الفرع.');
      }
      if (session.branchIds.length > 0 && !session.branchIds.includes(branchId)) {
        throw new Error('لا يمكنك تعديل فرع غير مرتبط بحسابك.');
      }
    }
    const now = new Date().toISOString();
    setDb((prev) => {
      const existing = prev.branchOverrides.find(
        (o) => o.orgId === orgId && o.branchId === branchId && o.productId === productId
      );
      if (existing) {
        return {
          ...prev,
          branchOverrides: prev.branchOverrides.map((o) =>
            o.id === existing.id
              ? { ...o, isAvailable: updates.isAvailable, customPrice: updates.customPrice, updatedAt: now }
              : o
          ),
        };
      }
      const created: BranchProductOverride = {
        id: generateId('bpo'),
        orgId,
        branchId,
        productId,
        isAvailable: updates.isAvailable,
        customPrice: updates.customPrice,
        updatedAt: now,
      };
      return {
        ...prev,
        branchOverrides: [created, ...prev.branchOverrides],
      };
    });
  };

  const saveCategory = (
    orgId: string,
    category: Omit<Category, 'id' | 'orgId' | 'createdAt'> & { id?: string }
  ): Category => {
    requireRole(['organization_manager', 'employee'], orgId);
    if (session?.role === 'employee' && !hasPermission('products.manage')) {
      throw new Error('لا تملك صلاحية إدارة التصنيفات والمنتجات.');
    }
    const saved: Category = {
      id: category.id || generateId('cat'),
      orgId,
      name: category.name.trim(),
      description: category.description.trim(),
      sortOrder: category.sortOrder,
      isVisible: category.isVisible,
      createdAt: new Date().toISOString(),
    };
    setDb((prev) => {
      const exists = prev.categories.some((c) => c.id === saved.id && c.orgId === orgId);
      return {
        ...prev,
        categories: exists
          ? prev.categories.map((c) => (c.id === saved.id && c.orgId === orgId ? { ...c, ...saved, createdAt: c.createdAt } : c))
          : [saved, ...prev.categories],
      };
    });
    return saved;
  };

  const deleteCategory = (orgId: string, categoryId: string) => {
    requireRole(['organization_manager', 'employee'], orgId);
    if (session?.role === 'employee' && !hasPermission('products.manage')) {
      throw new Error('لا تملك صلاحية حذف التصنيفات.');
    }
    setDb((prev) => ({
      ...prev,
      categories: prev.categories.filter((c) => !(c.id === categoryId && c.orgId === orgId)),
    }));
  };

  const saveOptionGroup = (
    orgId: string,
    group: Omit<ProductOptionGroup, 'id' | 'orgId'> & { id?: string }
  ): ProductOptionGroup => {
    requireRole(['organization_manager', 'employee'], orgId);
    if (session?.role === 'employee' && !hasPermission('products.manage')) {
      throw new Error('لا تملك صلاحية إدارة خيارات المنتجات.');
    }
    const saved: ProductOptionGroup = {
      id: group.id || generateId('opt'),
      orgId,
      name: group.name.trim(),
      required: group.required,
      choices: group.choices,
    };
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

  const deleteOptionGroup = (orgId: string, groupId: string) => {
    requireRole(['organization_manager', 'employee'], orgId);
    if (session?.role === 'employee' && !hasPermission('products.manage')) {
      throw new Error('لا تملك صلاحية حذف خيارات المنتجات.');
    }
    setDb((prev) => ({
      ...prev,
      optionGroups: prev.optionGroups.filter((g) => !(g.id === groupId && g.orgId === orgId)),
      products: prev.products.map((p) =>
        p.orgId === orgId ? { ...p, optionGroupIds: p.optionGroupIds.filter((id) => id !== groupId) } : p
      ),
    }));
  };

  const saveAddonGroup = (
    orgId: string,
    group: Omit<ProductAddonGroup, 'id' | 'orgId'> & { id?: string }
  ): ProductAddonGroup => {
    requireRole(['organization_manager', 'employee'], orgId);
    if (session?.role === 'employee' && !hasPermission('products.manage')) {
      throw new Error('لا تملك صلاحية إدارة الإضافات.');
    }
    const saved: ProductAddonGroup = {
      id: group.id || generateId('add'),
      orgId,
      name: group.name.trim(),
      maxSelect: group.maxSelect,
      items: group.items,
    };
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

  const deleteAddonGroup = (orgId: string, groupId: string) => {
    requireRole(['organization_manager', 'employee'], orgId);
    if (session?.role === 'employee' && !hasPermission('products.manage')) {
      throw new Error('لا تملك صلاحية حذف الإضافات.');
    }
    setDb((prev) => ({
      ...prev,
      addonGroups: prev.addonGroups.filter((g) => !(g.id === groupId && g.orgId === orgId)),
      products: prev.products.map((p) =>
        p.orgId === orgId ? { ...p, addonGroupIds: p.addonGroupIds.filter((id) => id !== groupId) } : p
      ),
    }));
  };

  const saveProduct = (
    orgId: string,
    product: Omit<Product, 'id' | 'orgId' | 'createdAt'> & { id?: string }
  ): Product => {
    requireRole(['organization_manager', 'employee'], orgId);
    if (session?.role === 'employee' && !hasPermission('products.manage')) {
      throw new Error('لا تملك صلاحية إدارة المنتجات.');
    }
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
      createdAt: new Date().toISOString(),
    };
    setDb((prev) => {
      const exists = prev.products.some((p) => p.id === saved.id && p.orgId === orgId);
      return {
        ...prev,
        products: exists
          ? prev.products.map((p) => (p.id === saved.id && p.orgId === orgId ? { ...p, ...saved, createdAt: p.createdAt } : p))
          : [saved, ...prev.products],
        auditLogs: [appendAudit(prev, orgId, exists ? 'org.product_updated' : 'org.product_created', saved.name), ...prev.auditLogs],
      };
    });
    return saved;
  };

  const deleteProduct = (orgId: string, productId: string) => {
    requireRole(['organization_manager', 'employee'], orgId);
    if (session?.role === 'employee' && !hasPermission('products.manage')) {
      throw new Error('لا تملك صلاحية حذف المنتجات.');
    }
    setDb((prev) => ({
      ...prev,
      products: prev.products.filter((p) => !(p.id === productId && p.orgId === orgId)),
      branchOverrides: prev.branchOverrides.filter((o) => !(o.productId === productId && o.orgId === orgId)),
    }));
  };

  const saveOffer = (
    orgId: string,
    offer: Omit<Offer, 'id' | 'orgId' | 'createdAt'> & { id?: string }
  ): Offer => {
    requireRole(['organization_manager'], orgId);
    const saved: Offer = {
      id: offer.id || generateId('ofr'),
      orgId,
      title: offer.title.trim(),
      description: offer.description.trim(),
      discountType: offer.discountType,
      discountValue: Number(Math.max(0, offer.discountValue).toFixed(2)),
      scopeType: offer.scopeType,
      productIds: offer.productIds,
      branchIds: offer.branchIds,
      startDate: offer.startDate,
      endDate: offer.endDate,
      isActive: offer.isActive,
      createdAt: new Date().toISOString(),
    };
    setDb((prev) => {
      const exists = prev.offers.some((o) => o.id === saved.id && o.orgId === orgId);
      const historyEntry: OfferHistoryEntry = {
        id: generateId('oh'),
        orgId,
        offerId: saved.id,
        offerTitle: saved.title,
        action: exists ? 'updated' : 'created',
        actorName: session?.name ?? 'Admin',
        timestamp: new Date().toISOString(),
        details: `${saved.discountType}: ${saved.discountValue} (${saved.startDate || '-'} → ${saved.endDate || '-'})`,
      };
      return {
        ...prev,
        offers: exists
          ? prev.offers.map((o) => (o.id === saved.id && o.orgId === orgId ? { ...o, ...saved, createdAt: o.createdAt } : o))
          : [saved, ...prev.offers],
        offerHistory: [historyEntry, ...prev.offerHistory],
      };
    });
    return saved;
  };

  const toggleOfferActive = (orgId: string, offerId: string) => {
    requireRole(['organization_manager'], orgId);
    setDb((prev) => {
      const target = prev.offers.find((o) => o.id === offerId && o.orgId === orgId);
      if (!target) return prev;
      const nextActive = !target.isActive;
      const historyEntry: OfferHistoryEntry = {
        id: generateId('oh'),
        orgId,
        offerId: target.id,
        offerTitle: target.title,
        action: nextActive ? 'activated' : 'deactivated',
        actorName: session?.name ?? 'Admin',
        timestamp: new Date().toISOString(),
        details: nextActive ? 'تم تفعيل العرض' : 'تم تعطيل العرض',
      };
      return {
        ...prev,
        offers: prev.offers.map((o) => (o.id === offerId && o.orgId === orgId ? { ...o, isActive: nextActive } : o)),
        offerHistory: [historyEntry, ...prev.offerHistory],
      };
    });
  };

  const deleteOffer = (orgId: string, offerId: string) => {
    requireRole(['organization_manager'], orgId);
    setDb((prev) => {
      const target = prev.offers.find((o) => o.id === offerId && o.orgId === orgId);
      if (!target) return prev;
      const historyEntry: OfferHistoryEntry = {
        id: generateId('oh'),
        orgId,
        offerId: target.id,
        offerTitle: target.title,
        action: 'deleted',
        actorName: session?.name ?? 'Admin',
        timestamp: new Date().toISOString(),
        details: 'تم حذف العرض',
      };
      return {
        ...prev,
        offers: prev.offers.filter((o) => !(o.id === offerId && o.orgId === orgId)),
        offerHistory: [historyEntry, ...prev.offerHistory],
      };
    });
  };

  const saveBanner = (
    orgId: string,
    banner: Omit<Banner, 'id' | 'orgId' | 'createdAt'> & { id?: string }
  ): Banner => {
    requireRole(['organization_manager'], orgId);
    const saved: Banner = {
      id: banner.id || generateId('bnr'),
      orgId,
      title: banner.title.trim(),
      description: banner.description.trim(),
      imageDataUrl: banner.imageDataUrl,
      targetType: banner.targetType,
      targetId: banner.targetId,
      startDate: banner.startDate,
      endDate: banner.endDate,
      isActive: banner.isActive,
      createdAt: new Date().toISOString(),
    };
    setDb((prev) => {
      const exists = prev.banners.some((b) => b.id === saved.id && b.orgId === orgId);
      return {
        ...prev,
        banners: exists
          ? prev.banners.map((b) => (b.id === saved.id && b.orgId === orgId ? { ...b, ...saved, createdAt: b.createdAt } : b))
          : [saved, ...prev.banners],
      };
    });
    return saved;
  };

  const toggleBannerActive = (orgId: string, bannerId: string) => {
    requireRole(['organization_manager'], orgId);
    setDb((prev) => ({
      ...prev,
      banners: prev.banners.map((b) =>
        b.id === bannerId && b.orgId === orgId ? { ...b, isActive: !b.isActive } : b
      ),
    }));
  };

  const deleteBanner = (orgId: string, bannerId: string) => {
    requireRole(['organization_manager'], orgId);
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
    const cleanEmail = input.email.trim().toLowerCase();
    if (!input.name.trim() || !cleanEmail) {
      throw new Error('يرجى إدخال اسم الموظف وبريده الإلكتروني.');
    }
    const org = db.organizations.find((o) => o.id === orgId);
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    let inviteId = generateId('inv');
    if (firebaseReady) {
      inviteId = await createFirestoreInvitation({
        organizationId: orgId,
        organizationName: org?.name ?? 'Organization',
        invitedEmail: cleanEmail,
        invitedName: input.name.trim(),
        targetRole: 'employee',
        branchIds: input.branchIds,
        permissions: input.permissions,
        actorName: session?.name ?? 'Organization Manager',
      });
    }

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

    setDb((prev) => ({
      ...prev,
      invitations: [invitation, ...prev.invitations],
      auditLogs: [appendAudit(prev, orgId, 'org.employee_invited', cleanEmail), ...prev.auditLogs],
    }));

    return invitation;
  };

  const revokeInvitation = (orgId: string, invitationId: string) => {
    requireRole(['organization_manager', 'platform_admin'], orgId);
    setDb((prev) => ({
      ...prev,
      invitations: prev.invitations.map((inv) =>
        inv.id === invitationId && inv.organizationId === orgId
          ? { ...inv, status: 'revoked' }
          : inv
      ),
      auditLogs: [appendAudit(prev, orgId, 'org.invitation_revoked', invitationId), ...prev.auditLogs],
    }));
  };

  const updateStaffAccount = (
    orgId: string,
    accountId: string,
    updates: Partial<Pick<OrgAccount, 'name' | 'branchIds' | 'permissions' | 'isActive'>>
  ) => {
    requireRole(['organization_manager'], orgId);
    setDb((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) =>
        a.id === accountId && a.orgId === orgId && a.role === 'employee' ? { ...a, ...updates } : a
      ),
      auditLogs: [appendAudit(prev, orgId, 'org.employee_updated', accountId), ...prev.auditLogs],
    }));
  };

  const addCustomDomain = (orgId: string, domain: string): CustomDomainRecord => {
    requireRole(['organization_manager'], orgId);
    const cleanDomain = domain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (!cleanDomain || !cleanDomain.includes('.')) {
      throw new Error('يرجى إدخال اسم نطاق صالح مثل store.example.com');
    }
    if (db.domains.some((d) => d.domain.toLowerCase() === cleanDomain)) {
      throw new Error('هذا النطاق مربوط مسبقاً بمتجر آخر على المنصة.');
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
    setDb((prev) => ({
      ...prev,
      domains: [record, ...prev.domains],
      auditLogs: [appendAudit(prev, orgId, 'org.domain_added', cleanDomain), ...prev.auditLogs],
    }));
    return record;
  };

  const verifyCustomDomain = (orgId: string, domainId: string) => {
    requireRole(['organization_manager'], orgId);
    setDb((prev) => ({
      ...prev,
      domains: prev.domains.map((d) =>
        d.id === domainId && d.orgId === orgId
          ? { ...d, dnsStatus: 'pending_verification' }
          : d
      ),
      auditLogs: [
        appendAudit(prev, orgId, 'org.domain_dns_check_requested', domainId),
        ...prev.auditLogs,
      ],
    }));
  };

  const deleteCustomDomain = (orgId: string, domainId: string) => {
    requireRole(['organization_manager'], orgId);
    setDb((prev) => ({
      ...prev,
      domains: prev.domains.filter((d) => !(d.id === domainId && d.orgId === orgId)),
    }));
  };

  const placeCustomerOrder = (input: PlaceOrderInput): Order => {
    // Enforce authenticated Firebase Google session for customer orders
    if (!session) {
      throw new Error('يرجى تسجيل الدخول باستخدام حساب Google لإتمام الطلب.');
    }
    if (session.role === 'customer' && !session.providerIds.includes('google.com')) {
      throw new Error('العملاء مسموح لهم بإتمام الطلب عبر حساب Google فقط.');
    }

    const existing = db.orders.find(
      (o) => o.orgId === input.orgId && o.idempotencyKey === input.idempotencyKey
    );
    if (existing) {
      return existing;
    }

    const org = db.organizations.find((o) => o.id === input.orgId && o.status === 'active');
    if (!org) throw new Error('المتجر غير متاح حالياً.');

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

    const verified = verifyAndBuildOrderPricing({
      orgId: input.orgId,
      branch,
      fulfillmentType: input.fulfillmentType,
      cartItems: input.cartItems,
      products: db.products,
      optionGroups: db.optionGroups,
      addonGroups: db.addonGroups,
      overrides: db.branchOverrides,
      offers: db.offers,
    });

    const now = new Date().toISOString();
    const orderNumber = `MJ-${(db.orders.filter((o) => o.orgId === input.orgId).length + 1001).toString()}`;
    const phoneKey = input.customerPhone.trim();
    const existingCustomer = db.customers.find(
      (c) => c.orgId === input.orgId && (c.uid === session.userId || c.phone === phoneKey)
    );
    const customerId = existingCustomer?.id ?? generateId('cust');

    const order: Order = {
      id: generateId('ord'),
      orderNumber,
      idempotencyKey: input.idempotencyKey,
      orgId: input.orgId,
      storeSlug: input.storeSlug,
      branchId: branch.id,
      branchName: branch.name,
      customerId,
      customerUid: session.userId,
      customerName: input.customerName.trim(),
      customerPhone: phoneKey,
      customerAddress: input.customerAddress.trim(),
      fulfillmentType: input.fulfillmentType,
      items: verified.items,
      subtotal: verified.subtotal,
      discountTotal: verified.discountTotal,
      deliveryFee: verified.deliveryFee,
      grandTotal: verified.grandTotal,
      status: 'new',
      paymentStatus: input.paymentMethod === 'cash_on_delivery' ? 'unpaid_cod' : 'pending_gateway',
      paymentMethod: input.paymentMethod,
      notes: input.notes.trim(),
      createdAt: now,
      updatedAt: now,
      timeline: [
        {
          status: 'new',
          timestamp: now,
          actorName: input.customerName.trim(),
          actorRole: 'customer',
          note: 'تم إنشاء الطلب من واجهة المتجر بعد التحقق من حساب العميل',
        },
      ],
    };

    setDb((prev) => {
      const updatedCustomers = existingCustomer
        ? prev.customers.map((c) =>
            c.id === existingCustomer.id
              ? {
                  ...c,
                  uid: session.userId,
                  name: input.customerName.trim(),
                  lastAddress: input.customerAddress.trim() || c.lastAddress,
                  ordersCount: c.ordersCount + 1,
                  totalSpent: Number((c.totalSpent + verified.grandTotal).toFixed(2)),
                  lastOrderAt: now,
                }
              : c
          )
        : [
            {
              id: customerId,
              orgId: input.orgId,
              uid: session.userId,
              name: input.customerName.trim(),
              phone: phoneKey,
              lastAddress: input.customerAddress.trim(),
              ordersCount: 1,
              totalSpent: verified.grandTotal,
              lastOrderAt: now,
            },
            ...prev.customers,
          ];

      return {
        ...prev,
        orders: [order, ...prev.orders],
        customers: updatedCustomers,
      };
    });

    if (soundAlertEnabled) {
      playNewOrderChime();
    }

    return order;
  };

  const updateOrderStatus = (orgId: string, orderId: string, nextStatus: OrderStatus, note = '') => {
    requireRole(['organization_manager', 'employee'], orgId);
    if (session?.role === 'employee' && !hasPermission('orders.update_status')) {
      throw new Error('لا تملك صلاحية تغيير حالة الطلب.');
    }
    const targetOrder = db.orders.find((o) => o.id === orderId && o.orgId === orgId);
    if (!targetOrder) throw new Error('الطلب غير موجود.');
    if (
      session?.role === 'employee' &&
      session.branchIds.length > 0 &&
      !session.branchIds.includes(targetOrder.branchId)
    ) {
      throw new Error('لا يمكنك تعديل طلب خاص بفرع غير مرتبط بك.');
    }

    const now = new Date().toISOString();
    setDb((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === orderId && o.orgId === orgId
          ? {
              ...o,
              status: nextStatus,
              updatedAt: now,
              timeline: [
                ...o.timeline,
                {
                  status: nextStatus,
                  timestamp: now,
                  actorName: session?.name ?? 'Employee',
                  actorRole: session?.role ?? 'employee',
                  note: note.trim(),
                },
              ],
            }
          : o
      ),
      auditLogs: [
        appendAudit(prev, orgId, 'org.order_status_updated', `${targetOrder.orderNumber} -> ${nextStatus}`),
        ...prev.auditLogs,
      ],
    }));
  };

  const resetCatalogCache = () => {
    setDb(createEmptyDatabaseState());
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
        soundAlertEnabled,
        setSoundAlertEnabled,
        signInCustomerGoogle,
        signInPortalEmail,
        signInPortalGoogle,
        linkPendingGoogleWithPassword,
        registerInvitedAccount,
        acceptInvitation,
        refreshInvitations,
        linkGoogleToCurrent,
        linkPasswordToCurrent,
        logout,
        hasPermission,
        createStoreWithOrganization,
        toggleOrganizationStatus,
        updatePlatformSettings,
        toggleAccountActive,
        updateStoreProfile,
        updateOrganizationSettings,
        setMoyasarDeferredStatus,
        saveBranch,
        deleteBranch,
        syncAllProductsToBranch,
        syncAllProductsToAllBranches,
        upsertBranchOverride,
        saveCategory,
        deleteCategory,
        saveOptionGroup,
        deleteOptionGroup,
        saveAddonGroup,
        deleteAddonGroup,
        saveProduct,
        deleteProduct,
        saveOffer,
        toggleOfferActive,
        deleteOffer,
        saveBanner,
        toggleBannerActive,
        deleteBanner,
        inviteEmployee,
        revokeInvitation,
        updateStaffAccount,
        addCustomDomain,
        verifyCustomDomain,
        deleteCustomDomain,
        placeCustomerOrder,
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
