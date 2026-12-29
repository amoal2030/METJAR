import {
  DocumentData,
  DocumentSnapshot,
  Firestore,
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AuditLogEntry,
  Banner,
  BannerTargetType,
  Branch,
  BranchProductOverride,
  Category,
  CustomDomainRecord,
  CustomerRecord,
  InvitationStatus,
  Offer,
  OfferHistoryEntry,
  Order,
  OrderStatus,
  OrgAccount,
  Organization,
  PlatformSettings,
  PaymentStatus,
  RoleInvitation,
  StaffPermissionKey,
  UserRole,
  Product,
  ProductAddonGroup,
  ProductAddonItem,
  ProductOptionChoice,
  ProductOptionGroup,
  StoreProfile,
  StoreThemePalette,
} from '../types/metjar';
import { getFirebaseServices } from './firebaseClient';
import { firebaseErrorCode, mapFirebaseErrorToArabic, tagErrorStage } from './firebaseErrors';
import { normalizeAnnouncementSlideSeconds } from './platformAnnouncements';
import { isValidOrderTransition } from './orderStatus';
import {
  decodePaymentGateway,
  encodePaymentGateway,
  notesWithPaymentMarker,
  paymentMarkerFromNotes,
} from './paymentGateway';
import { addonGroupBounds, optionGroupBounds } from './pricingEngine';
import { purchaseTotal, type Purchase, type PurchaseLine, type Supplier } from './posPhase2';
import { assertImageDataUrlFits, isSafeImageUrl } from '../utils/imageCompression';
import {
  activatedTemplateConfigForRules,
  isValidTemplateCustomConfig,
} from './storeTemplates';

export { allowedOrderTransitions, isValidOrderTransition } from './orderStatus';

/**
 * Firestore is the source of truth for organizations, stores, branches,
 * categories, products, option groups, add-on groups, branch overrides,
 * offers and banners. Every serializer below emits exactly the key set
 * allowed by firestore.rules (hasOnly) — do not add fields here without
 * updating the rules and their tests in the same change.
 *
 * Contract notes (verified against firestore.rules, 2026-12-19):
 * - `id` IS stored inside each document and must equal the document id.
 * - organizations.createdAt must be request.time on create (serverTimestamp)
 *   and unchanged on update; updatedAt must be request.time on update.
 * - stores/branches/categories/products use ISO-string createdAt/updatedAt.
 * - moyasarStatus only accepts 'not_configured' | 'deferred' in rules;
 *   the legacy app-level 'ready' is coerced to 'deferred' on write/read.
 *   Real payments are intentionally not implemented.
 */

function requireDb(): Firestore {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('إعدادات Firebase غير مكتملة؛ لا يمكن الحفظ دون قاعدة بيانات حقيقية.');
  }
  return services.db;
}

type Raw = Record<string, unknown>;

const asString = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const asNumber = (v: unknown, fallback = 0): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;
const asBool = (v: unknown, fallback = false): boolean => (typeof v === 'boolean' ? v : fallback);
const asStringArray = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

export function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && 'toDate' in value) {
    const d = (value as { toDate: () => Date }).toDate();
    return d.toISOString();
  }
  return new Date(0).toISOString();
}

const DEFAULT_PALETTE: StoreThemePalette = {
  primary: '#171512',
  secondary: '#8A6508',
  accent: '#C9A227',
  surface: '#FAF7F0',
  acceptedFromLogo: false,
};

function asPalette(v: unknown): StoreThemePalette {
  if (!v || typeof v !== 'object') return { ...DEFAULT_PALETTE };
  const p = v as Raw;
  return {
    primary: asString(p.primary, DEFAULT_PALETTE.primary),
    secondary: asString(p.secondary, DEFAULT_PALETTE.secondary),
    accent: asString(p.accent, DEFAULT_PALETTE.accent),
    surface: asString(p.surface, DEFAULT_PALETTE.surface),
    acceptedFromLogo: asBool(p.acceptedFromLogo),
    // Shape/site markers ride inside the palette map; dropping them
    // on read would silently lose the manager's design and website
    // sections on the next save.
    ...(typeof p.templateLayout === 'string'
      ? { templateLayout: p.templateLayout as StoreThemePalette['templateLayout'] }
      : {}),
    ...(typeof p.designJson === 'string' ? { designJson: p.designJson } : {}),
    ...(typeof p.siteJson === 'string' ? { siteJson: p.siteJson } : {}),
    ...(typeof p.posJson === 'string' ? { posJson: p.posJson } : {}),
  };
}

// ---------------------------------------------------------------- converters
export function organizationFromFirestore(id: string, data: DocumentData): Organization {
  const d = data as Raw;
  return {
    id,
    name: asString(d.name),
    slug: asString(d.slug),
    status: d.status === 'suspended' ? 'suspended' : 'active',
    businessType: asString(d.businessType),
    createdAt: timestampToIso(d.createdAt),
    managerId: asString(d.managerId),
    currency: asString(d.currency, 'SAR'),
    defaultDeliveryFee: asNumber(d.defaultDeliveryFee),
    taxPercent: asNumber(d.taxPercent),
    planId: (['starter', 'business', 'professional', 'enterprise'].includes(d.planId as string)
      ? d.planId
      : undefined) as Organization['planId'],
    productLimit: typeof d.productLimit === 'number' ? d.productLimit : undefined,
    branchLimit: typeof d.branchLimit === 'number' ? d.branchLimit : undefined,
    employeeLimit: typeof d.employeeLimit === 'number' ? d.employeeLimit : undefined,
    subscriptionKind:
      d.subscriptionKind === 'trial' || d.subscriptionKind === 'paid'
        ? d.subscriptionKind
        : undefined,
    subscriptionStartsAt: d.subscriptionStartsAt
      ? timestampToIso(d.subscriptionStartsAt)
      : undefined,
    subscriptionEndsAt: d.subscriptionEndsAt
      ? timestampToIso(d.subscriptionEndsAt)
      : undefined,
  };
}

export function storeFromFirestore(id: string, orgId: string, data: DocumentData): StoreProfile {
  const d = data as Raw;
  return {
    id,
    orgId,
    name: asString(d.name),
    slug: asString(d.slug),
    description: asString(d.description),
    logoDataUrl: typeof d.logoDataUrl === 'string' && isSafeImageUrl(d.logoDataUrl) ? d.logoDataUrl : null,
    palette: asPalette(d.palette),
    suggestedPalettes: Array.isArray(d.suggestedPalettes)
      ? d.suggestedPalettes.map(asPalette)
      : [],
    activeSuggestionIndex: asNumber(d.activeSuggestionIndex),
    moyasarStatus: d.moyasarStatus === 'deferred' ? 'deferred' : 'not_configured',
    moyasarAccountLabel:
      typeof d.moyasarAccountLabel === 'string' ? d.moyasarAccountLabel : undefined,
    paymentGateway: decodePaymentGateway(
      typeof d.moyasarAccountLabel === 'string' ? d.moyasarAccountLabel : undefined
    ),
    templateConfig:
      d.templateConfig && typeof d.templateConfig === 'object'
        ? (d.templateConfig as StoreProfile['templateConfig'])
        : null,
    updatedAt: timestampToIso(d.updatedAt),
  };
}

export function branchFromFirestore(id: string, orgId: string, data: DocumentData): Branch {
  const d = data as Raw;
  return {
    id,
    orgId,
    name: asString(d.name),
    address: asString(d.address),
    phone: asString(d.phone),
    workingHours: asString(d.workingHours),
    status: d.status === 'closed' || d.status === 'inactive' ? d.status : 'open',
    supportsPickup: asBool(d.supportsPickup, true),
    supportsDelivery: asBool(d.supportsDelivery),
    deliveryFee: asNumber(d.deliveryFee),
    createdAt: timestampToIso(d.createdAt),
  };
}

export function categoryFromFirestore(id: string, orgId: string, data: DocumentData): Category {
  const d = data as Raw;
  return {
    id,
    orgId,
    name: asString(d.name),
    description: asString(d.description),
    sortOrder: asNumber(d.sortOrder),
    isVisible: asBool(d.isVisible, true),
    createdAt: timestampToIso(d.createdAt),
  };
}

export function productFromFirestore(id: string, orgId: string, data: DocumentData): Product {
  const d = data as Raw;
  return {
    id,
    orgId,
    name: asString(d.name),
    description: asString(d.description),
    imageDataUrl: typeof d.imageDataUrl === 'string' && isSafeImageUrl(d.imageDataUrl) ? d.imageDataUrl : null,
    basePrice: asNumber(d.basePrice),
    categoryId: asString(d.categoryId),
    isAvailable: asBool(d.isAvailable, true),
    isVisibleInStore: asBool(d.isVisibleInStore, true),
    optionGroupIds: asStringArray(d.optionGroupIds),
    addonGroupIds: asStringArray(d.addonGroupIds),
    createdAt: timestampToIso(d.createdAt),
  };
}

const asChoiceArray = (v: unknown): ProductOptionChoice[] =>
  Array.isArray(v)
    ? v
        .filter((x): x is Raw => Boolean(x) && typeof x === 'object')
        .map((c) => ({
          id: asString(c.id),
          label: asString(c.label),
          priceDelta: asNumber(c.priceDelta),
        }))
        .filter((c) => c.id && c.label)
    : [];

const asAddonItemArray = (v: unknown): ProductAddonItem[] =>
  Array.isArray(v)
    ? v
        .filter((x): x is Raw => Boolean(x) && typeof x === 'object')
        .map((i) => ({ id: asString(i.id), label: asString(i.label), price: asNumber(i.price) }))
        .filter((i) => i.id && i.label)
    : [];

const clampSelectBound = (n: number): number => Math.max(0, Math.min(50, Math.floor(n)));

export function optionGroupFromFirestore(
  id: string,
  orgId: string,
  data: DocumentData
): ProductOptionGroup {
  const d = data as Raw;
  const required = asBool(d.required);
  // Legacy documents predate minSelect/maxSelect: a required group was a
  // mandatory single choice, an optional one an optional single choice.
  const bounds = optionGroupBounds({
    required,
    minSelect: typeof d.minSelect === 'number' ? d.minSelect : (undefined as unknown as number),
    maxSelect: typeof d.maxSelect === 'number' ? d.maxSelect : (undefined as unknown as number),
  });
  let minSelect = clampSelectBound(bounds.minSelect);
  const maxSelect = clampSelectBound(bounds.maxSelect);
  if (maxSelect > 0 && minSelect > maxSelect) minSelect = maxSelect;
  return {
    id,
    orgId,
    name: asString(d.name),
    required: required || minSelect > 0,
    minSelect,
    maxSelect,
    choices: asChoiceArray(d.choices),
  };
}

export function addonGroupFromFirestore(
  id: string,
  orgId: string,
  data: DocumentData
): ProductAddonGroup {
  const d = data as Raw;
  // Legacy documents predate minSelect: no minimum was enforced.
  const bounds = addonGroupBounds({
    minSelect: typeof d.minSelect === 'number' ? d.minSelect : (undefined as unknown as number),
    maxSelect: typeof d.maxSelect === 'number' ? d.maxSelect : (undefined as unknown as number),
  });
  let minSelect = clampSelectBound(bounds.minSelect);
  const maxSelect = clampSelectBound(bounds.maxSelect);
  if (maxSelect > 0 && minSelect > maxSelect) minSelect = maxSelect;
  return {
    id,
    orgId,
    name: asString(d.name),
    minSelect,
    maxSelect,
    items: asAddonItemArray(d.items),
  };
}

export function branchOverrideFromFirestore(
  id: string,
  orgId: string,
  data: DocumentData
): BranchProductOverride {
  const d = data as Raw;
  return {
    id,
    orgId,
    branchId: asString(d.branchId),
    productId: asString(d.productId),
    isAvailable: asBool(d.isAvailable, true),
    customPrice:
      typeof d.customPrice === 'number' && Number.isFinite(d.customPrice) ? d.customPrice : null,
    updatedAt: timestampToIso(d.updatedAt),
  };
}

export function offerFromFirestore(id: string, orgId: string, data: DocumentData): Offer {
  const d = data as Raw;
  return {
    id,
    orgId,
    title: asString(d.title),
    description: asString(d.description),
    discountType:
      d.discountType === 'fixed' || d.discountType === 'special_price'
        ? d.discountType
        : 'percentage',
    discountValue: asNumber(d.discountValue),
    // Legacy offers discounted the base price only, implicitly.
    discountScope: d.discountScope === 'base_and_options' ? 'base_and_options' : 'base_only',
    scopeType:
      d.scopeType === 'product' || d.scopeType === 'products_group'
        ? d.scopeType
        : 'all_products',
    productIds: asStringArray(d.productIds),
    branchIds: asStringArray(d.branchIds),
    startDate: asString(d.startDate),
    endDate: asString(d.endDate),
    isActive: asBool(d.isActive),
    createdAt: timestampToIso(d.createdAt),
  };
}

const BANNER_TARGET_TYPES: BannerTargetType[] = ['product', 'category', 'offer', 'branch', 'none'];

export function bannerFromFirestore(id: string, orgId: string, data: DocumentData): Banner {
  const d = data as Raw;
  return {
    id,
    orgId,
    title: asString(d.title),
    description: asString(d.description),
    imageDataUrl: typeof d.imageDataUrl === 'string' && isSafeImageUrl(d.imageDataUrl) ? d.imageDataUrl : null,
    targetType: BANNER_TARGET_TYPES.includes(d.targetType as BannerTargetType)
      ? (d.targetType as BannerTargetType)
      : 'none',
    targetId: asString(d.targetId),
    startDate: asString(d.startDate),
    endDate: asString(d.endDate),
    isActive: asBool(d.isActive),
    createdAt: timestampToIso(d.createdAt),
  };
}

// ---------------------------------------------------------------- serializers
export function organizationToFirestore(
  org: Organization,
  mode: 'create' | 'update'
): Record<string, unknown> {
  const base: Record<string, unknown> = {
    id: org.id,
    name: org.name,
    slug: org.slug,
    status: org.status,
    businessType: org.businessType,
    managerId: org.managerId,
    currency: org.currency,
    defaultDeliveryFee: org.defaultDeliveryFee,
    taxPercent: org.taxPercent,
    // Only sent when set: published rules reject unknown org keys
    // until the prepared plan/limit rules are approved and published.
    ...(org.planId ? { planId: org.planId } : {}),
    ...(org.productLimit !== undefined ? { productLimit: org.productLimit } : {}),
    ...(org.branchLimit !== undefined ? { branchLimit: org.branchLimit } : {}),
    ...(org.employeeLimit !== undefined ? { employeeLimit: org.employeeLimit } : {}),
    ...(org.subscriptionKind !== undefined
      ? { subscriptionKind: org.subscriptionKind }
      : {}),
    ...(org.subscriptionStartsAt !== undefined
      ? {
          subscriptionStartsAt: org.subscriptionStartsAt
            ? Timestamp.fromDate(new Date(org.subscriptionStartsAt))
            : null,
        }
      : {}),
    ...(org.subscriptionEndsAt !== undefined
      ? {
          subscriptionEndsAt: org.subscriptionEndsAt
            ? Timestamp.fromDate(new Date(org.subscriptionEndsAt))
            : null,
        }
      : {}),
  };
  if (mode === 'create') {
    // Rules: incoming().createdAt == request.time
    base.createdAt = serverTimestamp();
  } else {
    // Rules: createdAt unchanged (Timestamp) and updatedAt == request.time
    base.createdAt = Timestamp.fromDate(new Date(org.createdAt));
    base.updatedAt = serverTimestamp();
  }
  return base;
}

export function storeToFirestore(store: StoreProfile): Record<string, unknown> {
  // Rules cap the inline logo at 500k chars; fail in Arabic here rather
  // than as a raw permission-denied (uploads are compressed first).
  assertImageDataUrlFits(store.logoDataUrl, 'logo');
  const data: Record<string, unknown> = {
    id: store.id,
    orgId: store.orgId,
    name: store.name,
    slug: store.slug,
    description: store.description,
    logoDataUrl: store.logoDataUrl,
    palette: store.palette,
    suggestedPalettes: store.suggestedPalettes.slice(0, 10),
    activeSuggestionIndex: store.activeSuggestionIndex,
    // Rules reject 'ready' until a real, server-verified payment flow exists.
    moyasarStatus: store.moyasarStatus === 'deferred' ? 'deferred' : 'not_configured',
    updatedAt: new Date().toISOString(),
  };
  if (store.paymentGateway) {
    data.moyasarStatus = 'deferred';
    data.moyasarAccountLabel = encodePaymentGateway(store.paymentGateway);
  } else if (store.moyasarAccountLabel) data.moyasarAccountLabel = store.moyasarAccountLabel;
  if (store.templateConfig) data.templateConfig = store.templateConfig;
  return data;
}

