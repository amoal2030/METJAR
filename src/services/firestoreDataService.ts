import {
  DocumentData,
  Firestore,
  Timestamp,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Branch,
  Category,
  Organization,
  Product,
  StoreProfile,
  StoreThemePalette,
} from '../types/metjar';
import { getFirebaseServices } from './firebaseClient';

/**
 * Firestore is the source of truth for organizations, stores, branches,
 * categories and products. Every serializer below emits exactly the key set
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
    logoDataUrl: typeof d.logoDataUrl === 'string' ? d.logoDataUrl : null,
    palette: asPalette(d.palette),
    suggestedPalettes: Array.isArray(d.suggestedPalettes)
      ? d.suggestedPalettes.map(asPalette)
      : [],
    activeSuggestionIndex: asNumber(d.activeSuggestionIndex),
    moyasarStatus: d.moyasarStatus === 'deferred' ? 'deferred' : 'not_configured',
    moyasarAccountLabel:
      typeof d.moyasarAccountLabel === 'string' ? d.moyasarAccountLabel : undefined,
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
    imageDataUrl: typeof d.imageDataUrl === 'string' ? d.imageDataUrl : null,
    basePrice: asNumber(d.basePrice),
    categoryId: asString(d.categoryId),
    isAvailable: asBool(d.isAvailable, true),
    isVisibleInStore: asBool(d.isVisibleInStore, true),
    optionGroupIds: asStringArray(d.optionGroupIds),
    addonGroupIds: asStringArray(d.addonGroupIds),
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
  if (store.moyasarAccountLabel) data.moyasarAccountLabel = store.moyasarAccountLabel;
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

export function productToFirestore(product: Product): Record<string, unknown> {
  return {
    id: product.id,
    orgId: product.orgId,
    name: product.name,
    description: product.description,
    imageDataUrl: product.imageDataUrl,
    basePrice: product.basePrice,
    categoryId: product.categoryId,
    isAvailable: product.isAvailable,
    isVisibleInStore: product.isVisibleInStore,
    optionGroupIds: product.optionGroupIds.slice(0, 30),
    addonGroupIds: product.addonGroupIds.slice(0, 30),
    createdAt: product.createdAt,
  };
}

// ---------------------------------------------------------------- writes
/**
 * Atomically creates the organization and its first store.
 * The manager invitation must be created AFTER this commits: the invitation
 * rule checks exists(organizations/{id}), which does not see uncommitted
 * writes from the same batch.
 */
export async function createOrganizationWithStore(
  org: Organization,
  store: StoreProfile
): Promise<void> {
  const db = requireDb();
  const batch = writeBatch(db);
  batch.set(doc(db, 'organizations', org.id), organizationToFirestore(org, 'create'));
  batch.set(
    doc(db, 'organizations', org.id, 'stores', store.id),
    storeToFirestore(store)
  );
  await batch.commit();
}

export async function updateOrganizationDoc(org: Organization): Promise<void> {
  const db = requireDb();
  await setDoc(doc(db, 'organizations', org.id), organizationToFirestore(org, 'update'));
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
  await setDoc(
    doc(db, 'organizations', branch.orgId, 'branches', branch.id),
    branchToFirestore(branch)
  );
}

export async function deleteBranchDoc(orgId: string, branchId: string): Promise<void> {
  const db = requireDb();
  await deleteDoc(doc(db, 'organizations', orgId, 'branches', branchId));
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

export async function deleteProductDoc(orgId: string, productId: string): Promise<void> {
  const db = requireDb();
  await deleteDoc(doc(db, 'organizations', orgId, 'products', productId));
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
  sub: 'stores' | 'branches' | 'categories' | 'products',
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
