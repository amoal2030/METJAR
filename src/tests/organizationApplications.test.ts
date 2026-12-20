import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  SUBSCRIPTION_PLANS,
  organizationApplicationFromFirestore,
  organizationApplicationToFirestore,
  planPriceSar,
  validateOrganizationApplication,
  type OrganizationApplicationInput,
} from '../services/firestoreDataService';

const valid: OrganizationApplicationInput = {
  fullName: 'محمد الكامل', email: 'Owner@Example.com', phone: '0500 000-000',
  organizationName: 'مؤسسة النور', storeName: 'مطعم النور', businessType: 'restaurant',
  city: 'الدمام', planId: 'professional', billingCycle: 'yearly', notes: '',
};

test('plan prices match owner decision 149/249/399 and yearly is 10x', () => {
  assert.deepEqual(SUBSCRIPTION_PLANS.map((p) => p.monthlyPriceSar), [0, 149, 249, 399]);
  assert.equal(planPriceSar('basic', 'monthly'), 149);
  assert.equal(planPriceSar('basic', 'yearly'), 1490);
  assert.equal(planPriceSar('professional', 'yearly'), 2490);
  assert.equal(planPriceSar('business', 'yearly'), 3990);
  assert.equal(planPriceSar('trial', 'yearly'), 0);
});

test('validation accepts a complete application and rejects bad fields in Arabic', () => {
  assert.deepEqual(validateOrganizationApplication(valid), {});
  const errors = validateOrganizationApplication({
    ...valid, fullName: '', email: 'not-an-email', phone: '123', city: '',
  });
  assert.ok(errors.fullName && errors.email && errors.phone && errors.city);
});

test('document shape is exact, pending, normalized', () => {
  const doc = organizationApplicationToFirestore(valid, 'app_1');
  assert.deepEqual(Object.keys(doc).sort(), [
    'billingCycle', 'businessType', 'city', 'createdAt', 'email', 'fullName', 'id',
    'notes', 'organizationName', 'phone', 'planId', 'status', 'storeName', 'updatedAt',
  ]);
  assert.equal(doc.status, 'pending');
  assert.equal(doc.email, 'owner@example.com');
  assert.equal(doc.phone, '0500000000');
  const back = organizationApplicationFromFirestore('app_1', { ...doc, createdAt: null, updatedAt: null });
  assert.equal(back.planId, 'professional');
  assert.equal(back.billingCycle, 'yearly');
});

test('rules allow shaped public create, admin-only review, no delete', () => {
  const rules = fs.readFileSync(path.join(process.cwd(), 'firestore.rules'), 'utf8');
  const block = rules.slice(rules.indexOf('function isValidOrganizationApplicationCreate'));
  assert.ok(block.includes('isValidOrganizationApplicationCreate'));
  assert.ok(block.includes("data.planId in ['trial', 'basic', 'professional', 'business']"));
  assert.ok(block.includes("data.status == 'pending'"));
  assert.ok(block.includes('allow get, list: if isPlatformAdmin()'));
  assert.ok(block.includes('allow delete: if false'));
  assert.ok(rules.includes('ai-studio-aleqfal'));
});