export function branchToFirestore(branch: Branch): Record<string, unknown> {
  return {
    id: branch.id,
    orgId: branch.orgId,
    name: branch.name,
    address: branch.address,
    phone: branch.phone,
    workingHours: branch.workingHours,
    status: branch.status,
    supportsPickup: branch.supportsPickup,
    supportsDelivery: branch.supportsDelivery,
    deliveryFee: branch.deliveryFee,
    createdAt: branch.createdAt,
  };
}

export function categoryToFirestore(category: Category): Record<string, unknown> {
  return {
    id: category.id,
    orgId: category.orgId,
    name: category.name,
    description: category.description,
    sortOrder: category.sortOrder,
    isVisible: category.isVisible,
    createdAt: category.createdAt,
  };
}

/** Upper bound mirrored in firestore.rules for every catalog price. */
export const MAX_CATALOG_PRICE = 1_000_000;

const roundMoney = (n: number): number => Number(n.toFixed(2));

function validMoney(value: number, label: string, min = 0): number {
  if (!Number.isFinite(value) || value < min || value > MAX_CATALOG_PRICE) {
    throw new Error(`${label} يجب أن يكون رقماً بين ${min} و ${MAX_CATALOG_PRICE}.`);
  }
  return roundMoney(value);
}

function validSelectBounds(
  bounds: { minSelect: number; maxSelect: number },
  itemCount: number,
  label: string
): { minSelect: number; maxSelect: number } {
  const { minSelect, maxSelect } = bounds;
  if (
    !Number.isInteger(minSelect) ||
    !Number.isInteger(maxSelect) ||
    minSelect < 0 ||
    minSelect > 50 ||
    maxSelect < 0 ||
    maxSelect > 50
  ) {
    throw new Error(`حدود الاختيار في "${label}" يجب أن تكون أعداداً صحيحة بين 0 و 50.`);
  }
  if (maxSelect > 0 && minSelect > maxSelect) {
    throw new Error(`الحد الأدنى للاختيار في "${label}" أكبر من الحد الأقصى.`);
  }
  if (minSelect > itemCount) {
    throw new Error(
      `الحد الأدنى للاختيار في "${label}" (${minSelect}) أكبر من عدد العناصر المتاحة (${itemCount}).`
    );
  }
  return bounds;
}

export function productToFirestore(product: Product): Record<string, unknown> {
  assertImageDataUrlFits(product.imageDataUrl, 'product');
  return {
    id: product.id,
    orgId: product.orgId,
    name: product.name,
    description: product.description,
    imageDataUrl: product.imageDataUrl,
    basePrice: validMoney(product.basePrice, 'السعر الأساسي للمنتج'),
    categoryId: product.categoryId,
    isAvailable: product.isAvailable,
    isVisibleInStore: product.isVisibleInStore,
    optionGroupIds: product.optionGroupIds.slice(0, 30),
    addonGroupIds: product.addonGroupIds.slice(0, 30),
    createdAt: product.createdAt,
  };
}

export function optionGroupToFirestore(group: ProductOptionGroup): Record<string, unknown> {
  const name = group.name.trim();
  if (!name) throw new Error('اسم مجموعة الخيارات مطلوب.');
  const choices = group.choices.filter((c) => c.id && c.label.trim());
  if (choices.length === 0 || choices.length > 50) {
    throw new Error(`مجموعة الخيارات "${name}" يجب أن تحتوي على 1 إلى 50 خياراً.`);
  }
  if (new Set(choices.map((c) => c.id)).size !== choices.length) {
    throw new Error(`مجموعة الخيارات "${name}" تحتوي على معرّفات خيارات مكررة.`);
  }
  const bounds = validSelectBounds(optionGroupBounds(group), choices.length, name);
  return {
    id: group.id,
    orgId: group.orgId,
    name,
    // required is derived from the minimum so the two never disagree.
    required: bounds.minSelect > 0,
    minSelect: bounds.minSelect,
    maxSelect: bounds.maxSelect,
    choices: choices.map((c) => ({
      id: c.id,
      label: c.label.trim(),
      // A price delta may be negative (smaller size) within a sane bound.
      priceDelta: validMoney(c.priceDelta, `فرق سعر "${c.label.trim()}"`, -MAX_CATALOG_PRICE),
    })),
  };
}

export function addonGroupToFirestore(group: ProductAddonGroup): Record<string, unknown> {
  const name = group.name.trim();
  if (!name) throw new Error('اسم مجموعة الإضافات مطلوب.');
  const items = group.items.filter((i) => i.id && i.label.trim());
  if (items.length === 0 || items.length > 50) {
    throw new Error(`مجموعة الإضافات "${name}" يجب أن تحتوي على 1 إلى 50 إضافة.`);
  }
  if (new Set(items.map((i) => i.id)).size !== items.length) {
    throw new Error(`مجموعة الإضافات "${name}" تحتوي على معرّفات إضافات مكررة.`);
  }
  const bounds = validSelectBounds(addonGroupBounds(group), items.length, name);
  return {
    id: group.id,
    orgId: group.orgId,
    name,
    minSelect: bounds.minSelect,
    maxSelect: bounds.maxSelect,
    items: items.map((i) => ({
      id: i.id,
      label: i.label.trim(),
      price: validMoney(i.price, `سعر الإضافة "${i.label.trim()}"`),
    })),
  };
}

export function branchOverrideToFirestore(
  override: BranchProductOverride
): Record<string, unknown> {
  if (!override.branchId || !override.productId) {
    throw new Error('تجاوز الفرع يتطلب معرّف فرع ومعرّف منتج.');
  }
  return {
    id: override.id,
    orgId: override.orgId,
    branchId: override.branchId,
    productId: override.productId,
    isAvailable: override.isAvailable,
    customPrice:
      override.customPrice === null
        ? null
        : validMoney(override.customPrice, 'سعر الفرع الخاص'),
    updatedAt: override.updatedAt,
  };
}

export function offerToFirestore(offer: Offer): Record<string, unknown> {
  const title = offer.title.trim();
  if (!title) throw new Error('عنوان العرض مطلوب.');
  if (offer.productIds.length > 200 || offer.branchIds.length > 50) {
    throw new Error('العرض مرتبط بعدد منتجات أو فروع أكبر من الحد المسموح.');
  }
  const discountValue = validMoney(offer.discountValue, 'قيمة الخصم');
  if (offer.discountType === 'percentage' && discountValue > 100) {
    throw new Error('نسبة الخصم لا يمكن أن تتجاوز 100%.');
  }
  return {
    id: offer.id,
    orgId: offer.orgId,
    title,
    description: offer.description,
    discountType: offer.discountType,
    discountValue,
    discountScope: offer.discountScope === 'base_and_options' ? 'base_and_options' : 'base_only',
    scopeType: offer.scopeType,
    productIds: [...offer.productIds],
    branchIds: [...offer.branchIds],
    startDate: offer.startDate,
    endDate: offer.endDate,
    isActive: offer.isActive,
    createdAt: offer.createdAt,
  };
}

/**
 * Exact key set of firestore.rules isValidBanner (hasOnly). The rules cap
 * the inline image at 500k characters, so an oversized upload is rejected
 * here with an Arabic message instead of a raw permission-denied.
 */
export function bannerToFirestore(banner: Banner): Record<string, unknown> {
  const title = banner.title.trim();
  if (!title || title.length > 160) {
    throw new Error('عنوان البنر يجب أن يكون بين حرف واحد و160 حرفاً.');
  }
  const description = banner.description.trim();
  if (description.length > 500) {
    throw new Error('وصف البنر لا يمكن أن يتجاوز 500 حرف.');
  }
  assertImageDataUrlFits(banner.imageDataUrl, 'banner');
  if (!BANNER_TARGET_TYPES.includes(banner.targetType)) {
    throw new Error('نوع وجهة البنر غير صالح.');
  }
  const targetId = banner.targetType === 'none' ? '' : banner.targetId.trim();
  if (banner.targetType !== 'none' && !targetId) {
    throw new Error('اختر وجهة البنر (المنتج أو التصنيف أو العرض أو الفرع) أو اجعلها بدون رابط.');
  }
  if (targetId.length > 128) {
    throw new Error('معرّف وجهة البنر طويل جداً.');
  }
  if (banner.startDate.length > 64 || banner.endDate.length > 64) {
    throw new Error('تواريخ البنر غير صالحة.');
  }
  if (banner.startDate && banner.endDate && banner.startDate > banner.endDate) {
    throw new Error('تاريخ بداية البنر لا يمكن أن يكون بعد تاريخ نهايته.');
  }
  return {
    id: banner.id,
    orgId: banner.orgId,
    title,
    description,
    imageDataUrl: banner.imageDataUrl,
    targetType: banner.targetType,
    targetId,
    startDate: banner.startDate,
    endDate: banner.endDate,
    isActive: banner.isActive,
    createdAt: banner.createdAt,
  };
}

// ---------------------------------------------------------------- slug index
/**
 * Slug index documents make a storefront link resolvable directly
 * (storeSlugs/{slug} -> organization/store ids) without listing every
 * active organization, and enforce slug uniqueness: the rules only allow
 * creating a slug doc, or rewriting it for the SAME organization/store,
 * so a colliding slug fails the whole creation batch instead of silently
 * stealing another store's link.
 */
export function storeSlugIndexToFirestore(store: StoreProfile): Record<string, unknown> {
  return {
    slug: store.slug,
    organizationId: store.orgId,
    storeId: store.id,
    updatedAt: serverTimestamp(),
  };
}

export function organizationSlugIndexToFirestore(
  org: Organization,
  store: StoreProfile
): Record<string, unknown> {
  return {
    slug: org.slug,
    organizationId: org.id,
    storeId: store.id,
    updatedAt: serverTimestamp(),
  };
}

export interface FirestoreWritePlanEntry {
  path: string[];
  data: Record<string, unknown>;
}

/**
 * Every document that must exist for a newly created organization/store to
 * be real and reachable by its slug link. Written in ONE batch: if any
 * write is rejected (e.g. slug already taken), none of them land and the
 * caller must not report success.
 */
export function organizationCreationWrites(
  org: Organization,
  store: StoreProfile
): FirestoreWritePlanEntry[] {
  return [
    { path: ['organizations', org.id], data: organizationToFirestore(org, 'create') },
    {
      path: ['organizations', org.id, 'stores', store.id],
      data: storeToFirestore(store),
    },
    { path: ['storeSlugs', store.slug], data: storeSlugIndexToFirestore(store) },
    {
      path: ['organizationSlugs', org.slug],
      data: organizationSlugIndexToFirestore(org, store),
    },
  ];
}

/**
 * Writes for saving a store profile, keeping the slug index in sync.
 * On a slug change the new index docs are created and the old ones deleted
 * in the same batch as the store/organization update, so the link never
 * points at a stale slug. Saving without a slug change also backfills the
 * index docs for stores created before the index existed.
 */
export function storeProfileSavePlan(
  store: StoreProfile,
  org: Organization | null,
  previousSlug: string,
  orgSlugChanged = false
): { writes: FirestoreWritePlanEntry[]; deletes: string[][] } {
  const writes: FirestoreWritePlanEntry[] = [
    {
      path: ['organizations', store.orgId, 'stores', store.id],
      data: storeToFirestore(store),
    },
    { path: ['storeSlugs', store.slug], data: storeSlugIndexToFirestore(store) },
  ];
  if (org) {
    // The organization document itself is only rewritten when its slug
    // actually changed; the index doc is (re)written on every save so
    // stores created before the index existed get backfilled.
    if (orgSlugChanged) {
      writes.push({
        path: ['organizations', org.id],
        data: organizationToFirestore(org, 'update'),
      });
    }
    writes.push({
      path: ['organizationSlugs', org.slug],
      data: organizationSlugIndexToFirestore(org, store),
    });
  }
  const deletes: string[][] =
    previousSlug && previousSlug !== store.slug
      ? [
          ['storeSlugs', previousSlug],
          ['organizationSlugs', previousSlug],
        ]
      : [];
  return { writes, deletes };
}

async function commitWritePlan(plan: {
  writes: FirestoreWritePlanEntry[];
  deletes?: string[][];
}): Promise<void> {
  const db = requireDb();
  const batch = writeBatch(db);
  for (const entry of plan.writes) {
    batch.set(doc(db, entry.path[0], ...entry.path.slice(1)), entry.data);
  }
  for (const path of plan.deletes ?? []) {
    batch.delete(doc(db, path[0], ...path.slice(1)));
  }
  await batch.commit();
}

// ---------------------------------------------------------------- writes
/**
 * Atomically creates the organization, its first store and both slug
 * index documents. The manager invitation must be created AFTER this
 * commits: the invitation rule checks exists(organizations/{id}), which
 * does not see uncommitted writes from the same batch.
 */
export async function createOrganizationWithStore(
  org: Organization,
  store: StoreProfile
): Promise<void> {
  await commitWritePlan({ writes: organizationCreationWrites(org, store) });
}

/**
 * Saves a store profile (and the organization slug, when it changed)
 * together with the slug index, atomically.
 */
export async function saveStoreProfileDocs(
  store: StoreProfile,
  org: Organization | null,
  previousSlug: string,
  orgSlugChanged = false
): Promise<void> {
  const plan = storeProfileSavePlan(store, org, previousSlug, orgSlugChanged);
  if (plan.deletes.length > 0) {
    // Stores created before the slug index existed have no old index docs
    // to delete; only delete ones that exist and belong to this store, so
    // renaming a legacy store cannot fail on a missing document.
    const db = requireDb();
    const existingDeletes: string[][] = [];
    for (const path of plan.deletes) {
      const snap = await getDoc(doc(db, path[0], ...path.slice(1)));
      if (snap.exists() && asString((snap.data() as Raw).organizationId) === store.orgId) {
        existingDeletes.push(path);
      }
    }
    plan.deletes = existingDeletes;
  }
  await commitWritePlan(plan);
}

export interface ResolvedStorefront {
  org: Organization;
  store: StoreProfile;
  branches: Branch[];
  categories: Category[];
  products: Product[];
  optionGroups: ProductOptionGroup[];
  addonGroups: ProductAddonGroup[];
  branchOverrides: BranchProductOverride[];
  offers: Offer[];
  banners: Banner[];
}

/**
 * Resolves a public storefront slug through the slug index, so a shared
 * link opens even before (or without) the directory subscriptions loading
 * every active organization. Returns null when the slug is unknown or the
 * organization/store documents it points at do not exist.
 */
export async function fetchStorefrontBySlug(
  slug: string
): Promise<ResolvedStorefront | null> {
  const db = requireDb();
  const indexSnap = await getDoc(doc(db, 'storeSlugs', slug));
  if (!indexSnap.exists()) return null;
  const index = indexSnap.data() as Raw;
  const organizationId = asString(index.organizationId);
  const storeId = asString(index.storeId);
  if (!organizationId || !storeId) return null;

  const [orgSnap, storeSnap] = await Promise.all([
    getDoc(doc(db, 'organizations', organizationId)),
    getDoc(doc(db, 'organizations', organizationId, 'stores', storeId)),
  ]);
  if (!orgSnap.exists() || !storeSnap.exists()) return null;

  const [
    branchesSnap,
    categoriesSnap,
    productsSnap,
    optionGroupsSnap,
    addonGroupsSnap,
    branchOverridesSnap,
    offersSnap,
    bannersSnap,
  ] = await Promise.all([
    getDocs(collection(db, 'organizations', organizationId, 'branches')),
    getDocs(collection(db, 'organizations', organizationId, 'categories')),
    getDocs(collection(db, 'organizations', organizationId, 'products')),
    getDocs(collection(db, 'organizations', organizationId, 'optionGroups')),
    getDocs(collection(db, 'organizations', organizationId, 'addonGroups')),
    getDocs(collection(db, 'organizations', organizationId, 'branchOverrides')),
    getDocs(collection(db, 'organizations', organizationId, 'offers')),
    getDocs(collection(db, 'organizations', organizationId, 'banners')),
  ]);

  return {
    org: organizationFromFirestore(orgSnap.id, orgSnap.data()),
    store: storeFromFirestore(storeSnap.id, organizationId, storeSnap.data()),
    branches: branchesSnap.docs.map((d) => branchFromFirestore(d.id, organizationId, d.data())),
    categories: categoriesSnap.docs.map((d) =>
      categoryFromFirestore(d.id, organizationId, d.data())
    ),
    products: productsSnap.docs.map((d) => productFromFirestore(d.id, organizationId, d.data())),
    optionGroups: optionGroupsSnap.docs.map((d) =>
      optionGroupFromFirestore(d.id, organizationId, d.data())
    ),
    addonGroups: addonGroupsSnap.docs.map((d) =>
      addonGroupFromFirestore(d.id, organizationId, d.data())
    ),
    branchOverrides: branchOverridesSnap.docs.map((d) =>
      branchOverrideFromFirestore(d.id, organizationId, d.data())
    ),
    offers: offersSnap.docs.map((d) => offerFromFirestore(d.id, organizationId, d.data())),
    banners: bannersSnap.docs.map((d) => bannerFromFirestore(d.id, organizationId, d.data())),
  };
}

