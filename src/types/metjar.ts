export type Language = 'ar' | 'en';
export type ThemeMode = 'light' | 'dark';

export type UserRole = 'platform_admin' | 'organization_manager' | 'employee' | 'customer';
export type AuthPortalRole = UserRole;
export type InvitationStatus = 'pending' | 'accepted' | 'revoked' | 'expired';

export type StaffPermissionKey =
  | 'orders.view'
  | 'orders.update_status'
  | 'products.view'
  | 'products.manage'
  | 'inventory.manage'
  | 'reports.view'
  /** Cashier-only employee (POS phase 3): POS + invoices + shift only. */
  | 'pos.cashier';

export type OrderStatus =
  | 'new'
  | 'confirming'
  | 'preparing'
  | 'ready_for_pickup'
  | 'out_for_delivery'
  | 'completed'
  | 'cancelled';

export type PaymentStatus = 'unpaid_cod' | 'pending_gateway' | 'paid_test' | 'paid_verified' | 'failed' | 'refunded' | 'partially_refunded';

export interface PaymentGatewayConfig {
  provider: 'moyasar';
  enabled: boolean;
  mode: 'test' | 'live';
  /** Publishable key only (pk_test_/pk_live_). The secret key never
   * enters the browser or Firestore; it will live server-side. */
  publishableKey: string;
}

export type OfferDiscountType = 'percentage' | 'fixed' | 'special_price';
export type OfferScopeType = 'product' | 'products_group' | 'all_products';
/**
 * Explicit discount scope chosen by the organization manager:
 * - 'base_only': the discount applies to the product base price only;
 *   option/add-on extras are charged in full.
 * - 'base_and_options': the discount applies to base + options + add-ons;
 *   a special price then caps the unit total including extras.
 */
export type OfferDiscountScope = 'base_only' | 'base_and_options';

export type BannerTargetType = 'product' | 'category' | 'offer' | 'branch' | 'none';

export interface StoreThemePalette {
  primary: string;
  secondary: string;
  accent: string;
  surface: string;
  acceptedFromLogo: boolean;
  /** Shape marker, only meaningful inside owner-activated
   * templateConfig.palette: published rules allow palette as a map
   * but do not yet allow templateConfig.layout, and the manager
   * cannot change templateConfig, so this cannot self-activate. */
  templateLayout?: 'classic' | 'royal' | 'pearl' | 'oasis' | 'modern' | 'glass' | 'bento' | 'swiss' | 'clay' | 'orbit';
  /** Compact shape-editor design (encodeDesign). In templateConfig
   * palette it is owner-activated paid design; in the store palette
   * it is the free standard design the manager saves directly. */
  designJson?: string;
  /** Editable website sections (encodeSiteContent): about, services,
   * team/doctors, facilities, gallery, FAQ, contact — for every
   * business type, saved by the org manager in the palette map. */
  siteJson?: string;
  /** POS phase-3 settings (encodePosSettings): invoice editor,
   * VAT/CR numbers, loyalty rates, coupon terms (hashes only),
   * discount limit, UI scale. Public-safe by design; the manager
   * PIN hash never rides here. */
  posJson?: string;
  /** Custom-domain request (encodeDomainRequest): subdomain or the
   * organization's own domain + status. Serving it needs the future
   * hostname-routing server; the request itself needs no rules. */
  domainJson?: string;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  status: 'active' | 'suspended';
  businessType: string;
  createdAt: string;
  managerId: string;
  currency: string;
  defaultDeliveryFee: number;
  taxPercent: number;
  /** Plan + manual limit overrides, set by platform owner only.
   * Persisting needs prepared rules published (org shape). */
  planId?: 'starter' | 'business' | 'professional' | 'enterprise';
  productLimit?: number | null;
  branchLimit?: number | null;
  employeeLimit?: number | null;
  /** Subscription lifecycle, set by platform owner only. Absent on
   * legacy orgs (never locked) and derived as a 15-day trial from
   * createdAt for orgs created after the feature until the prepared
   * rules persisting these fields are published. */
  subscriptionKind?: 'trial' | 'paid';
  subscriptionStartsAt?: string | null;
  subscriptionEndsAt?: string | null;
}

