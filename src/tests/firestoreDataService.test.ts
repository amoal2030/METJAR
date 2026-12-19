import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Timestamp } from 'firebase/firestore';
import {
  branchToFirestore,
  categoryToFirestore,
  organizationFromFirestore,
  organizationToFirestore,
  productToFirestore,
  storeFromFirestore,
  storeToFirestore,
} from '../services/firestoreDataService';
import type { Branch, Category, Organization, Product, StoreProfile } from '../types/metjar';

const org: Organization = {
  id: 'org_1',
  name: 'مؤسسة تجريبية',
  slug: 'demo',
  status: 'active',
  businessType: 'مطعم',
  createdAt: '2026-12-19T10:00:00.000Z',
  managerId: 'inv_1',
  currency: 'SAR',
  defaultDeliveryFee: 15,
  taxPercent: 15,
};

const store: StoreProfile = {
  id: 'str_1',
  orgId: 'org_1',
  name: 'متجر تجريبي',
  slug: 'demo',
  description: '',
  logoDataUrl: null,
  palette: {
    primary: '#171512',
    secondary: '#C9A227',
    accent: '#C9A227',
    surface: '#FAF7F0',
    acceptedFromLogo: false,
  },
  suggestedPalettes: [],
  activeSuggestionIndex: 0,
  moyasarStatus: 'ready',
  updatedAt: '2026-12-19T10:00:00.000Z',
};

const branch: Branch = {
  id: 'br_1',
  orgId: 'org_1',
  name: 'الفرع الرئيسي',
  address: 'الرياض',
  phone: '0500000000',
  workingHours: '9-23',
  status: 'open',
  supportsPickup: true,
  supportsDelivery: true,
  deliveryFee: 15,
  createdAt: '2026-12-19T10:00:00.000Z',
};

const category: Category = {
  id: 'cat_1',
  orgId: 'org_1',
  name: 'رئيسي',
  description: '',
  sortOrder: 1,
  isVisible: true,
  createdAt: '2026-12-19T10:00:00.000Z',
};

const product: Product = {
  id: 'prd_1',
  orgId: 'org_1',
  name: 'منتج',
  description: '',
  imageDataUrl: null,
  basePrice: 25,
  categoryId: 'cat_1',
  isAvailable: true,
  isVisibleInStore: true,
  optionGroupIds: [],
  addonGroupIds: [],
  createdAt: '2026-12-19T10:00:00.000Z',
};

const keys = (o: Record<string, unknown>) => Object.keys(o).sort();

test('organization serializer matches rules hasOnly key set (create & update)', () => {
  assert.deepEqual(keys(organizationToFirestore(org, 'create')), [
    'businessType', 'createdAt', 'currency', 'defaultDeliveryFee', 'id',
    'managerId', 'name', 'slug', 'status', 'taxPercent',
  ]);
  const update = organizationToFirestore(org, 'update');
  assert.deepEqual(keys(update), [
    'businessType', 'createdAt', 'currency', 'defaultDeliveryFee', 'id',
    'managerId', 'name', 'slug', 'status', 'taxPercent', 'updatedAt',
  ]);
  // createdAt must round-trip as the identical Timestamp on update.
  assert.ok(update.createdAt instanceof Timestamp);
  assert.equal(
    (update.createdAt as Timestamp).toDate().toISOString(),
    org.createdAt
  );
});

test('store serializer coerces moyasar ready -> not_configured (rules reject ready)', () => {
  const data = storeToFirestore(store);
  assert.equal(data.moyasarStatus, 'not_configured');
  assert.deepEqual(keys(data), [
    'activeSuggestionIndex', 'description', 'id', 'logoDataUrl', 'moyasarStatus',
    'name', 'orgId', 'palette', 'slug', 'suggestedPalettes', 'updatedAt',
  ]);
  // Optional label omitted entirely when unset (undefined would break rules shape).
  assert.equal('moyasarAccountLabel' in data, false);
});

test('branch/category/product serializers match rules hasOnly key sets', () => {
  assert.deepEqual(keys(branchToFirestore(branch)), [
    'address', 'createdAt', 'deliveryFee', 'id', 'name', 'orgId', 'phone',
    'status', 'supportsDelivery', 'supportsPickup', 'workingHours',
  ]);
  assert.deepEqual(keys(categoryToFirestore(category)), [
    'createdAt', 'description', 'id', 'isVisible', 'name', 'orgId', 'sortOrder',
  ]);
  assert.deepEqual(keys(productToFirestore(product)), [
    'addonGroupIds', 'basePrice', 'categoryId', 'createdAt', 'description',
    'id', 'imageDataUrl', 'isAvailable', 'isVisibleInStore', 'name',
    'optionGroupIds', 'orgId',
  ]);
});

test('converters normalize Timestamp createdAt and spec palette defaults', () => {
  const converted = organizationFromFirestore('org_1', {
    ...org,
    createdAt: Timestamp.fromDate(new Date(org.createdAt)),
  });
  assert.equal(converted.createdAt, org.createdAt);

  const convertedStore = storeFromFirestore('str_1', 'org_1', {
    name: 'x', slug: 'x', moyasarStatus: 'ready',
  });
  assert.equal(convertedStore.moyasarStatus, 'not_configured');
  assert.equal(convertedStore.palette.primary, '#171512');
  assert.equal(convertedStore.palette.secondary, '#8A6508');
  assert.equal(convertedStore.palette.accent, '#C9A227');
  assert.equal(convertedStore.palette.surface, '#FAF7F0');
});

test('organization creation writes org+store before the manager invitation', () => {
  const ctx = fs.readFileSync(
    path.resolve(process.cwd(), 'src/contexts/PlatformContext.tsx'),
    'utf8'
  );
  const createIdx = ctx.indexOf('await createOrganizationWithStore(org, store)');
  const inviteIdx = ctx.indexOf('await createFirestoreInvitation({', createIdx);
  assert.ok(createIdx > -1, 'org+store batch write must exist');
  assert.ok(inviteIdx > createIdx, 'invitation must be created after org+store commit');
});