export async function updateOrganizationDoc(org: Organization): Promise<void> {
  const db = requireDb();
  try {
    await setDoc(doc(db, 'organizations', org.id), organizationToFirestore(org, 'update'));
  } catch (error) {
    throw new Error(mapFirebaseErrorToArabic(error,
      'تعذر حفظ بيانات المؤسسة وباقتها وحدودها. إن لم تكن قواعد موقعي الإلكتروني المحدّثة منشورة بعد فالحفظ يعمل بعد اكتمال نشرها.'));
  }
}

export async function saveStoreDoc(store: StoreProfile): Promise<void> {
  const db = requireDb();
  await setDoc(
    doc(db, 'organizations', store.orgId, 'stores', store.id),
    storeToFirestore(store)
  );
}

export async function saveBranchDoc(branch: Branch): Promise<void> {
  const db = requireDb();
  try {
    await setDoc(
      doc(db, 'organizations', branch.orgId, 'branches', branch.id),
      branchToFirestore(branch)
    );
  } catch (error) {
    throw new Error(mapFirebaseErrorToArabic(error, 'تعذر حفظ الفرع. حاول مجدداً.'));
  }
}

/** Deletes for a branch: the branch plus every branchOverride pointing
 * at it, so no orphan override resurrects its prices/availability. */
export function branchDeletePlan(
  orgId: string,
  branchId: string,
  overrideIds: string[]
): { deletes: string[][] } {
  return {
    deletes: [
      ...overrideIds.map((id) => ['organizations', orgId, 'branchOverrides', id]),
      ['organizations', orgId, 'branches', branchId],
    ],
  };
}

export async function deleteBranchDoc(
  orgId: string,
  branchId: string,
  overrideIds: string[] = []
): Promise<void> {
  await commitChunked({ writes: [], ...branchDeletePlan(orgId, branchId, overrideIds) });
}

export async function saveCategoryDoc(category: Category): Promise<void> {
  const db = requireDb();
  await setDoc(
    doc(db, 'organizations', category.orgId, 'categories', category.id),
    categoryToFirestore(category)
  );
}

export async function deleteCategoryDoc(orgId: string, categoryId: string): Promise<void> {
  const db = requireDb();
  await deleteDoc(doc(db, 'organizations', orgId, 'categories', categoryId));
}

export async function saveProductDoc(product: Product): Promise<void> {
  const db = requireDb();
  await setDoc(
    doc(db, 'organizations', product.orgId, 'products', product.id),
    productToFirestore(product)
  );
}

/**
 * POS preflight (محمد 2026-12-29 18:23): cart «شاورما تست مع الجبن
 * 11 + أصابع دجاج عادي (7 قطع) 28 = 39» was denied while the same
 * first line alone and an 11+20+10 cart sold from the same account
 * and branch. Every client-checkable create condition is identical
 * across those carts; the one create input that can differ per
 * product is the product DOCUMENT itself — isValidOrderCreate
 * requires exists(products/{items[0].productId}) with the doc not
 * explicitly hidden/unavailable. A product can sit in the local
 * catalog cache (quota-interrupted import/photo run, partial
 * re-import) while its Firestore doc is missing, so it shows
 * sellable in POS yet order creation alone is denied. Verify every
 * cart product's doc before the sale and re-save any missing one
 * from the catalog copy (org manager / products.manage employee —
 * the same write the products screen makes), so no cached-but-
 * missing product can ever deny a cashier sale again. Verified ids
 * are cached for the session so repeat sales cost no extra reads.
 */
export interface SaleProductDocIo {
  exists: (product: Product) => Promise<boolean>;
  save: (product: Product) => Promise<void>;
}

const verifiedSaleProductDocs = new Set<string>();

export async function ensureSaleProductDocs(
  products: Product[],
  io?: SaleProductDocIo
): Promise<string[]> {
  const access: SaleProductDocIo = io ?? {
    exists: async (product) => {
      const db = requireDb();
      const snap = await getDoc(
        doc(db, 'organizations', product.orgId, 'products', product.id)
      );
      return snap.exists();
    },
    save: saveProductDoc,
  };
  const healed: string[] = [];
  const seen = new Set<string>();
  for (const product of products) {
    const key = `${product.orgId}/${product.id}`;
    if (seen.has(key) || verifiedSaleProductDocs.has(key)) continue;
    seen.add(key);
    let present = false;
    try {
      present = await access.exists(product);
    } catch (error) {
      // Best-effort preflight (محمد 2026-12-29 18:35: every sale
      // failed, even «شاورما تست» 10 alone which sold at 17:11,
      // after this preflight shipped in 0656fd6). A denied/failed
      // product read must NEVER block the sale itself: the order
      // create rules re-check exists(products/{id}) server-side and
      // are the only authority. Log and let the create decide.
      console.error('[METJAR] POS product-doc preflight read failed:', product.id, error);
      continue;
    }
    if (!present) {
      try {
        await access.save(product);
        healed.push(product.id);
      } catch (error) {
        // Same rule for the heal write: if re-saving is denied
        // (legacy product shape, employee without products.manage),
        // the sale still proceeds to order creation, whose denial —
        // if any — carries the create stage + code diagnostic.
        // Throwing here broke EVERY sale whose product read/write
        // was denied, with a message outside the create diagnostic.
        console.error('[METJAR] POS product-doc heal failed:', product.id, error);
        continue;
      }
    }
    verifiedSaleProductDocs.add(key);
  }
  return healed;
}

/**
 * Automatic-photo save: update ONLY the image field with a lightweight
 * source URL. Rewriting the whole product document (and an audit log)
 * for each of ~188 products, with an embedded data URL inside, burned
 * Firestore write/read units and exhausted the daily quota.
 */
export async function updateProductImageDoc(
  orgId: string,
  productId: string,
  imageUrl: string
): Promise<void> {
  const db = requireDb();
  await updateDoc(doc(db, 'organizations', orgId, 'products', productId), {
    imageDataUrl: imageUrl,
  });
}

/** Writes/deletes for a product: remove it from every offer's
 * productIds and delete its branchOverrides, in the same batch(es) as
 * the product delete. Note the rules only let the org manager update
 * offers / delete other branches' overrides, so an employee-initiated
 * delete passes empty cleanup lists (see PlatformContext). */
export function productDeletePlan(
  orgId: string,
  productId: string,
  overrideIds: string[],
  updatedOffers: Offer[]
): { writes: FirestoreWritePlanEntry[]; deletes: string[][] } {
  return {
    writes: updatedOffers.map((o) => ({
      path: ['organizations', orgId, 'offers', o.id],
      data: offerToFirestore(o),
    })),
    deletes: [
      ...overrideIds.map((id) => ['organizations', orgId, 'branchOverrides', id]),
      ['organizations', orgId, 'products', productId],
    ],
  };
}

export async function deleteProductDoc(
  orgId: string,
  productId: string,
  overrideIds: string[] = [],
  updatedOffers: Offer[] = []
): Promise<void> {
  await commitChunked(productDeletePlan(orgId, productId, overrideIds, updatedOffers));
}

/**
 * Delete-every-product plan (manager cleaning a bad import before
 * re-importing): every product doc, its branchOverrides, and offers
 * rewritten without the deleted productIds. Same per-doc permissions
 * as the single-product delete, so no new Firestore rules are needed;
 * commitChunked splits it into batches of at most 450 operations.
 */
export function allProductsDeletePlan(
  orgId: string,
  productIds: string[],
  overrideIds: string[],
  updatedOffers: Offer[]
): { writes: FirestoreWritePlanEntry[]; deletes: string[][] } {
  return {
    writes: updatedOffers.map((o) => ({
      path: ['organizations', orgId, 'offers', o.id],
      data: offerToFirestore(o),
    })),
    deletes: [
      ...overrideIds.map((id) => ['organizations', orgId, 'branchOverrides', id]),
      ...productIds.map((id) => ['organizations', orgId, 'products', id]),
    ],
  };
}

export async function deleteAllProductsDoc(
  orgId: string,
  productIds: string[],
  overrideIds: string[] = [],
  updatedOffers: Offer[] = []
): Promise<void> {
  await commitChunked(allProductsDeletePlan(orgId, productIds, overrideIds, updatedOffers));
}

export interface MenuImportSaveResult {
  savedCategoryIds: string[];
  failedCategoryIds: string[];
  savedProductIds: string[];
  failedProductIds: string[];
  savedOptionGroupIds: string[];
  failedOptionGroupIds: string[];
}

/**
 * Batch-saves a menu import (new categories first, then products) in
 * chunks of at most 400 writes. A failed chunk is counted and reported,
 * never silently claimed as saved; later chunks still run so one bad
 * chunk does not block the rest of the menu. Products whose category
 * failed to save are counted as failed without being written.
 */
export async function saveMenuImportDocs(
  categories: Category[],
  products: Product[],
  optionGroups: ProductOptionGroup[] = []
): Promise<MenuImportSaveResult> {
  const db = requireDb();
  const result: MenuImportSaveResult = {
    savedCategoryIds: [],
    failedCategoryIds: [],
    savedProductIds: [],
    failedProductIds: [],
    savedOptionGroupIds: [],
    failedOptionGroupIds: [],
  };
  const writeChunked = async (
    entries: Array<{ id: string; path: string[]; data: Record<string, unknown> }>,
    saved: string[],
    failed: string[]
  ) => {
    for (let i = 0; i < entries.length; i += 400) {
      const chunk = entries.slice(i, i + 400);
      try {
        const batch = writeBatch(db);
        for (const entry of chunk) {
          batch.set(doc(db, entry.path[0], ...entry.path.slice(1)), entry.data);
        }
        await batch.commit();
        saved.push(...chunk.map((e) => e.id));
      } catch {
        failed.push(...chunk.map((e) => e.id));
      }
    }
  };
  await writeChunked(
    categories.map((c) => ({
      id: c.id,
      path: ['organizations', c.orgId, 'categories', c.id],
      data: categoryToFirestore(c),
    })),
    result.savedCategoryIds,
    result.failedCategoryIds
  );
  await writeChunked(
    optionGroups.map((g) => ({
      id: g.id,
      path: ['organizations', g.orgId, 'optionGroups', g.id],
      data: optionGroupToFirestore(g),
    })),
    result.savedOptionGroupIds,
    result.failedOptionGroupIds
  );
  const failedCategories = new Set(result.failedCategoryIds);
  const failedGroups = new Set(result.failedOptionGroupIds);
  const writable = products.filter(
    (p) => !failedCategories.has(p.categoryId) && !p.optionGroupIds.some((id) => failedGroups.has(id))
  );
  result.failedProductIds.push(
    ...products.filter((p) => !writable.includes(p)).map((p) => p.id)
  );
  await writeChunked(
    writable.map((p) => ({
      id: p.id,
      path: ['organizations', p.orgId, 'products', p.id],
      data: productToFirestore(p),
    })),
    result.savedProductIds,
    result.failedProductIds
  );
  return result;
}

/**
 * Commits writes/deletes in batches of at most 450 operations (the
 * Firestore limit is 500). Chunks commit sequentially; if a later chunk
 * fails, earlier chunks have landed — callers that need all-or-nothing
 * must stay within one chunk, which catalog syncs of realistic size do.
 */
async function commitChunked(plan: {
  writes: FirestoreWritePlanEntry[];
  deletes?: string[][];
}): Promise<void> {
  const db = requireDb();
  const ops: Array<{ path: string[]; data?: Record<string, unknown> }> = [
    ...plan.writes.map((w) => ({ path: w.path, data: w.data })),
    ...(plan.deletes ?? []).map((path) => ({ path })),
  ];
  for (let i = 0; i < ops.length; i += 450) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + 450)) {
      const ref = doc(db, op.path[0], ...op.path.slice(1));
      if (op.data) batch.set(ref, op.data);
      else batch.delete(ref);
    }
    await batch.commit();
  }
}

export async function saveOptionGroupDoc(group: ProductOptionGroup): Promise<void> {
  const db = requireDb();
  await setDoc(
    doc(db, 'organizations', group.orgId, 'optionGroups', group.id),
    optionGroupToFirestore(group)
  );
}

export async function saveAddonGroupDoc(group: ProductAddonGroup): Promise<void> {
  const db = requireDb();
  await setDoc(
    doc(db, 'organizations', group.orgId, 'addonGroups', group.id),
    addonGroupToFirestore(group)
  );
}

/**
 * Deletes an option/add-on group together with the product documents
 * that had its reference removed, in the same batch(es), so no product
 * is left pointing at a deleted group.
 */
export async function deleteOptionGroupDoc(
  orgId: string,
  groupId: string,
  updatedProducts: Product[] = []
): Promise<void> {
  await commitChunked({
    writes: updatedProducts.map((p) => ({
      path: ['organizations', orgId, 'products', p.id],
      data: productToFirestore(p),
    })),
    deletes: [['organizations', orgId, 'optionGroups', groupId]],
  });
}

export async function deleteAddonGroupDoc(
  orgId: string,
  groupId: string,
  updatedProducts: Product[] = []
): Promise<void> {
  await commitChunked({
    writes: updatedProducts.map((p) => ({
      path: ['organizations', orgId, 'products', p.id],
      data: productToFirestore(p),
    })),
    deletes: [['organizations', orgId, 'addonGroups', groupId]],
  });
}

export async function saveBranchOverrideDoc(
  override: BranchProductOverride
): Promise<void> {
  const db = requireDb();
  await setDoc(
    doc(db, 'organizations', override.orgId, 'branchOverrides', override.id),
    branchOverrideToFirestore(override)
  );
}

export async function deleteBranchOverrideDoc(
  orgId: string,
  overrideId: string
): Promise<void> {
  const db = requireDb();
  await deleteDoc(doc(db, 'organizations', orgId, 'branchOverrides', overrideId));
}

/**
 * Saves branch overrides ONE document per request (small concurrency).
 * A single WriteBatch of ~187 overrides is rejected by Firestore rules
 * even when every document is valid: each override rule reads the org,
 * branch and product (get/exists), and a batch/multi-document request
 * allows only 20 such document-access calls in total, so syncing a
 * whole branch in one batch always failed with permission-denied
 * (محمد's screenshot 2026-12-26, after the rules were published).
 * Individual writes stay within the per-request limit.
 */
export async function saveBranchOverrideDocs(
  overrides: BranchProductOverride[]
): Promise<void> {
  const db = requireDb();
  const queue = [...overrides];
  let saved = 0;
  const worker = async () => {
    for (;;) {
      const override = queue.shift();
      if (!override) return;
      await setDoc(
        doc(db, 'organizations', override.orgId, 'branchOverrides', override.id),
        branchOverrideToFirestore(override)
      );
      saved += 1;
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(8, queue.length) }, worker));
  } catch (error) {
    throw new Error(mapFirebaseErrorToArabic(error,
      `تعذر حفظ توفر منتجات الفرع ومزامنتها (حُفظ ${saved} من ${overrides.length}). أعد المحاولة لإكمال الباقي.`));
  }
}