export interface StoreTemplateConfig {
  /** Ready-made shape; absent on older activations = classic. */
  layout?: 'classic' | 'royal' | 'pearl' | 'oasis' | 'modern' | 'glass' | 'bento' | 'swiss' | 'clay' | 'orbit';
  palette: StoreThemePalette;
  font: 'plex' | 'serif' | 'rounded';
  sectionOrder: 'offers-first' | 'featured-first' | 'menu-first';
  cardStyle: 'rounded' | 'sharp' | 'elevated';
}

export interface StoreProfile {
  id: string;
  orgId: string;
  name: string;
  slug: string;
  description: string;
  logoDataUrl: string | null;
  palette: StoreThemePalette;
  suggestedPalettes: StoreThemePalette[];
  activeSuggestionIndex: number;
  moyasarStatus: 'not_configured' | 'deferred' | 'ready';
  moyasarAccountLabel?: string;
  /** Decoded from moyasarAccountLabel within published rules. */
  paymentGateway?: PaymentGatewayConfig | null;
  /** Advanced paid customization, set only by platform-owner activation. */
  templateConfig?: StoreTemplateConfig | null;
  updatedAt: string;
}

export interface Branch {
  id: string;
  orgId: string;
  name: string;
  address: string;
  phone: string;
  workingHours: string;
  status: 'open' | 'closed' | 'inactive';
  supportsPickup: boolean;
  supportsDelivery: boolean;
  deliveryFee: number;
  createdAt: string;
}

export interface Category {
  id: string;
  orgId: string;
  name: string;
  description: string;
  sortOrder: number;
  isVisible: boolean;
  createdAt: string;
}

export interface ProductOptionChoice {
  id: string;
  label: string;
  priceDelta: number;
}

export interface ProductOptionGroup {
  id: string;
  orgId: string;
  name: string;
  required: boolean;
  /**
   * Selection bounds. minSelect >= 1 implies required. maxSelect === 1 is
   * a single-choice (radio) group; maxSelect > 1 is multi-choice;
   * maxSelect <= 0 means no upper limit. Legacy documents without these
   * fields default to min = required ? 1 : 0 and max = 1 on read.
   */
  minSelect: number;
  maxSelect: number;
  choices: ProductOptionChoice[];
}

export interface ProductAddonItem {
  id: string;
  label: string;
  price: number;
}

export interface ProductAddonGroup {
  id: string;
  orgId: string;
  name: string;
  /** Minimum add-ons the customer must pick (legacy default 0). */
  minSelect: number;
  /** Maximum add-ons; <= 0 means no upper limit. */
  maxSelect: number;
  items: ProductAddonItem[];
}

export interface Product {
  id: string;
  orgId: string;
  name: string;
  description: string;
  imageDataUrl: string | null;
  basePrice: number;
  categoryId: string;
  isAvailable: boolean;
  isVisibleInStore: boolean;
  optionGroupIds: string[];
  addonGroupIds: string[];
  createdAt: string;
}

export interface BranchProductOverride {
  id: string;
  orgId: string;
  branchId: string;
  productId: string;
  isAvailable: boolean;
  customPrice: number | null;
  updatedAt: string;
}

export interface Offer {
  id: string;
  orgId: string;
  title: string;
  description: string;
  discountType: OfferDiscountType;
  discountValue: number;
  /** Legacy documents without this field default to 'base_only' on read. */
  discountScope: OfferDiscountScope;
  scopeType: OfferScopeType;
  productIds: string[];
  branchIds: string[]; // empty means all branches
  startDate: string;
  endDate: string;
  isActive: boolean;
  createdAt: string;
}

export interface OfferHistoryEntry {
  id: string;
  orgId: string;
  offerId: string;
  offerTitle: string;
  action: 'created' | 'updated' | 'activated' | 'deactivated' | 'deleted';
  actorName: string;
  timestamp: string;
  details: string;
}

export interface Banner {
  id: string;
  orgId: string;
  title: string;
  description: string;
  imageDataUrl: string | null;
  targetType: BannerTargetType;
  targetId: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  createdAt: string;
}

