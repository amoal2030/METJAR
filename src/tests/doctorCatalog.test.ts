import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catalogTerms, resolveBusinessType } from '../services/businessTypes';
import {
  doctorSpecialty,
  mergeDoctors,
  stripSpecialtyMarker,
  withSpecialtyMarker,
} from '../services/doctorCatalog';
import type { Category, Product } from '../types/metjar';

const dept = (id: string, name: string): Category => ({
  id, orgId: 'org1', name, description: '', sortOrder: 1, isVisible: true, createdAt: '',
});
const doctor = (name: string, categoryId: string, description = '', visible = true): Product => ({
  id: `p-${name}`, orgId: 'org1', name, description, imageDataUrl: null, basePrice: 0,
  categoryId, isAvailable: true, isVisibleInStore: visible, optionGroupIds: [],
  addonGroupIds: [], createdAt: '', updatedAt: '',
} as Product);

test('hospital catalog terms are departments and doctors, others keep products', () => {
  const hospital = catalogTerms(resolveBusinessType('مستشفى'));
  assert.equal(hospital.categoriesAr, 'الأقسام');
  assert.equal(hospital.itemsAr, 'الأطباء');
  for (const type of ['مطعم', 'بقالة', 'صيدلية', 'مخبز']) {
    const terms = catalogTerms(resolveBusinessType(type));
    assert.equal(terms.categoriesAr, 'التصنيفات', type);
    assert.equal(terms.itemsAr, 'المنتجات', type);
  }
});

test('specialty marker round-trips and never shows in the bio', () => {
  const stored = withSpecialtyMarker('خبرة عشرين سنة.', 'استشاري باطنية');
  assert.equal(doctorSpecialty(stored), 'استشاري باطنية');
  assert.equal(stripSpecialtyMarker(stored), 'خبرة عشرين سنة.');
  assert.equal(withSpecialtyMarker(stored, ''), 'خبرة عشرين سنة.');
});

test('doctors merge from catalog and site content without duplication', () => {
  const categories = [dept('d1', 'الباطنية'), dept('d2', 'الأطفال')];
  const products = [
    doctor('د. سارة', 'd1', withSpecialtyMarker('نبذة سارة', 'استشاري باطنية')),
    doctor('د. خالد', 'd2'),
    doctor('د. مخفي', 'd1', '', false),
  ];
  const siteTeam = [
    { name: 'د. سارة', role: 'قديم', department: 'الباطنية', bio: 'قديمة', imageUrl: '' },
    { name: 'د. منى', role: 'أسنان', department: 'الأسنان', bio: '', imageUrl: '' },
  ];
  const merged = mergeDoctors(products, categories, siteTeam);
  assert.deepEqual(merged.map((m) => m.name), ['د. سارة', 'د. خالد', 'د. منى']);
  assert.equal(merged[0].role, 'استشاري باطنية');
  assert.equal(merged[0].department, 'الباطنية');
  assert.equal(merged[0].bio, 'نبذة سارة');
  assert.equal(merged[1].department, 'الأطفال');
});