export async function saveOfferDoc(
  offer: Offer,
  historyEntry?: OfferHistoryEntry
): Promise<void> {
  // Offer + its history entry land atomically: the offers history in
  // Firestore can never claim a change that did not save (or miss one).
  await commitChunked({
    writes: [
      {
        path: ['organizations', offer.orgId, 'offers', offer.id],
        data: offerToFirestore(offer),
      },
      ...(historyEntry
        ? [
            {
              path: ['organizations', offer.orgId, 'offerHistory', historyEntry.id],
              data: offerHistoryToFirestore(historyEntry),
            },
          ]
        : []),
    ],
  });
}

export async function deleteOfferDoc(
  orgId: string,
  offerId: string,
  historyEntry?: OfferHistoryEntry
): Promise<void> {
  await commitChunked({
    writes: historyEntry
      ? [
          {
            path: ['organizations', orgId, 'offerHistory', historyEntry.id],
            data: offerHistoryToFirestore(historyEntry),
          },
        ]
      : [],
    deletes: [['organizations', orgId, 'offers', offerId]],
  });
}

export async function saveBannerDoc(banner: Banner): Promise<void> {
  const db = requireDb();
  await setDoc(
    doc(db, 'organizations', banner.orgId, 'banners', banner.id),
    bannerToFirestore(banner)
  );
}

export async function deleteBannerDoc(orgId: string, bannerId: string): Promise<void> {
  const db = requireDb();
  await deleteDoc(doc(db, 'organizations', orgId, 'banners', bannerId));
}

// ------------------------------------------- platform settings / logs / domains
/**
 * These slices used to live only in this browser's localStorage while
 * the UI claimed they were saved. The published rules already allow
 * them in Firestore (platformSettings/global is publicly readable and
 * admin-writable; offerHistory/auditLogs/domains are org subcollections
 * readable by the manager/admin), so they are real Firestore data now —
 * no rules change needed. Serializers emit exactly the rules' hasOnly
 * key sets; server-timestamp fields use serverTimestamp() because the
 * rules require them to equal request.time.
 */
export function normalizePosFeeSar(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 100000 ? Math.round(n) : 40;
}

export function platformSettingsToFirestore(
  settings: PlatformSettings,
  updatedAt: unknown = serverTimestamp()
): Record<string, unknown> {
  const platformName = settings.platformName.trim();
  const supportEmail = settings.supportEmail.trim();
  if (!platformName || platformName.length > 120) {
    throw new Error('اسم المنصة يجب أن يكون بين حرف واحد و120 حرفاً.');
  }
  if (supportEmail.length < 3 || supportEmail.length > 200) {
    throw new Error('بريد الدعم غير صالح.');
  }
  if (!settings.defaultCurrency.trim()) {
    throw new Error('العملة الافتراضية مطلوبة.');
  }
  return {
    platformName,
    supportEmail,
    allowPublicStoreDirectory: settings.allowPublicStoreDirectory,
    defaultCurrency: settings.defaultCurrency.trim(),
    maintenanceMode: settings.maintenanceMode,
    announcementSlideSeconds: normalizeAnnouncementSlideSeconds(settings.announcementSlideSeconds),
    // Prepared rules accept posFeeSarMonthly; until they are published
    // omit the default (40) so other settings saves keep working.
    ...(normalizePosFeeSar(settings.posFeeSarMonthly) !== 40
      ? { posFeeSarMonthly: normalizePosFeeSar(settings.posFeeSarMonthly) }
      : {}),
    updatedAt,
  };
}

export function platformSettingsFromFirestore(
  data: DocumentData
): PlatformSettings {
  const d = data as Raw;
  return {
    // Renamed 2026-12-29: a stored legacy name reads as the new one.
    platformName: ['مِتجار | METJAR', 'مِتجار', 'METJAR'].includes(asString(d.platformName, ''))
      ? 'موقعي الإلكتروني'
      : asString(d.platformName, 'موقعي الإلكتروني'),
    supportEmail: asString(d.supportEmail, 'support@metjar.local'),
    allowPublicStoreDirectory: asBool(d.allowPublicStoreDirectory, true),
    defaultCurrency: asString(d.defaultCurrency, 'SAR'),
    maintenanceMode: asBool(d.maintenanceMode),
    announcementSlideSeconds: normalizeAnnouncementSlideSeconds(d.announcementSlideSeconds),
    posFeeSarMonthly: normalizePosFeeSar(d.posFeeSarMonthly),
  };
}

export async function savePlatformSettingsDoc(
  settings: PlatformSettings
): Promise<void> {
  const db = requireDb();
  await setDoc(doc(db, 'platformSettings', 'global'), platformSettingsToFirestore(settings));
}

/** Public read (rules: get platformSettings/global for anyone). */
export function subscribePlatformSettings(
  onData: (settings: PlatformSettings | null) => void,
  onError: ErrorHandler
): Unsubscribe {
  const db = requireDb();
  return onSnapshot(
    doc(db, 'platformSettings', 'global'),
    (snap) => onData(snap.exists() ? platformSettingsFromFirestore(snap.data()) : null),
    (err) => onError(err)
  );
}

const OFFER_HISTORY_ACTIONS: OfferHistoryEntry['action'][] = [
  'created',
  'updated',
  'activated',
  'deactivated',
  'deleted',
];

export function offerHistoryToFirestore(
  entry: OfferHistoryEntry
): Record<string, unknown> {
  return {
    id: entry.id,
    orgId: entry.orgId,
    offerId: entry.offerId,
    offerTitle: entry.offerTitle.slice(0, 160) || '-',
    action: entry.action,
    actorName: entry.actorName.slice(0, 120) || 'Admin',
    timestamp: entry.timestamp,
    details: entry.details.slice(0, 400),
  };
}

export function offerHistoryFromFirestore(
  id: string,
  orgId: string,
  data: DocumentData
): OfferHistoryEntry {
  const d = data as Raw;
  return {
    id,
    orgId,
    offerId: asString(d.offerId),
    offerTitle: asString(d.offerTitle),
    action: OFFER_HISTORY_ACTIONS.includes(d.action as OfferHistoryEntry['action'])
      ? (d.action as OfferHistoryEntry['action'])
      : 'updated',
    actorName: asString(d.actorName),
    timestamp: timestampToIso(d.timestamp),
    details: asString(d.details),
  };
}

/**
 * Audit entries are create-only in the rules and must carry
 * actorId == request.auth.uid, the actor's real role, and
 * createdAt == request.time. Platform-level entries with no org have
 * no collection to live in and stay on this device (labelled as such).
 */
export function auditLogToFirestore(
  entry: AuditLogEntry,
  createdAt: unknown = serverTimestamp()
): Record<string, unknown> {
  if (!entry.orgId) {
    throw new Error('سجل التدقيق في Firestore يتطلب مؤسسة مرتبطة.');
  }
  return {
    id: entry.id,
    orgId: entry.orgId,
    actorId: entry.actorId,
    actorName: entry.actorName.slice(0, 120) || 'System',
    actorRole: entry.actorRole,
    action: entry.action.slice(0, 120),
    target: entry.target.slice(0, 240),
    createdAt,
  };
}

export function auditLogFromFirestore(
  id: string,
  orgId: string,
  data: DocumentData
): AuditLogEntry {
  const d = data as Raw;
  const role = asString(d.actorRole);
  return {
    id,
    orgId,
    actorId: asString(d.actorId),
    actorName: asString(d.actorName),
    actorRole: (USER_ROLES.includes(role as UserRole) ? role : 'customer') as UserRole,
    action: asString(d.action),
    target: asString(d.target),
    timestamp: timestampToIso(d.createdAt),
  };
}

export async function saveAuditLogDoc(entry: AuditLogEntry): Promise<void> {
  const db = requireDb();
  if (!entry.orgId) throw new Error('سجل التدقيق في Firestore يتطلب مؤسسة مرتبطة.');
  await setDoc(
    doc(db, 'organizations', entry.orgId, 'auditLogs', entry.id),
    auditLogToFirestore(entry)
  );
}

/**
 * A custom-domain record is a REQUEST only: the rules force it to be
 * created pending_verification/pending, and only the platform admin
 * can ever move it forward. It does not reserve the domain and does
 * not serve the store until hosting/DNS are wired in a later stage.
 */
export function domainToFirestore(
  record: CustomDomainRecord,
  createdAt: unknown = serverTimestamp()
): Record<string, unknown> {
  return {
    id: record.id,
    orgId: record.orgId,
    domain: record.domain,
    verificationToken: record.verificationToken,
    dnsStatus: 'pending_verification',
    sslStatus: 'pending',
    createdAt,
  };
}

export function domainFromFirestore(
  id: string,
  orgId: string,
  data: DocumentData
): CustomDomainRecord {
  const d = data as Raw;
  const dns = asString(d.dnsStatus);
  const ssl = asString(d.sslStatus);
  return {
    id,
    orgId,
    domain: asString(d.domain),
    verificationToken: asString(d.verificationToken),
    dnsStatus: (['pending_verification', 'verified', 'active_https'].includes(dns)
      ? dns
      : 'pending_verification') as CustomDomainRecord['dnsStatus'],
    sslStatus: ssl === 'issued' ? 'issued' : 'pending',
    createdAt: timestampToIso(d.createdAt),
  };
}

export async function saveDomainDoc(record: CustomDomainRecord): Promise<void> {
  const db = requireDb();
  await setDoc(
    doc(db, 'organizations', record.orgId, 'domains', record.id),
    domainToFirestore(record)
  );
}

export async function deleteDomainDoc(orgId: string, domainId: string): Promise<void> {
  const db = requireDb();
  await deleteDoc(doc(db, 'organizations', orgId, 'domains', domainId));
}

// ---------------------------------------------------------------- subscriptions
export type Unsubscribe = () => void;
type ErrorHandler = (error: Error) => void;

/**
 * scope 'all' is only permitted for platform admins by the rules;
 * scope 'active' matches the public list rule (status == 'active').
 */
export function subscribeOrganizations(
  scope: 'all' | 'active',
  onData: (orgs: Organization[]) => void,
  onError: ErrorHandler
): Unsubscribe {
  const db = requireDb();
  const ref =
    scope === 'all'
      ? collection(db, 'organizations')
      : query(collection(db, 'organizations'), where('status', '==', 'active'));
  return onSnapshot(
    ref,
    (snap) => onData(snap.docs.map((d) => organizationFromFirestore(d.id, d.data()))),
    (err) => onError(err)
  );
}

export function subscribeOrganization(
  orgId: string,
  onData: (org: Organization | null) => void,
  onError: ErrorHandler
): Unsubscribe {
  const db = requireDb();
  return onSnapshot(
    doc(db, 'organizations', orgId),
    (snap) => onData(snap.exists() ? organizationFromFirestore(snap.id, snap.data()) : null),
    (err) => onError(err)
  );
}

function subscribeSubcollection<T>(
  orgId: string,
  sub:
    | 'stores'
    | 'branches'
    | 'categories'
    | 'products'
    | 'optionGroups'
    | 'addonGroups'
    | 'branchOverrides'
    | 'orders'
    | 'customers'
    | 'offers'
    | 'banners'
    | 'offerHistory'
    | 'auditLogs'
    | 'suppliers'
    | 'purchases'
    | 'domains',
  convert: (id: string, orgId: string, data: DocumentData) => T,
  onData: (items: T[]) => void,
  onError: ErrorHandler
): Unsubscribe {
  const db = requireDb();
  return onSnapshot(
    collection(db, 'organizations', orgId, sub),
    (snap) => onData(snap.docs.map((d) => convert(d.id, orgId, d.data()))),
    (err) => onError(err)
  );
}

export const subscribeStores = (
  orgId: string,
  onData: (items: StoreProfile[]) => void,
  onError: ErrorHandler
) => subscribeSubcollection(orgId, 'stores', storeFromFirestore, onData, onError);

export const subscribeBranches = (
  orgId: string,
  onData: (items: Branch[]) => void,
  onError: ErrorHandler
) => subscribeSubcollection(orgId, 'branches', branchFromFirestore, onData, onError);

export const subscribeCategories = (
  orgId: string,
  onData: (items: Category[]) => void,
  onError: ErrorHandler
) => subscribeSubcollection(orgId, 'categories', categoryFromFirestore, onData, onError);

export const subscribeProducts = (
  orgId: string,
  onData: (items: Product[]) => void,
  onError: ErrorHandler
) => subscribeSubcollection(orgId, 'products', productFromFirestore, onData, onError);

export const subscribeOptionGroups = (
  orgId: string,
  onData: (items: ProductOptionGroup[]) => void,
  onError: ErrorHandler
) => subscribeSubcollection(orgId, 'optionGroups', optionGroupFromFirestore, onData, onError);

export const subscribeAddonGroups = (
  orgId: string,
  onData: (items: ProductAddonGroup[]) => void,
  onError: ErrorHandler
) => subscribeSubcollection(orgId, 'addonGroups', addonGroupFromFirestore, onData, onError);

export const subscribeBranchOverrides = (
  orgId: string,
  onData: (items: BranchProductOverride[]) => void,
  onError: ErrorHandler
) =>
  subscribeSubcollection(orgId, 'branchOverrides', branchOverrideFromFirestore, onData, onError);

export const subscribeOffers = (
  orgId: string,
  onData: (items: Offer[]) => void,
  onError: ErrorHandler
) => subscribeSubcollection(orgId, 'offers', offerFromFirestore, onData, onError);

export const subscribeBanners = (
  orgId: string,
  onData: (items: Banner[]) => void,
  onError: ErrorHandler
) => subscribeSubcollection(orgId, 'banners', bannerFromFirestore, onData, onError);

/** Manager/admin only per rules — subscribe only for those roles. */
export const subscribeOfferHistory = (
  orgId: string,
  onData: (items: OfferHistoryEntry[]) => void,
  onError: ErrorHandler
) => subscribeSubcollection(orgId, 'offerHistory', offerHistoryFromFirestore, onData, onError);

export const subscribeAuditLogs = (
  orgId: string,
  onData: (items: AuditLogEntry[]) => void,
  onError: ErrorHandler
) => subscribeSubcollection(orgId, 'auditLogs', auditLogFromFirestore, onData, onError);

export const subscribeDomains = (
  orgId: string,
  onData: (items: CustomDomainRecord[]) => void,
  onError: ErrorHandler
) => subscribeSubcollection(orgId, 'domains', domainFromFirestore, onData, onError);

export function customerFromFirestore(id: string, orgId: string, data: DocumentData): CustomerRecord {
  const d = data as Raw;
  return {
    id,
    orgId,
    uid: typeof d.uid === 'string' ? d.uid : undefined,
    name: asString(d.name),
    phone: asString(d.phone),
    lastAddress: asString(d.lastAddress),
    ordersCount: asNumber(d.ordersCount),
    totalSpent: asNumber(d.totalSpent),
    lastOrderAt: timestampToIso(d.lastOrderAt),
  };
}

export const subscribeCustomers = (
  orgId: string,
  onData: (items: CustomerRecord[]) => void,
  onError: ErrorHandler
) => subscribeSubcollection(orgId, 'customers', customerFromFirestore, onData, onError);

// ------------------------------------------------- platform-admin oversight
// The platform admin console reads real manager accounts, manager
// invitations and per-organization orders from Firestore. The published
// rules already allow an active platform admin to list users/invitations
// and each organization's orders, while other roles stay tenant-isolated;
// no rules change is needed for these reads.

const USER_ROLES: UserRole[] = ['platform_admin', 'organization_manager', 'employee', 'customer'];
const INVITATION_STATUSES: InvitationStatus[] = ['pending', 'accepted', 'revoked', 'expired'];
const ORDER_STATUSES: OrderStatus[] = [
  'new',
  'confirming',
  'preparing',
  'ready_for_pickup',
  'out_for_delivery',
  'completed',
  'cancelled',
];

export function accountFromFirestore(id: string, data: DocumentData): OrgAccount {
  const d = data as Raw;
  return {
    id,
    orgId: typeof d.organizationId === 'string' ? d.organizationId : null,
    name: asString(d.name),
    email: asString(d.email),
    role: USER_ROLES.includes(d.role as UserRole) ? (d.role as UserRole) : 'customer',
    branchIds: asStringArray(d.branchIds),
    permissions: asStringArray(d.permissions) as StaffPermissionKey[],
    providerIds: asStringArray(d.providerIds),
    isActive: asBool(d.isActive, true),
    createdAt: timestampToIso(d.createdAt),
  };
}