export interface OrgAccount {
  id: string; // matches Firebase Auth UID when linked/activated
  orgId: string | null; // null for platform_admin and customer
  name: string;
  email: string;
  role: UserRole;
  branchIds: string[];
  permissions: StaffPermissionKey[];
  providerIds: string[];
  isActive: boolean;
  createdAt: string;
}

export interface RoleInvitation {
  id: string;
  organizationId: string;
  organizationName: string;
  invitedEmail: string;
  invitedName: string;
  targetRole: 'organization_manager' | 'employee';
  branchIds: string[];
  permissions: StaffPermissionKey[];
  status: InvitationStatus;
  createdByUid: string;
  createdByName: string;
  acceptedByUid?: string;
  createdAt: string;
  expiresAt: string;
}

export interface OrderSelectedOption {
  groupName: string;
  choiceLabel: string;
  priceDelta: number;
}

export interface OrderSelectedAddon {
  groupName: string;
  itemLabel: string;
  price: number;
}

export interface OrderItem {
  productId: string;
  productName: string;
  quantity: number;
  unitBasePrice: number;
  optionsTotal: number;
  addonsTotal: number;
  discountPerUnit: number;
  lineTotal: number;
  selectedOptions: OrderSelectedOption[];
  selectedAddons: OrderSelectedAddon[];
}

export interface OrderTimelineEntry {
  status: OrderStatus;
  timestamp: string;
  actorName: string;
  actorRole: UserRole;
  note: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  idempotencyKey: string;
  orgId: string;
  storeSlug: string;
  branchId: string;
  branchName: string;
  customerId: string;
  customerUid: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  fulfillmentType: 'pickup' | 'delivery';
  items: OrderItem[];
  subtotal: number;
  discountTotal: number;
  deliveryFee: number;
  grandTotal: number;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: 'cash_on_delivery' | 'moyasar_deferred' | 'moyasar_test' | 'moyasar';
  /** Server-written Moyasar fields; browsers can never set these. */
  paymentProvider?: 'moyasar';
  paymentId?: string;
  paymentMode?: 'test' | 'live';
  paymentAttemptId?: string;
  amountHalalas?: number;
  refundedHalalas?: number;
  refundedAmount?: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
  timeline: OrderTimelineEntry[];
}

export interface CustomerRecord {
  id: string;
  orgId: string;
  uid?: string;
  name: string;
  phone: string;
  lastAddress: string;
  ordersCount: number;
  totalSpent: number;
  lastOrderAt: string;
}

export interface CustomDomainRecord {
  id: string;
  orgId: string;
  domain: string;
  verificationToken: string;
  dnsStatus: 'pending_verification' | 'verified' | 'active_https';
  sslStatus: 'pending' | 'issued';
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  orgId: string | null;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  target: string;
  timestamp: string;
}

export interface PlatformSettings {
  platformName: string;
  supportEmail: string;
  allowPublicStoreDirectory: boolean;
  defaultCurrency: string;
  maintenanceMode: boolean;
  /** Seconds between platform-announcement slides on org home (owner-set). */
  announcementSlideSeconds: number;
  /** Monthly POS cashier add-on fee in SAR (owner-set, default 40). */
  posFeeSarMonthly?: number;
}

export interface UserSession {
  userId: string;
  name: string;
  email: string;
  emailVerified: boolean;
  /** Raw Firebase email_verified flag (not inflated by linked Google). */
  rawEmailVerified?: boolean;
  /** Current sign-in provider from the ID token, e.g. google.com/password. */
  signInProvider?: string | null;
  providerIds: string[];
  role: UserRole;
  orgId: string | null;
  branchIds: string[];
  permissions: StaffPermissionKey[];
}

export interface MetjarDatabaseState {
  platformSettings: PlatformSettings;
  organizations: Organization[];
  stores: StoreProfile[];
  branches: Branch[];
  categories: Category[];
  optionGroups: ProductOptionGroup[];
  addonGroups: ProductAddonGroup[];
  products: Product[];
  branchOverrides: BranchProductOverride[];
  offers: Offer[];
  offerHistory: OfferHistoryEntry[];
  banners: Banner[];
  accounts: OrgAccount[];
  invitations: RoleInvitation[];
  orders: Order[];
  customers: CustomerRecord[];
  domains: CustomDomainRecord[];
  auditLogs: AuditLogEntry[];
}
