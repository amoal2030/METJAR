import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  POS_FEE_SAR_MONTHLY, posAccess, posRequestDetails, posRequestUrl, posStatusLabelAr,
} from '../services/serviceRequests';
import { PLAN_TERMS_AR, normalizePosFeeSar } from '../services/firestoreDataService';

test('POS is a 40 SAR/month paid add-on, not included in any plan', () => {
  assert.equal(POS_FEE_SAR_MONTHLY, 40);
  assert.ok(PLAN_TERMS_AR.some((t) => t.includes('الكاشير POS خدمة إضافية مدفوعة: 40 ر.س شهرياً')));
  assert.ok(posRequestDetails().includes('40 ر.س شهرياً'));
  const url = decodeURIComponent(posRequestUrl({ orgName: 'مؤسسة', storeName: 'متجر' }));
  assert.ok(url.includes('40 ر.س شهرياً'));
  assert.ok(url.includes('ليست ضمن الباقة'));
  assert.equal(normalizePosFeeSar(undefined), 40);
  assert.equal(normalizePosFeeSar(55), 55);
});

test('POS gate: new org locked until owner activation, existing org grandfathered', () => {
  assert.equal(posAccess('2026-12-28T00:00:00.000Z', []), 'none');
  assert.equal(posAccess('2026-12-29T00:00:00.000Z', [{ kind: 'pos_cashier', status: 'pending' }]), 'pending');
  assert.equal(posAccess('2026-12-29T00:00:00.000Z', [{ kind: 'pos_cashier', status: 'approved' }]), 'pending');
  assert.equal(posAccess('2026-12-29T00:00:00.000Z', [{ kind: 'pos_cashier', status: 'activated' }]), 'activated');
  assert.equal(posAccess('2026-12-20T00:00:00.000Z', []), 'grandfathered');
  assert.equal(posAccess(undefined, []), 'none');
  assert.equal(posStatusLabelAr('activated'), 'الكاشير مفعّل');
});

test('POS gate has no self-activation and rules are prepared', () => {
  const section = readFileSync('src/pages/org/sections/PosSection.tsx', 'utf8');
  assert.ok(section.includes('لا تفعيل ذاتياً'));
  assert.ok(!section.includes("status: 'activated'"));
  assert.ok(section.includes("kind: 'pos_cashier'"));
  const rules = readFileSync('firestore.rules', 'utf8');
  assert.ok(rules.includes("'pos_cashier'"));
  assert.ok(rules.includes('posFeeSarMonthly'));
  const pricing = readFileSync('public/pricing/index.html', 'utf8');
  assert.ok(pricing.includes('خدمة إضافية مدفوعة 40 ريالاً شهرياً'));
});