export function invitationFromFirestore(id: string, data: DocumentData): RoleInvitation {
  const d = data as Raw;
  const expiresAt = timestampToIso(d.expiresAt);
  const rawStatus = INVITATION_STATUSES.includes(d.status as InvitationStatus)
    ? (d.status as InvitationStatus)
    : 'pending';
  return {
    id,
    organizationId: asString(d.organizationId),
    organizationName: asString(d.organizationName),
    invitedEmail: asString(d.invitedEmail),
    invitedName: asString(d.invitedName),
    targetRole: d.targetRole === 'employee' ? 'employee' : 'organization_manager',
    branchIds: asStringArray(d.branchIds),
    permissions: asStringArray(d.permissions) as StaffPermissionKey[],
    // A pending invitation past its expiry is shown as expired, matching
    // what the rules enforce on acceptance.
    status:
      rawStatus === 'pending' && expiresAt !== new Date(0).toISOString() && expiresAt < new Date().toISOString()
        ? 'expired'
        : rawStatus,
    createdByUid: asString(d.createdByUid),
    createdByName: asString(d.createdByName),
    acceptedByUid: typeof d.acceptedByUid === 'string' ? d.acceptedByUid : undefined,
    createdAt: timestampToIso(d.createdAt),
    expiresAt,
  };
}

export function orderFromFirestore(id: string, orgId: string, data: DocumentData): Order {
  const d = data as Raw;
  return {
    id,
    orderNumber: asString(d.orderNumber, id),
    idempotencyKey: asString(d.idempotencyKey),
    orgId,
    storeSlug: asString(d.storeSlug),
    branchId: asString(d.branchId),
    branchName: asString(d.branchName),
    customerId: asString(d.customerId),
    customerUid: asString(d.customerUid),
    customerName: asString(d.customerName),
    customerPhone: asString(d.customerPhone),
    customerAddress: asString(d.customerAddress),
    fulfillmentType: d.fulfillmentType === 'delivery' ? 'delivery' : 'pickup',
    items: Array.isArray(d.items) ? (d.items as Order['items']) : [],
    subtotal: asNumber(d.subtotal),
    discountTotal: asNumber(d.discountTotal),
    deliveryFee: asNumber(d.deliveryFee),
    grandTotal: asNumber(d.grandTotal),
    status: ORDER_STATUSES.includes(d.status as OrderStatus) ? (d.status as OrderStatus) : 'new',
    ...(() => {
      const marker = paymentMarkerFromNotes(asString(d.notes));
      return {
        paymentStatus: (marker.status ??
          (['unpaid_cod', 'pending_gateway', 'paid_verified', 'failed', 'refunded', 'partially_refunded'].includes(
            d.paymentStatus as string
          )
            ? d.paymentStatus
            : 'unpaid_cod')) as PaymentStatus,
        paymentMethod: (marker.status
          ? 'moyasar_test'
          : d.paymentMethod === 'moyasar'
            ? 'moyasar'
            : d.paymentMethod === 'moyasar_deferred'
              ? 'moyasar_deferred'
              : 'cash_on_delivery') as Order['paymentMethod'],
        notes: marker.notes,
        paymentProvider: d.paymentProvider === 'moyasar' ? 'moyasar' : undefined,
        paymentId: typeof d.paymentId === 'string' ? d.paymentId : undefined,
        paymentMode: d.paymentMode === 'live' ? 'live' : d.paymentMode === 'test' ? 'test' : undefined,
        paymentAttemptId: typeof d.paymentAttemptId === 'string' ? d.paymentAttemptId : undefined,
        amountHalalas: typeof d.amountHalalas === 'number' ? d.amountHalalas : undefined,
        refundedHalalas: typeof d.refundedHalalas === 'number' ? d.refundedHalalas : undefined,
        refundedAmount: typeof d.refundedAmount === 'number' ? d.refundedAmount : undefined,
      };
    })(),
    // A just-created order arrives in the live snapshot with its
    // serverTimestamp still pending (null), which timestampToIso
    // reads as the epoch — invoices flashed 1/1/1970 during a sale
    // (manual live test 2026-12-29). Fall back to the timeline's
    // own ISO stamp, then to now, never to 1970.
    ...(() => {
      const timeline = Array.isArray(d.timeline) ? (d.timeline as Order['timeline']) : [];
      const epoch = new Date(0).toISOString();
      const created = timestampToIso(d.createdAt);
      const firstStamp = timeline.find(
        (entry) => typeof entry?.timestamp === 'string' && !Number.isNaN(Date.parse(entry.timestamp))
      )?.timestamp;
      const createdAt = created !== epoch ? created : (firstStamp ?? new Date().toISOString());
      const updated = timestampToIso(d.updatedAt);
      return {
        createdAt,
        updatedAt: updated !== epoch ? updated : createdAt,
        timeline,
      };
    })(),
  };
}

export type OrganizationManagerLink =
  | { kind: 'account'; account: OrgAccount }
  | { kind: 'invitation'; invitation: RoleInvitation }
  | { kind: 'invalid_invitation'; invitation: RoleInvitation }
  | { kind: 'none' };

/**
 * A manager invitation addressed to a platform-admin account can never be
 * accepted (acceptRoleInvitation rejects platform admins), so it must never
 * present that account as the organization's manager — not even as
 * "pending activation". Such legacy invitations are surfaced as invalid so
 * the platform owner revokes them and invites a different email.
 */
export function isPlatformAdminInvitation(
  invitation: Pick<RoleInvitation, 'invitedEmail'>,
  platformAdminEmails: Iterable<string>
): boolean {
  const email = invitation.invitedEmail.trim().toLowerCase();
  if (!email) return false;
  for (const adminEmail of platformAdminEmails) {
    if (adminEmail.trim().toLowerCase() === email) return true;
  }
  return false;
}

/**
 * Resolves who manages an organization from real records only:
 * an activated organization_manager account (by managerId, else by
 * organizationId), otherwise the most relevant manager invitation
 * (pending first, then newest), otherwise none. A platform-admin uid in
 * managerId never resolves to a manager account here.
 */
export function resolveOrganizationManager(
  org: Pick<Organization, 'id' | 'managerId'>,
  accounts: OrgAccount[],
  invitations: RoleInvitation[],
  platformAdminEmails: Iterable<string> = []
): OrganizationManagerLink {
  const managers = accounts.filter((a) => a.role === 'organization_manager');
  const byId = managers.find((a) => a.id === org.managerId);
  if (byId) return { kind: 'account', account: byId };
  const byOrg = managers.find((a) => a.orgId === org.id);
  if (byOrg) return { kind: 'account', account: byOrg };
  const adminEmails = [
    ...platformAdminEmails,
    ...accounts.filter((a) => a.role === 'platform_admin').map((a) => a.email),
  ];
  const orgInvites = invitations
    .filter((inv) => inv.organizationId === org.id && inv.targetRole === 'organization_manager')
    .sort((a, b) => {
      const rank = (inv: RoleInvitation) =>
        inv.id === org.managerId ? 0 : inv.status === 'pending' ? 1 : 2;
      return rank(a) - rank(b) || b.createdAt.localeCompare(a.createdAt);
    });
  const validInvite = orgInvites.find((inv) => !isPlatformAdminInvitation(inv, adminEmails));
  if (validInvite) return { kind: 'invitation', invitation: validInvite };
  if (orgInvites.length > 0) {
    return { kind: 'invalid_invitation', invitation: orgInvites[0] };
  }
  return { kind: 'none' };
}

/** Manager/employee accounts only — never customers or platform admins. */
export function subscribePlatformAccounts(
  onData: (items: OrgAccount[]) => void,
  onError: ErrorHandler
): Unsubscribe {
  const db = requireDb();
  return onSnapshot(
    query(collection(db, 'users'), where('role', 'in', ['organization_manager', 'employee'])),
    (snap) => onData(snap.docs.map((d) => accountFromFirestore(d.id, d.data()))),
    (err) => onError(err)
  );
}

export function subscribeManagerInvitations(
  onData: (items: RoleInvitation[]) => void,
  onError: ErrorHandler
): Unsubscribe {
  const db = requireDb();
  return onSnapshot(
    query(collection(db, 'invitations'), where('targetRole', '==', 'organization_manager')),
    (snap) => onData(snap.docs.map((d) => invitationFromFirestore(d.id, d.data()))),
    (err) => onError(err)
  );
}

/**
 * Orders for one organization. Platform admins and the org manager may
 * list the whole collection (firestore.rules). An employee may only list
 * orders of branches they are assigned to (empty branchIds = all
 * branches), and Firestore rejects a list query it cannot prove stays
 * inside the rules, so callers pass the employee's branchIds and the
 * query is constrained with where('branchId', 'in', ...) — chunked at
 * Firestore's 30-value 'in' limit and merged by order id.
 */
export const subscribeOrders = (
  orgId: string,
  onData: (items: Order[]) => void,
  onError: ErrorHandler,
  branchIds?: string[]
): Unsubscribe => {
  const db = requireDb();
  const ordersRef = collection(db, 'organizations', orgId, 'orders');
  if (!branchIds || branchIds.length === 0) {
    return onSnapshot(
      ordersRef,
      (snap) => onData(snap.docs.map((d) => orderFromFirestore(d.id, orgId, d.data()))),
      (err) => onError(err)
    );
  }
  const chunks: string[][] = [];
  for (let i = 0; i < branchIds.length; i += 30) {
    chunks.push(branchIds.slice(i, i + 30));
  }
  const byChunk = new Map<number, Order[]>();
  const unsubs = chunks.map((chunk, index) =>
    onSnapshot(
      query(ordersRef, where('branchId', 'in', chunk)),
      (snap) => {
        byChunk.set(index, snap.docs.map((d) => orderFromFirestore(d.id, orgId, d.data())));
        const merged = new Map<string, Order>();
        byChunk.forEach((items) => items.forEach((o) => merged.set(o.id, o)));
        onData([...merged.values()]);
      },
      (err) => onError(err)
    )
  );
  return () => unsubs.forEach((f) => f());
};

// ------------------------------------------------------------- real orders
/**
 * Real customer orders (2026-12-20). The document id is derived from
 * the customer uid + idempotency key, so a retry (double tap, network
 * retry, refresh mid-submit) targets the same document instead of
 * creating a duplicate order; the order number is derived from that
 * id, never from a local count that collides between customers.
 *
 * Honest limit (no Blaze/Cloud Functions yet): pricing is verified in
 * the browser by verifyAndBuildOrderPricing and firestore.rules
 * enforce totals consistency, an open branch, the branch delivery
 * fee and cash-on-delivery only — but rules cannot re-price every
 * line item against the catalog. Authoritative server re-pricing is
 * required before any electronic payment is enabled.
 */
const sanitizeIdPart = (value: string): string =>
  value.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);

export function orderDocumentId(customerUid: string, idempotencyKey: string): string {
  const uid = sanitizeIdPart(customerUid);
  const key = sanitizeIdPart(idempotencyKey);
  if (!uid || !key) throw new Error('مفتاح إتمام الطلب غير صالح؛ حدّث الصفحة وحاول مجدداً.');
  return `ord_${uid}_${key}`.slice(0, 128);
}

export function orderNumberForDocumentId(documentId: string): string {
  // Two independent FNV-1a passes -> 8 base36 chars; deterministic for
  // retries and practically collision-free across customers.
  const hash = (seed: number): string => {
    let h = seed;
    for (let i = 0; i < documentId.length; i += 1) {
      h ^= documentId.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(36).toUpperCase().padStart(4, '0').slice(-4);
  };
  return `MJ-${hash(0x811c9dc5)}${hash(0x01000193)}`;
}

/** Throws on any totals inconsistency the rules would also reject. */
export function assertOrderTotalsConsistent(
  order: Pick<Order, 'items' | 'subtotal' | 'discountTotal' | 'deliveryFee' | 'grandTotal' | 'fulfillmentType'>
): void {
  const round2 = (n: number) => Math.round(n * 100) / 100;
  if (order.items.length === 0) throw new Error('لا يمكن إرسال طلب فارغ.');
  for (const item of order.items) {
    const expected = round2(
      item.quantity *
        (item.unitBasePrice + item.optionsTotal + item.addonsTotal - item.discountPerUnit)
    );
    if (Math.abs(expected - round2(item.lineTotal)) > 0.01) {
      throw new Error('مجاميع الطلب غير متسقة؛ حدّث السلة وحاول مجدداً.');
    }
  }
  const linesTotal = round2(order.items.reduce((sum, item) => sum + item.lineTotal, 0));
  if (Math.abs(linesTotal - round2(order.subtotal - order.discountTotal)) > 0.01) {
    throw new Error('مجاميع الطلب غير متسقة؛ حدّث السلة وحاول مجدداً.');
  }
  if (order.discountTotal < 0 || order.discountTotal > order.subtotal) {
    throw new Error('خصم الطلب غير صالح.');
  }
  if (order.fulfillmentType === 'pickup' && order.deliveryFee !== 0) {
    throw new Error('طلب الاستلام لا يحمل رسوم توصيل.');
  }
  if (
    Math.abs(
      round2(order.subtotal - order.discountTotal + order.deliveryFee) - round2(order.grandTotal)
    ) > 0.01
  ) {
    throw new Error('إجمالي الطلب غير متسق؛ حدّث السلة وحاول مجدداً.');
  }
}

/**
 * Exact document shape allowed by firestore.rules isValidOrderCreate
 * (hasOnly). createdAt/updatedAt are serverTimestamp() so they equal
 * request.time; the timeline entry keeps its ISO string timestamp.
 */
export function orderToFirestore(
  order: Order,
  timestamps: { createdAt: unknown; updatedAt: unknown } = {
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }
): Record<string, unknown> {
  assertOrderTotalsConsistent(order);
  // Every length firestore.rules isValidOrderCreate caps is capped
  // here, at the single write boundary, so no cart/customer/branch
  // name length can ever make order creation rules-invalid again
  // (محمد 2026-12-29: repeated POS permission-denied at create).
  // Caps mirror the rules exactly: storeSlug 80, branchName 120,
  // customerName 120, customerPhone 32, customerAddress 300,
  // notes 500, items[0].productName 200 (applied to every line).
  const cap = (v: string, max: number, fallback = '') =>
    ((v ?? '').trim().slice(0, max) || fallback);
  return {
    orgId: order.orgId,
    storeSlug: cap(order.storeSlug, 80, order.orgId.slice(0, 80)),
    branchId: order.branchId,
    branchName: cap(order.branchName, 120, 'الفرع'),
    customerId: order.customerId,
    customerUid: order.customerUid,
    customerName: cap(order.customerName, 120, 'العميل'),
    customerPhone: cap(order.customerPhone, 32, '0500000000'),
    customerAddress: (order.customerAddress ?? '').trim().slice(0, 300),
    fulfillmentType: order.fulfillmentType,
    items: order.items.map((item) => ({
      ...item,
      productName: cap(item.productName, 200, 'منتج'),
      selectedOptions: (item.selectedOptions ?? []).map((o) => ({
        ...o,
        groupName: cap(o.groupName, 200),
        choiceLabel: cap(o.choiceLabel, 200),
      })),
      selectedAddons: (item.selectedAddons ?? []).map((a) => ({
        ...a,
        groupName: cap(a.groupName, 200),
        itemLabel: cap(a.itemLabel, 200),
      })),
    })),
    subtotal: order.subtotal,
    discountTotal: order.discountTotal,
    deliveryFee: order.deliveryFee,
    grandTotal: order.grandTotal,
    status: 'new',
    paymentStatus: 'unpaid_cod',
    paymentMethod: 'cash_on_delivery',
    // POS marker sits at the start, so slicing keeps it parseable.
    notes: notesWithPaymentMarker(order.notes, order.paymentStatus).slice(0, 500),
    idempotencyKey: order.idempotencyKey,
    orderNumber: order.orderNumber,
    createdAt: timestamps.createdAt,
    updatedAt: timestamps.updatedAt,
    timeline: order.timeline,
  };
}

/**
 * Writes the order once. If the document already exists for the same
 * customer + idempotency key (a retry), the stored order is returned
 * unchanged instead of duplicating or erroring.
 */
export async function saveCustomerOrder(order: Order): Promise<Order> {
  const db = requireDb();
  const ref = doc(db, 'organizations', order.orgId, 'orders', order.id);
  // Reading a not-yet-created order is DENIED by the rules for an
  // unverified-email manager/employee (and a plain customer): every
  // allow-get branch reads fields of the existing document or needs
  // a verified manager, so getDoc throws permission-denied before
  // the create is ever attempted — the POS sale died here even
  // though the create rule itself allows it (محمد 2026-12-29).
  // A denied pre-read therefore means "not readable yet", not
  // "sale forbidden": fall through to the create, whose own rules
  // check (canPosSell / Google / verified staff) still decides, and
  // the catch below re-reads for the idempotent-retry case.
  let existing: DocumentSnapshot<DocumentData> | null = null;
  try {
    existing = await getDoc(ref);
  } catch (error) {
    if (firebaseErrorCode(error) !== 'permission-denied') {
      throw tagErrorStage(error, 'قراءة الطلب قبل الإنشاء');
    }
  }
  if (existing?.exists()) {
    const stored = orderFromFirestore(existing.id, order.orgId, existing.data());
    if (stored.customerUid === order.customerUid && stored.idempotencyKey === order.idempotencyKey) {
      return stored;
    }
    throw new Error('تعارض في معرف الطلب؛ حدّث الصفحة وحاول مجدداً.');
  }
  try {
    await setDoc(ref, orderToFirestore(order));
  } catch (error) {
    // A concurrent submit of the same key turns our create into an
    // update, which the rules deny for customers; if the stored
    // document is this very order, the submit actually succeeded.
    const raced = await getDoc(ref).catch(() => null);
    if (raced?.exists()) {
      const stored = orderFromFirestore(raced.id, order.orgId, raced.data());
      if (stored.customerUid === order.customerUid && stored.idempotencyKey === order.idempotencyKey) {
        return stored;
      }
    }
    throw tagErrorStage(error, 'إنشاء الطلب');
  }
  // The create was ACCEPTED, so the sale/order exists; a denied or
  // failed read-back must not report it as a failed sale (it would
  // also invite a duplicate retry under a new idempotency key).
  try {
    const saved = await getDoc(ref);
    return saved.exists() ? orderFromFirestore(saved.id, order.orgId, saved.data()) : order;
  } catch (error) {
    console.error('[METJAR] Order read-back after create failed:', error);
    return order;
  }
}

/**
 * Customer contact record for the org, rules-compatible: the document
 * id is the customer uid, a new record starts with zeroed stats, and
 * updates touch contact fields only — ordersCount/totalSpent are
 * never written by the customer (no stat inflation). Best-effort:
 * callers must not fail a placed order if this record cannot save.
 */
export async function upsertCustomerRecordForOrder(order: Order): Promise<void> {
  const db = requireDb();
  const ref = doc(db, 'organizations', order.orgId, 'customers', order.customerUid);
  const nowIso = new Date().toISOString();
  const existing = await getDoc(ref);
  if (!existing.exists()) {
    await setDoc(ref, {
      id: order.customerUid,
      orgId: order.orgId,
      uid: order.customerUid,
      name: order.customerName,
      phone: order.customerPhone,
      lastAddress: order.customerAddress,
      ordersCount: 0,
      totalSpent: 0,
      lastOrderAt: nowIso,
      updatedAt: serverTimestamp(),
    });
    return;
  }
  await updateDoc(ref, {
    name: order.customerName,
    phone: order.customerPhone,
    ...(order.customerAddress ? { lastAddress: order.customerAddress } : {}),
    lastOrderAt: nowIso,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Manager/authorized-employee status change. Only status, timeline
 * and updatedAt are written (the exact keys the rules allow), and the
 * transition itself is validated against the order lifecycle.
 */
export async function updateOrderStatusInFirestore(
  order: Order,
  nextStatus: OrderStatus,
  actor: { name: string; role: UserRole },
  note = ''
): Promise<Order> {
  if (!isValidOrderTransition(order.status, nextStatus, order.fulfillmentType)) {
    throw new Error('انتقال حالة الطلب هذا غير مسموح من الحالة الحالية.');
  }
  const db = requireDb();
  const nowIso = new Date().toISOString();
  const timeline = [
    ...order.timeline,
    { status: nextStatus, timestamp: nowIso, actorName: actor.name, actorRole: actor.role, note: note.trim() },
  ];
  try {
    await updateDoc(doc(db, 'organizations', order.orgId, 'orders', order.id), {
      status: nextStatus,
      timeline,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    // Preserve code + stage: wrapping in a bare Arabic Error lost
    // both, so a denied lifecycle step looked identical to every
    // other Firestore denial (محمد 2026-12-29).
    const wrapped = new Error(
      mapFirebaseErrorToArabic(error, 'تعذر تغيير حالة الطلب. حدّث الصفحة ثم حاول مجدداً.')
    ) as Error & { code?: string; stageAr?: string };
    const code = firebaseErrorCode(error);
    if (code) wrapped.code = code;
    wrapped.stageAr = 'تغيير حالة الطلب';
    throw wrapped;
  }
  return { ...order, status: nextStatus, timeline, updatedAt: nowIso };
}

/**
 * A signed-in customer's own orders in one organization, live. The
 * query is constrained to their uid, which is exactly what the rules
 * allow them to list — never another customer's orders.
 */
export const subscribeCustomerOrders = (
  orgId: string,
  customerUid: string,
  onData: (items: Order[]) => void,
  onError: ErrorHandler
): Unsubscribe => {
  const db = requireDb();
  return onSnapshot(
    query(
      collection(db, 'organizations', orgId, 'orders'),
      where('customerUid', '==', customerUid)
    ),
    (snap) => onData(snap.docs.map((d) => orderFromFirestore(d.id, orgId, d.data()))),
    (err) => onError(err)
  );
};

/** Rules: platform admin may flip isActive on manager/employee accounts only. */
export async function setAccountActiveDoc(accountId: string, isActive: boolean): Promise<void> {
  const db = requireDb();
  await updateDoc(doc(db, 'users', accountId), { isActive, updatedAt: serverTimestamp() });
}

/** Rules: platform admin (or org manager for own employees) revokes pending invites. */
export async function revokeInvitationDoc(invitationId: string): Promise<void> {
  const db = requireDb();
  await updateDoc(doc(db, 'invitations', invitationId), {
    status: 'revoked',
    updatedAt: serverTimestamp(),
  });
}

/** Every role invitation (manager + employee); rules: platform admin lists all. */
export function subscribePlatformInvitations(
  onData: (items: RoleInvitation[]) => void,
  onError: ErrorHandler
): Unsubscribe {
  const db = requireDb();
  return onSnapshot(
    collection(db, 'invitations'),
    (snap) => onData(snap.docs.map((d) => invitationFromFirestore(d.id, d.data()))),
    (err) => onError(err)
  );
}

/**
 * An organization manager's own staff accounts, live. The query is
 * constrained to organizationId == their org, which is exactly what the
 * users list rule allows a manager to prove (isOrgManager of that org);
 * an unconstrained list would be denied. Includes the manager's own
 * account; callers filter by role.
 */
export function subscribeOrgAccounts(
  orgId: string,
  onData: (items: OrgAccount[]) => void,
  onError: ErrorHandler
): Unsubscribe {
  const db = requireDb();
  return onSnapshot(
    query(collection(db, 'users'), where('organizationId', '==', orgId)),
    (snap) =>
      onData(
        snap.docs
          .map((d) => accountFromFirestore(d.id, d.data()))
          .filter((a) => a.role === 'organization_manager' || a.role === 'employee')
      ),
    (err) => onError(err)
  );
}

/**
 * Invitations issued for one organization (employee invitations a manager
 * created, plus their own manager invitation). Same provability pattern
 * as subscribeOrgAccounts: where organizationId == orgId matches the
 * invitations list rule for that org's manager.
 */
export function subscribeOrgInvitations(
  orgId: string,
  onData: (items: RoleInvitation[]) => void,
  onError: ErrorHandler
): Unsubscribe {
  const db = requireDb();
  return onSnapshot(
    query(collection(db, 'invitations'), where('organizationId', '==', orgId)),
    (snap) => onData(snap.docs.map((d) => invitationFromFirestore(d.id, d.data()))),
    (err) => onError(err)
  );
}

export interface StaffAccountUpdates {
  name?: string;
  branchIds?: string[];
  permissions?: StaffPermissionKey[];
  isActive?: boolean;
}

const STAFF_PERMISSION_KEYS: StaffPermissionKey[] = [
  'orders.view',
  'orders.update_status',
  'products.view',
  'products.manage',
  'inventory.manage',
  'reports.view',
  'pos.cashier',
];

/**
 * Partial-update shape for an org manager editing their own employee:
 * name/branchIds/permissions/isActive/updatedAt. Renaming needs the
 * prepared rules in this change to be published (older published rules
 * reserve name to the account owner / platform admin).
 */
export function staffAccountUpdateToFirestore(
  updates: StaffAccountUpdates,
  updatedAt: unknown = serverTimestamp()
): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  if (updates.name !== undefined) {
    const name = updates.name.trim();
    if (!name || name.length > 120) throw new Error('اسم الموظف يجب أن يكون بين حرف واحد و120 حرفاً.');
    data.name = name;
  }
  if (updates.branchIds !== undefined) {
    const branchIds = [...new Set(updates.branchIds.filter((id) => typeof id === 'string' && id))];
    if (branchIds.length > 50) {
      throw new Error('لا يمكن ربط الموظف بأكثر من 50 فرعاً.');
    }
    data.branchIds = branchIds;
  }
  if (updates.permissions !== undefined) {
    const permissions = [...new Set(updates.permissions)];
    if (permissions.some((perm) => !STAFF_PERMISSION_KEYS.includes(perm))) {
      throw new Error('إحدى صلاحيات الموظف غير صالحة.');
    }
    data.permissions = permissions;
  }
  if (updates.isActive !== undefined) {
    if (typeof updates.isActive !== 'boolean') {
      throw new Error('حالة تفعيل الموظف غير صالحة.');
    }
    data.isActive = updates.isActive;
  }
  if (Object.keys(data).length === 0) {
    throw new Error('لا توجد تغييرات لحفظها على حساب الموظف.');
  }
  data.updatedAt = updatedAt;
  return data;
}

/** Writes a manager's staff change to users/{uid}; throws on rejection. */
export async function updateStaffAccountDoc(
  accountId: string,
  updates: StaffAccountUpdates
): Promise<void> {
  const db = requireDb();
  await updateDoc(doc(db, 'users', accountId), staffAccountUpdateToFirestore(updates));
}

/** Detaching an employee from the org: back to a plain customer account. */
export function employeeRemovalToFirestore(
  updatedAt: unknown = serverTimestamp()
): Record<string, unknown> {
  return {
    role: 'customer',
    organizationId: null,
    branchIds: [],
    permissions: [],
    isActive: true,
    updatedAt,
  };
}

/**
 * Removes an employee from their organization permanently: the account
 * loses dashboard access immediately and becomes a customer account.
 * Needs the prepared rules (manager detach action) published.
 */
export async function removeEmployeeDoc(accountId: string): Promise<void> {
  const db = requireDb();
  try {
    await updateDoc(doc(db, 'users', accountId), employeeRemovalToFirestore());
  } catch (error) {
    throw new Error(mapFirebaseErrorToArabic(error,
      'تعذر حذف الموظف من المؤسسة. إن لم تكن قواعد موقعي الإلكتروني المحدّثة منشورة بعد فالحذف يعمل بعد اكتمال نشرها على قاعدة موقعي الإلكتروني فقط.'));
  }
}

export const ORGANIZATION_SUBCOLLECTIONS = [
  'stores', 'branches', 'categories', 'products', 'optionGroups',
  'addonGroups', 'branchOverrides', 'offers', 'offerHistory', 'banners',
  'orders', 'customers', 'domains', 'appointments', 'auditLogs',
] as const;

export interface OrganizationDeleteResult {
  deletedDocuments: number;
  detachedAccounts: number;
  failures: string[];
}

/**
 * Platform-owner permanent organization deletion. Deletes every known
 * subcollection plus invitations/service requests/slug indexes, detaches
 * manager/employee accounts to plain customers, writes a surviving
 * platform audit entry first, and deletes the organization doc last.
 * If any known part fails, the org doc is kept so the owner can retry
 * after publishing the prepared rules. Server-only payment documents
 * (paymentSecrets/paymentAttempts/paymentRefunds) cannot be touched by
 * any browser session and are reported in failures when relevant.
 */
export async function deleteOrganizationCascade(
  orgId: string,
  orgName: string,
  actor: { uid: string; name: string }
): Promise<OrganizationDeleteResult> {
  const db = requireDb();
  const failures: string[] = [];
  let deletedDocuments = 0;
  let detachedAccounts = 0;

  try {
    await setDoc(doc(collection(db, 'platformAuditLogs')), {
      action: 'platform.organization_deleted',
      organizationId: orgId,
      organizationName: orgName,
      actorId: actor.uid,
      actorName: actor.name,
      createdAt: serverTimestamp(),
    });
  } catch {
    failures.push('سجل تدقيق المنصة (يحتاج نشر القواعد المجهزة)');
  }

  const deleteRefs = async (refs: Array<{ ref: unknown }>, label: string) => {
    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(db);
      for (const item of refs.slice(i, i + 400)) {
        batch.delete(item.ref as never);
      }
      try {
        await batch.commit();
        deletedDocuments += Math.min(400, refs.length - i);
      } catch {
        failures.push(label);
        return;
      }
    }
  };

  for (const sub of ORGANIZATION_SUBCOLLECTIONS) {
    try {
      const snap = await getDocs(collection(db, 'organizations', orgId, sub));
      await deleteRefs(snap.docs, sub);
    } catch {
      failures.push(sub);
    }
  }

  const topLevel: Array<[string, string]> = [
    ['invitations', 'organizationId'],
    ['serviceRequests', 'orgId'],
    ['storeSlugs', 'organizationId'],
    ['organizationSlugs', 'organizationId'],
  ];
  for (const [name, field] of topLevel) {
    try {
      const snap = await getDocs(query(collection(db, name), where(field, '==', orgId)));
      await deleteRefs(snap.docs, name);
    } catch {
      failures.push(name);
    }
  }

  try {
    const usersSnap = await getDocs(
      query(collection(db, 'users'), where('organizationId', '==', orgId))
    );
    for (let i = 0; i < usersSnap.docs.length; i += 400) {
      const batch = writeBatch(db);
      for (const userDoc of usersSnap.docs.slice(i, i + 400)) {
        batch.update(userDoc.ref, employeeRemovalToFirestore());
      }
      await batch.commit();
      detachedAccounts += Math.min(400, usersSnap.docs.length - i);
    }
  } catch {
    failures.push('حسابات المدير والموظفين');
  }

  if (failures.length > 0) {
    return { deletedDocuments, detachedAccounts, failures };
  }
  await deleteDoc(doc(db, 'organizations', orgId));
  deletedDocuments += 1;
  return { deletedDocuments, detachedAccounts, failures };
}

/**
 * Customer order/spend stats derived from the organization's live orders
 * instead of the stored ordersCount/totalSpent, which are intentionally
 * kept at zero (the customer who places an order may never write their
 * own stats, so nothing ever increments them). Cancelled orders count
 * for neither figure. An order belongs to a customer by uid (customerUid
 * or customerId); orders with no uid at all fall back to an exact phone
 * match so legacy records still aggregate.
 */
export function computeCustomerStats(
  customers: CustomerRecord[],
  orders: Order[]
): CustomerRecord[] {
  const digits = (phone: string) => phone.replace(/\D/g, '');
  return customers.map((customer) => {
    const uid = customer.uid ?? customer.id;
    const mine = orders.filter((order) => {
      if (order.orgId !== customer.orgId || order.status === 'cancelled') return false;
      if (order.customerUid || order.customerId) {
        return order.customerUid === uid || order.customerId === uid;
      }
      return digits(order.customerPhone) !== '' && digits(order.customerPhone) === digits(customer.phone);
    });
    return {
      ...customer,
      ordersCount: mine.length,
      totalSpent: Number(mine.reduce((sum, order) => sum + order.grandTotal, 0).toFixed(2)),
    };
  });
}

/**
 * Rules: platform admin may rename a manager/employee account (never a
 * platform-admin account). Requires the firestore.rules Action 3 widening
 * that adds 'name' to the affected keys — publish rules with this code.
 */
export async function renameAccountDoc(accountId: string, name: string): Promise<void> {
  const db = requireDb();
  await updateDoc(doc(db, 'users', accountId), { name, updatedAt: serverTimestamp() });
}

export interface OrganizationDetailSummary {
  branches: number;
  openBranches: number;
  products: number;
  visibleProducts: number;
  categories: number;
  visibleCategories: number;
  orders: number;
  customers: number;
  staffAccounts: number;
  managerAccounts: number;
  employeeAccounts: number;
  activeStaff: number;
  pendingInvitations: number;
  branchAvailableProducts: Record<string, number>;
  branchOrders: Record<string, number>;
}

/**
 * Exact counts for the platform-owner organization file, computed only
 * from records already loaded from Firestore — no extra reads. A product
 * counts as available in a branch when it is available and visible and
 * no branch override disables it.
 */
export function summarizeOrganizationDetail(input: {
  orgId: string;
  branches: Branch[];
  products: Product[];
  categories: Category[];
  orders: Order[];
  customers: CustomerRecord[];
  accounts: OrgAccount[];
  invitations: RoleInvitation[];
  branchOverrides: BranchProductOverride[];
}): OrganizationDetailSummary {
  const orgBranches = input.branches.filter((b) => b.orgId === input.orgId);
  const orgProducts = input.products.filter((p) => p.orgId === input.orgId);
  const orgCategories = input.categories.filter((c) => c.orgId === input.orgId);
  const orgOrders = input.orders.filter((o) => o.orgId === input.orgId);
  const staff = input.accounts.filter(
    (a) => a.orgId === input.orgId && a.role !== 'platform_admin' && a.role !== 'customer'
  );
  const orgInvitations = input.invitations.filter((inv) => inv.organizationId === input.orgId);
  const branchAvailableProducts: Record<string, number> = {};
  const branchOrders: Record<string, number> = {};
  for (const branch of orgBranches) {
    branchAvailableProducts[branch.id] = orgProducts.filter((product) => {
      if (!product.isAvailable || !product.isVisibleInStore) return false;
      const override = input.branchOverrides.find(
        (o) => o.orgId === input.orgId && o.branchId === branch.id && o.productId === product.id
      );
      return override ? override.isAvailable : true;
    }).length;
    branchOrders[branch.id] = orgOrders.filter((o) => o.branchId === branch.id).length;
  }
  return {
    branches: orgBranches.length,
    openBranches: orgBranches.filter((b) => b.status === 'open').length,
    products: orgProducts.length,
    visibleProducts: orgProducts.filter((p) => p.isVisibleInStore).length,
    categories: orgCategories.length,
    visibleCategories: orgCategories.filter((c) => c.isVisible).length,
    orders: orgOrders.length,
    customers: input.customers.filter((c) => c.orgId === input.orgId).length,
    staffAccounts: staff.length,
    managerAccounts: staff.filter((a) => a.role === 'organization_manager').length,
    employeeAccounts: staff.filter((a) => a.role === 'employee').length,
    activeStaff: staff.filter((a) => a.isActive).length,
    pendingInvitations: orgInvitations.filter((inv) => inv.status === 'pending').length,
    branchAvailableProducts,
    branchOrders,
  };
}


// --- Organization applications & subscription plans ---
// Approved plan (owner, 2026-12-20): monthly only, no yearly billing,
// prices before VAT if applicable, 15-day free trial for every new
// store, and no POS devices in any plan. Starter 99, Business 249,
// Professional 499 SAR/month, Enterprise custom. Activation is manual
// by the platform admin — no account creation and no payment here.
export type SubscriptionPlanId = 'starter' | 'business' | 'professional' | 'enterprise';
export type OrganizationApplicationStatus = 'pending' | 'reviewing' | 'approved' | 'rejected';
export type ApplicationBusinessType = 'restaurant' | 'cafe' | 'store' | 'other';

export interface SubscriptionPlan {
  id: SubscriptionPlanId;
  /** null = custom price (enterprise). */
  monthlyPriceSar: number | null;
  /** null = by agreement (enterprise). */
  extraBranchFeeSar: number | null;
  nameAr: string;
  nameEn: string;
  taglineAr: string;
  taglineEn: string;
  featuresAr: string[];
  featuresEn: string[];
}

export const SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  {
    id: 'starter', monthlyPriceSar: 99, extraBranchFeeSar: 49,
    nameAr: 'باقة البداية', nameEn: 'Starter Plan',
    taglineAr: 'للمشاريع الناشئة', taglineEn: 'For new projects',
    featuresAr: [
      'متجر إلكتروني متكامل', 'فرع واحد', '500 منتج نشط', 'موظفان',
      'إدارة المنتجات والتصنيفات', 'إدارة الطلبات والعملاء', 'إدارة المخزون',
      'كوبونات وخصومات', 'إعداد التوصيل والاستلام', 'تقارير المبيعات الأساسية',
      'قالب جاهز مع تخصيص أساسي',
    ],
    featuresEn: [
      'Complete online store', 'One branch', '500 active products', 'Two employees',
      'Product & category management', 'Order & customer management', 'Inventory management',
      'Coupons & discounts', 'Delivery & pickup setup', 'Basic sales reports',
      'Ready template with basic customization',
    ],
  },
  {
    id: 'business', monthlyPriceSar: 249, extraBranchFeeSar: 49,
    nameAr: 'باقة الأعمال', nameEn: 'Business Plan',
    taglineAr: 'للمتاجر المتنامية', taglineEn: 'For growing stores',
    featuresAr: [
      'جميع مزايا باقة البداية', '3 فروع', '3,000 منتج نشط', '10 موظفين',
      'مخزون مستقل لكل فرع', 'نقل المخزون بين الفروع', 'المشتريات والموردون',
      'شاشة تجهيز طلبات المطاعم', 'إدارة السائقين والتوصيل', 'الباركود والفواتير',
      'تقارير تشغيلية ومالية متقدمة', 'تخصيص أوسع للمتجر',
    ],
    featuresEn: [
      'All Starter features', '3 branches', '3,000 active products', '10 employees',
      'Independent inventory per branch', 'Inventory transfer between branches',
      'Purchasing & suppliers', 'Restaurant order preparation screen',
      'Driver & delivery management', 'Barcode & invoices',
      'Advanced operational & financial reports', 'Wider store customization',
    ],
  },
  {
    id: 'professional', monthlyPriceSar: 499, extraBranchFeeSar: 39,
    nameAr: 'باقة الاحتراف', nameEn: 'Professional Plan',
    taglineAr: 'للأنشطة الكبيرة', taglineEn: 'For large businesses',
    featuresAr: [
      'جميع مزايا باقة الأعمال', '5 فروع', '10,000 منتج نشط', '25 موظفاً',
      'إدارة متقدمة للمخزون والمستودعات', 'برامج الولاء والنقاط',
      'تقارير الأرباح والتكاليف', 'صلاحيات تفصيلية للموظفين',
      'أدوات تسويقية متقدمة', 'تخصيص أوسع للتصميم', 'أولوية الدعم الفني',
      'تجهيز أساسي للمتجر مشمول',
    ],
    featuresEn: [
      'All Business features', '5 branches', '10,000 active products', '25 employees',
      'Advanced inventory & warehouse management', 'Loyalty & points programs',
      'Profit & cost reports', 'Detailed employee permissions',
      'Advanced marketing tools', 'Wider design customization', 'Priority support',
      'Basic store setup included',
    ],
  },
  {
    id: 'enterprise', monthlyPriceSar: null, extraBranchFeeSar: null,
    nameAr: 'باقة المؤسسات', nameEn: 'Enterprise Plan',
    taglineAr: 'للمؤسسات والسلاسل', taglineEn: 'For enterprises & chains',
    featuresAr: [
      'عدد فروع ومنتجات وموظفين حسب الاتفاق', 'إدارة مركزية متعددة الفروع',
      'تقارير موحدة لجميع الفروع', 'تكاملات API وربط الأنظمة', 'صلاحيات متقدمة',
      'تجهيز موسع للمنصة', 'مدير حساب ودعم مخصص',
    ],
    featuresEn: [
      'Branches, products & employees by agreement', 'Central multi-branch management',
      'Unified reports for all branches', 'API integrations & system linking',
      'Advanced permissions', 'Extended platform setup', 'Account manager & dedicated support',
    ],
  },
];

export const PLAN_TERMS_AR: string[] = [
  'تجربة مجانية 15 يوماً لكل متجر جديد.',
  'الكاشير POS خدمة إضافية مدفوعة: 40 ر.س شهرياً، ليست مشمولة في أي باقة، وتُفعَّل بطلب بعد الدفع. لا تشمل أجهزة كاشير.',
  'الأسعار شهرية وقبل ضريبة القيمة المضافة إن انطبقت.',
  'كل متجر يبدأ فارغاً، وصاحب النشاط يضيف منتجاته.',
  'بيانات كل مؤسسة مستقلة عن غيرها.',
  'خدمات تجهيز المتجر والتصميم وإدخال المنتجات برسوم مستقلة وفق نطاق الخدمة.',
];
export const PLAN_TERMS_EN: string[] = [
  '15-day free trial for every new store.',
  'The POS cashier is a paid add-on: 40 SAR/month, not included in any plan, activated on request after payment. Cashier devices are not included.',
  'Monthly prices, before VAT if applicable.',
  'Every store starts empty; the owner adds their products.',
  'Each organization\'s data is fully independent.',
  'Store setup, design and product-entry services are billed separately by scope.',
];

/** WhatsApp number that receives open-organization requests. */
export const METJAR_WHATSAPP_NUMBER = '966541821068';

export interface OrganizationApplicationInput {
  fullName: string;
  email: string;
  phone: string;
  organizationName: string;
  storeName: string;
  businessType: ApplicationBusinessType;
  city: string;
  planId: SubscriptionPlanId;
  notes: string;
}

export interface OrganizationApplication extends OrganizationApplicationInput {
  id: string;
  status: OrganizationApplicationStatus;
  createdAt: string;
  updatedAt: string;
}

export type ApplicationValidationErrors = Partial<Record<keyof OrganizationApplicationInput, string>>;

export function validateOrganizationApplication(
  input: OrganizationApplicationInput
): ApplicationValidationErrors {
  const errors: ApplicationValidationErrors = {};
  const name = input.fullName.trim();
  if (name.length < 2 || name.length > 120) errors.fullName = 'أدخل الاسم الكامل (حرفان على الأقل).';
  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200)
    errors.email = 'أدخل بريداً إلكترونياً صحيحاً.';
  const phone = input.phone.replace(/[\s-]/g, '');
  if (!/^\+?\d{9,15}$/.test(phone)) errors.phone = 'أدخل رقم جوال صحيحاً (9 أرقام على الأقل).';
  if (input.organizationName.trim().length < 2 || input.organizationName.trim().length > 160)
    errors.organizationName = 'أدخل اسم المؤسسة.';
  if (input.storeName.trim().length < 2 || input.storeName.trim().length > 160)
    errors.storeName = 'أدخل اسم المتجر.';
  if (!['restaurant', 'cafe', 'store', 'other'].includes(input.businessType))
    errors.businessType = 'اختر نوع النشاط.';
  if (input.city.trim().length < 2 || input.city.trim().length > 80)
    errors.city = 'أدخل المدينة.';
  if (!SUBSCRIPTION_PLANS.some((p) => p.id === input.planId))
    errors.planId = 'اختر باقة.';
  if (input.notes.trim().length > 1000) errors.notes = 'الملاحظات طويلة جداً (1000 حرف كحد أقصى).';
  return errors;
}

const BUSINESS_TYPE_AR: Record<ApplicationBusinessType, string> = {
  restaurant: 'مطعم', cafe: 'مقهى', store: 'متجر', other: 'أخرى',
};

/** Display labels for the application's business type (admin review). */
export const APPLICATION_BUSINESS_TYPE_LABELS: Record<
  ApplicationBusinessType,
  { ar: string; en: string }
> = {
  restaurant: { ar: 'مطعم', en: 'Restaurant' },
  cafe: { ar: 'مقهى', en: 'Cafe' },
  store: { ar: 'متجر', en: 'Store' },
  other: { ar: 'أخرى', en: 'Other' },
};

/** Prefilled WhatsApp message + link carrying the application details. */
export function organizationApplicationWhatsAppUrl(input: OrganizationApplicationInput): string {
  const plan = SUBSCRIPTION_PLANS.find((p) => p.id === input.planId);
  const planLabel = plan
    ? `${plan.nameAr}${plan.monthlyPriceSar === null ? ' (سعر مخصص)' : ` (${plan.monthlyPriceSar} ر.س/شهر)`}`
    : input.planId;
  const lines = [
    'السلام عليكم، أرغب في فتح حساب مؤسسة في موقعي الإلكتروني.',
    `الاسم: ${input.fullName.trim()}`,
    `البريد الإلكتروني: ${input.email.trim().toLowerCase()}`,
    `الجوال: ${input.phone.replace(/[\s-]/g, '')}`,
    `اسم المؤسسة: ${input.organizationName.trim()}`,
    `اسم المتجر: ${input.storeName.trim()}`,
    `نوع النشاط: ${BUSINESS_TYPE_AR[input.businessType] ?? input.businessType}`,
    `المدينة: ${input.city.trim()}`,
    `الباقة المختارة: ${planLabel}`,
  ];
  if (input.notes.trim()) lines.push(`ملاحظات: ${input.notes.trim()}`);
  return `https://wa.me/${METJAR_WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join('\n'))}`;
}

/** Exact document shape allowed by firestore.rules hasOnly. */
export function organizationApplicationToFirestore(
  input: OrganizationApplicationInput,
  id: string
): Record<string, unknown> {
  return {
    id,
    fullName: input.fullName.trim(),
    email: input.email.trim().toLowerCase(),
    phone: input.phone.replace(/[\s-]/g, ''),
    organizationName: input.organizationName.trim(),
    storeName: input.storeName.trim(),
    businessType: input.businessType,
    city: input.city.trim(),
    planId: input.planId,
    notes: input.notes.trim(),
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export function organizationApplicationFromFirestore(
  id: string,
  data: DocumentData
): OrganizationApplication {
  return {
    id,
    fullName: asString(data.fullName),
    email: asString(data.email),
    phone: asString(data.phone),
    organizationName: asString(data.organizationName),
    storeName: asString(data.storeName),
    businessType: (['restaurant', 'cafe', 'store', 'other'].includes(data.businessType)
      ? data.businessType
      : 'other') as ApplicationBusinessType,
    city: asString(data.city),
    planId: (SUBSCRIPTION_PLANS.some((p) => p.id === data.planId)
      ? data.planId
      : 'starter') as SubscriptionPlanId,
    notes: asString(data.notes),
    status: (['pending', 'reviewing', 'approved', 'rejected'].includes(data.status)
      ? data.status
      : 'pending') as OrganizationApplicationStatus,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

export async function submitOrganizationApplication(
  input: OrganizationApplicationInput,
  // Stable id chosen by the caller for one form attempt: a duplicate
  // submit targets the same document instead of creating a second
  // application (the form's busy guard is the first line of defence).
  applicationId?: string
): Promise<string> {
  const errors = validateOrganizationApplication(input);
  const first = Object.values(errors)[0];
  if (first) throw new Error(first);
  const db = requireDb();
  const ref = applicationId
    ? doc(db, 'organizationApplications', applicationId)
    : doc(collection(db, 'organizationApplications'));
  await setDoc(ref, organizationApplicationToFirestore(input, ref.id));
  return ref.id;
}

export function subscribeOrganizationApplications(
  onData: (apps: OrganizationApplication[]) => void,
  onError: (error: Error) => void
): () => void {
  const db = requireDb();
  const q = query(collection(db, 'organizationApplications'), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => organizationApplicationFromFirestore(d.id, d.data()))),
    (err) => onError(err instanceof Error ? err : new Error(String(err)))
  );
}

export async function updateOrganizationApplicationStatus(
  id: string,
  status: OrganizationApplicationStatus
): Promise<void> {
  const db = requireDb();
  try {
    await updateDoc(doc(db, 'organizationApplications', id), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    throw new Error(
      mapFirebaseErrorToArabic(error, 'تعذر تحديث حالة طلب فتح المؤسسة. حاول مجدداً.')
    );
  }
}

// ------------------------------------------------ paid service requests
// Prepared rules (serviceRequests) let an org manager create a pending
// request for their own org and the platform admin review/activate it
// after manual payment. No real payment is implemented.

export type ServiceRequestKind =
  | 'extra_branch'
  | 'auto_images'
  | 'premium_template'
  | 'custom_template'
  | 'mobile_app'
  | 'pos_cashier';
export type ServiceRequestStatus = 'pending' | 'approved' | 'rejected' | 'activated' | 'used';

export interface ServiceRequest {
  id: string;
  orgId: string;
  kind: ServiceRequestKind;
  amountSar: number | null;
  details: string;
  status: ServiceRequestStatus;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

function serviceRequestFromFirestore(id: string, data: DocumentData): ServiceRequest {
  const d = data as Raw;
  return {
    id,
    orgId: asString(d.orgId),
    kind: (['extra_branch', 'auto_images', 'premium_template', 'custom_template', 'mobile_app', 'pos_cashier'].includes(
      d.kind as string
    )
      ? d.kind
      : 'premium_template') as ServiceRequestKind,
    amountSar: typeof d.amountSar === 'number' ? d.amountSar : null,
    details: asString(d.details),
    status: (['pending', 'approved', 'rejected', 'activated', 'used'].includes(d.status as string)
      ? d.status
      : 'pending') as ServiceRequestStatus,
    createdByUid: asString(d.createdByUid),
    createdAt: timestampToIso(d.createdAt),
    updatedAt: timestampToIso(d.updatedAt),
  };
}

export async function createServiceRequest(input: {
  orgId: string;
  kind: ServiceRequestKind;
  amountSar: number | null;
  details: string;
  createdByUid: string;
}): Promise<string> {
  const db = requireDb();
  const ref = doc(collection(db, 'serviceRequests'));
  try {
    await setDoc(ref, {
      id: ref.id,
      orgId: input.orgId,
      kind: input.kind,
      amountSar: input.amountSar,
      details: input.details.slice(0, 1000),
      status: 'pending',
      createdByUid: input.createdByUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    throw new Error(
      mapFirebaseErrorToArabic(
        error,
        'تعذر تسجيل الطلب في المنصة. أرسله واتساب لصاحب المنصة وسيُفعَّل بعد الدفع.'
      )
    );
  }
  return ref.id;
}

export function subscribeOrgServiceRequests(
  orgId: string,
  onData: (items: ServiceRequest[]) => void,
  onError: (error: Error) => void
): () => void {
  const db = requireDb();
  const q = query(collection(db, 'serviceRequests'), where('orgId', '==', orgId));
  return onSnapshot(
    q,
    (snap) =>
      onData(
        snap.docs
          .map((d) => serviceRequestFromFirestore(d.id, d.data()))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      ),
    (err) => onError(new Error(mapFirebaseErrorToArabic(err,
      'تعذر تحميل طلبات الخدمات المدفوعة؛ تعمل بعد اكتمال نشر قواعد موقعي الإلكتروني المحدّثة.')))
  );
}

export function subscribeAllServiceRequests(
  onData: (items: ServiceRequest[]) => void,
  onError: (error: Error) => void
): () => void {
  const db = requireDb();
  const q = query(collection(db, 'serviceRequests'), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => serviceRequestFromFirestore(d.id, d.data()))),
    (err) => onError(new Error(mapFirebaseErrorToArabic(err,
      'تعذر تحميل طلبات القوالب والخدمات المدفوعة؛ تعمل بعد اكتمال نشر قواعد موقعي الإلكتروني المحدّثة.')))
  );
}

export async function updateServiceRequestStatus(
  id: string,
  status: ServiceRequestStatus
): Promise<void> {
  const db = requireDb();
  try {
    await updateDoc(doc(db, 'serviceRequests', id), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    throw new Error(mapFirebaseErrorToArabic(error, 'تعذر تحديث حالة الطلب. حاول مجدداً.'));
  }
}

/**
 * Owner activation of a paid template: this is the only moment the
 * template reaches the customer storefront — the palette is applied
 * to the store document, then the request is marked activated. If
 * applying fails, the request stays un-activated (no false success).
 */
export async function activateTemplateRequest(
  request: ServiceRequest,
  store: StoreProfile,
  palette: StoreThemePalette | null,
  templateConfig?: StoreProfile['templateConfig']
): Promise<void> {
  if (palette || templateConfig) {
    await saveStoreDoc({
      ...store,
      // Activating a paid look must not wipe the owner's website
      // sections, which live in the store palette map.
      ...(palette
        ? { palette: { ...palette, ...(store.palette.siteJson ? { siteJson: store.palette.siteJson } : {}), ...(store.palette.posJson ? { posJson: store.palette.posJson } : {}) } }
        : {}),
      // Published rules do not yet allow templateConfig.layout;
      // carry the shape inside palette (owner-only templateConfig)
      // so activation applies shape + colors, not colors only.
      ...(templateConfig !== undefined
        ? {
            templateConfig:
              templateConfig && isValidTemplateCustomConfig(templateConfig)
                ? activatedTemplateConfigForRules(templateConfig)
                : templateConfig,
          }
        : {}),
      updatedAt: new Date().toISOString(),
    });
  }
  await updateServiceRequestStatus(request.id, 'activated');
}

// ------------------------------------------------ appointment requests
// Hospital booking form (محمد 2026-12-26, reference hospital site):
// the request lands in the organization dashboard AND opens the
// branch WhatsApp. Dashboard delivery needs the prepared
// organizations/{orgId}/appointments rules in firestore.rules —
// publishing them needs محمد's explicit approval; until then the
// create is denied, WhatsApp still carries the request, and the UI
// says so honestly instead of claiming a saved booking.

export type AppointmentStatus = 'pending' | 'confirmed' | 'cancelled' | 'completed';

export interface AppointmentRequest {
  id: string;
  orgId: string;
  branchId: string;
  branchName: string;
  name: string;
  email: string;
  phone: string;
  doctor: string;
  date: string;
  time: string;
  message: string;
  status: AppointmentStatus;
  createdAt: string;
  updatedAt: string;
}

function appointmentFromFirestore(
  id: string,
  orgId: string,
  data: DocumentData
): AppointmentRequest {
  const d = data as Raw;
  return {
    id,
    orgId,
    branchId: asString(d.branchId),
    branchName: asString(d.branchName),
    name: asString(d.name),
    email: asString(d.email),
    phone: asString(d.phone),
    doctor: asString(d.doctor),
    date: asString(d.date),
    time: asString(d.time),
    message: asString(d.message),
    status: (['pending', 'confirmed', 'cancelled', 'completed'].includes(d.status as string)
      ? d.status
      : 'pending') as AppointmentStatus,
    createdAt: timestampToIso(d.createdAt),
    updatedAt: timestampToIso(d.updatedAt),
  };
}

export async function createAppointmentRequest(
  input: Omit<AppointmentRequest, 'id' | 'status' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const db = requireDb();
  const ref = doc(collection(db, 'organizations', input.orgId, 'appointments'));
  await setDoc(ref, {
    id: ref.id,
    orgId: input.orgId,
    branchId: input.branchId,
    branchName: input.branchName.slice(0, 120),
    name: input.name.trim().slice(0, 120),
    email: input.email.trim().slice(0, 200),
    phone: input.phone.trim().slice(0, 32),
    doctor: input.doctor.trim().slice(0, 160),
    date: input.date.slice(0, 16),
    time: input.time.slice(0, 16),
    message: input.message.trim().slice(0, 1000),
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export function subscribeOrgAppointments(
  orgId: string,
  onData: (items: AppointmentRequest[]) => void,
  onError: (error: Error) => void
): () => void {
  const db = requireDb();
  const q = collection(db, 'organizations', orgId, 'appointments');
  return onSnapshot(
    q,
    (snap) =>
      onData(
        snap.docs
          .map((d) => appointmentFromFirestore(d.id, orgId, d.data()))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      ),
    (err) =>
      onError(
        new Error(
          mapFirebaseErrorToArabic(
            err,
            'تعذر تحميل طلبات المواعيد؛ تصل اللوحة بعد اكتمال نشر قواعد موقعي الإلكتروني المحدّثة، وتصلك الآن واتساب الفرع.'
          )
        )
      )
  );
}

export async function updateAppointmentStatus(
  orgId: string,
  id: string,
  status: AppointmentStatus
): Promise<void> {
  const db = requireDb();
  try {
    await updateDoc(doc(db, 'organizations', orgId, 'appointments', id), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    throw new Error(mapFirebaseErrorToArabic(error, 'تعذر تحديث حالة الموعد. حاول مجدداً.'));
  }
}

/* ---------------- Suppliers & purchases (POS phase 2) ----------------
 * Private org subcollections (manager or inventory.manage employee).
 * PREPARED rules in firestore.rules — publishing needs محمد's
 * explicit approval for METJAR's database only; until then writes
 * are denied and the UI reports that honestly. Serializers emit
 * exactly the key sets the prepared rules allow. */

export function supplierFromFirestore(id: string, orgId: string, data: DocumentData): Supplier {
  const d = data as Raw;
  return {
    id,
    orgId,
    name: asString(d.name),
    phone: asString(d.phone),
    notes: asString(d.notes),
    createdAt: timestampToIso(d.createdAt),
  };
}

export function supplierToFirestore(supplier: Supplier): Record<string, unknown> {
  return {
    id: supplier.id,
    orgId: supplier.orgId,
    name: supplier.name.trim().slice(0, 120),
    phone: supplier.phone.trim().slice(0, 32),
    notes: supplier.notes.trim().slice(0, 500),
    createdAt: supplier.createdAt,
  };
}

export async function saveSupplierDoc(supplier: Supplier): Promise<void> {
  const db = requireDb();
  await setDoc(
    doc(db, 'organizations', supplier.orgId, 'suppliers', supplier.id),
    supplierToFirestore(supplier)
  );
}

export const subscribeSuppliers = (
  orgId: string,
  onData: (items: Supplier[]) => void,
  onError: ErrorHandler
) => subscribeSubcollection(orgId, 'suppliers', supplierFromFirestore, onData, onError);

export function purchaseFromFirestore(id: string, orgId: string, data: DocumentData): Purchase {
  const d = data as Raw;
  const lines: PurchaseLine[] = (Array.isArray(d.lines) ? d.lines : [])
    .filter((l): l is Raw => Boolean(l) && typeof l === 'object')
    .map((l) => ({
      productId: asString(l.productId),
      productName: asString(l.productName),
      quantity: asNumber(l.quantity),
      unitCost: asNumber(l.unitCost),
    }))
    .filter((l) => l.productId && l.quantity > 0);
  return {
    id,
    orgId,
    supplierId: asString(d.supplierId),
    supplierName: asString(d.supplierName),
    invoiceNumber: asString(d.invoiceNumber),
    date: asString(d.date),
    branchId: asString(d.branchId),
    lines,
    total: asNumber(d.total, purchaseTotal(lines)),
    notes: asString(d.notes),
    createdByName: asString(d.createdByName),
    createdAt: timestampToIso(d.createdAt),
  };
}

export function purchaseToFirestore(purchase: Purchase): Record<string, unknown> {
  const lines = purchase.lines
    .filter((l) => l.productId && l.quantity > 0)
    .slice(0, 100)
    .map((l) => ({
      productId: l.productId,
      productName: l.productName.trim().slice(0, 200),
      quantity: Math.round(l.quantity * 1000) / 1000,
      unitCost: Math.round(Math.max(0, l.unitCost) * 100) / 100,
    }));
  return {
    id: purchase.id,
    orgId: purchase.orgId,
    supplierId: purchase.supplierId,
    supplierName: purchase.supplierName.trim().slice(0, 120),
    invoiceNumber: purchase.invoiceNumber.trim().slice(0, 64),
    date: purchase.date.slice(0, 10),
    branchId: purchase.branchId,
    lines,
    total: purchaseTotal(lines),
    notes: purchase.notes.trim().slice(0, 500),
    createdByName: purchase.createdByName.trim().slice(0, 120),
    createdAt: purchase.createdAt,
  };
}

export async function savePurchaseDoc(purchase: Purchase): Promise<void> {
  const db = requireDb();
  await setDoc(
    doc(db, 'organizations', purchase.orgId, 'purchases', purchase.id),
    purchaseToFirestore(purchase)
  );
}

export const subscribePurchases = (
  orgId: string,
  onData: (items: Purchase[]) => void,
  onError: ErrorHandler
) => subscribeSubcollection(orgId, 'purchases', purchaseFromFirestore, onData, onError);

/* ---------------- POS phase 3: customers, PIN, shift records ----------------
 * Manual customer: the published rules already let the org manager
 * create a customer record; a cashier employee needs the prepared
 * rules widening (pos.cashier) — until محمد approves publishing,
 * the UI reports that honestly. The record id doubles as uid
 * (rules require a valid uid); if that person later orders from
 * the storefront with Google they get their own uid record, and
 * loyalty/credit follow the phone number either way.
 * Manager PIN hash: private `posPrivate/settings` doc (prepared
 * rules: manager writes, org staff read to verify) — never the
 * public store palette. Closed-shift Z records: prepared `shifts`
 * subcollection, saved best-effort so a denial never blocks
 * closing the drawer. */

export function customerToFirestore(customer: CustomerRecord): Record<string, unknown> {
  return {
    id: customer.id,
    orgId: customer.orgId,
    uid: customer.uid ?? customer.id,
    name: customer.name.trim().slice(0, 120),
    phone: customer.phone.trim().slice(0, 32),
    lastAddress: customer.lastAddress.trim().slice(0, 300),
    ordersCount: Math.max(0, Math.floor(customer.ordersCount) || 0),
    totalSpent: Math.max(0, Math.round(customer.totalSpent * 100) / 100 || 0),
    lastOrderAt: customer.lastOrderAt || new Date().toISOString(),
    updatedAt: serverTimestamp(),
  };
}

export async function saveCustomerDoc(customer: CustomerRecord): Promise<void> {
  const db = requireDb();
  await setDoc(
    doc(db, 'organizations', customer.orgId, 'customers', customer.id),
    customerToFirestore(customer)
  );
}

export interface PosPrivateSettings {
  managerPinHash: string;
  updatedAt: string;
}

/** Null when unset OR when the prepared rules are not published yet. */
export async function fetchPosPrivateSettings(
  orgId: string
): Promise<PosPrivateSettings | null> {
  const db = requireDb();
  const snap = await getDoc(doc(db, 'organizations', orgId, 'posPrivate', 'settings'));
  if (!snap.exists()) return null;
  const d = snap.data() as Raw;
  return {
    managerPinHash: asString(d.managerPinHash),
    updatedAt: timestampToIso(d.updatedAt),
  };
}

export async function savePosPrivateSettings(
  orgId: string,
  managerPinHash: string
): Promise<void> {
  const db = requireDb();
  await setDoc(doc(db, 'organizations', orgId, 'posPrivate', 'settings'), {
    id: 'settings',
    orgId,
    managerPinHash: managerPinHash.slice(0, 512),
    updatedAt: new Date().toISOString(),
  });
}

export interface ShiftRecord {
  id: string;
  orgId: string;
  branchId: string;
  cashier: string;
  openedAt: string;
  closedAt: string;
  openingCash: number;
  sales: number;
  cashSales: number;
  cardSales: number;
  returns: number;
  expenses: number;
  expectedCash: number;
  expectedCard: number;
  countedCash: number;
  countedCard: number;
  cashVariance: number;
  cardVariance: number;
  invoiceCount: number;
  expensesJson: string;
}

export function shiftRecordToFirestore(record: ShiftRecord): Record<string, unknown> {
  const money = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
  return {
    id: record.id,
    orgId: record.orgId,
    branchId: record.branchId.slice(0, 128),
    cashier: record.cashier.trim().slice(0, 120),
    openedAt: record.openedAt.slice(0, 64),
    closedAt: record.closedAt.slice(0, 64),
    openingCash: money(record.openingCash),
    sales: money(record.sales),
    cashSales: money(record.cashSales),
    cardSales: money(record.cardSales),
    returns: money(record.returns),
    expenses: money(record.expenses),
    expectedCash: money(record.expectedCash),
    expectedCard: money(record.expectedCard),
    countedCash: money(record.countedCash),
    countedCard: money(record.countedCard),
    cashVariance: money(record.cashVariance),
    cardVariance: money(record.cardVariance),
    invoiceCount: Math.max(0, Math.floor(record.invoiceCount) || 0),
    expensesJson: record.expensesJson.slice(0, 8000),
  };
}

export async function saveShiftRecordDoc(record: ShiftRecord): Promise<void> {
  const db = requireDb();
  await setDoc(
    doc(db, 'organizations', record.orgId, 'shifts', record.id),
    shiftRecordToFirestore(record)
  );
}
