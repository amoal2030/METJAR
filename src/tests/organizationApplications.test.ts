import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PLAN_TERMS_AR,
  SUBSCRIPTION_PLANS,
  organizationApplicationFromFirestore,
  organizationApplicationToFirestore,
  organizationApplicationWhatsAppUrl,
  validateOrganizationApplication,
  type OrganizationApplicationInput,
} from '../services/firestoreDataService';

const valid: OrganizationApplicationInput = {
  fullName: 'محمد الكامل', email: 'Owner@Example.com', phone: '0500 000-000',
  organizationName: 'مؤسسة النور', storeName: 'مطعم النور', businessType: 'restaurant',
  city: 'الدمام', planId: 'business', notes: '',
};

test('plans match approved plan: 99/249/499/custom monthly, extra-branch fees, no POS', () => {
  assert.deepEqual(SUBSCRIPTION_PLANS.map((p) => p.id),
    ['starter', 'business', 'professional', 'enterprise']);
  assert.deepEqual(SUBSCRIPTION_PLANS.map((p) => p.monthlyPriceSar), [99, 249, 499, null]);
  assert.deepEqual(SUBSCRIPTION_PLANS.map((p) => p.extraBranchFeeSar), [49, 49, 39, null]);
  assert.deepEqual(SUBSCRIPTION_PLANS.map((p) => p.nameAr),
    ['باقة البداية', 'باقة الأعمال', 'باقة الاحتراف', 'باقة المؤسسات']);
  assert.ok(SUBSCRIPTION_PLANS[0].featuresAr.includes('500 منتج نشط'));
  assert.ok(SUBSCRIPTION_PLANS[0].featuresAr.includes('فرع واحد'));
  assert.ok(SUBSCRIPTION_PLANS[1].featuresAr.includes('شاشة تجهيز طلبات المطاعم'));
  assert.ok(SUBSCRIPTION_PLANS[2].featuresAr.includes('10,000 منتج نشط'));
  assert.ok(PLAN_TERMS_AR.some((t) => t.includes('15 يوماً')));
  assert.ok(PLAN_TERMS_AR.some((t) => t.includes('POS')));
  assert.ok(PLAN_TERMS_AR.some((t) => t.includes('قبل ضريبة القيمة المضافة')));
});

test('validation accepts a complete application and rejects bad fields in Arabic', () => {
  assert.deepEqual(validateOrganizationApplication(valid), {});
  const errors = validateOrganizationApplication({
    ...valid, fullName: '', email: 'not-an-email', phone: '123', city: '',
  });
  assert.ok(errors.fullName && errors.email && errors.phone && errors.city);
});

test('document shape is exact, pending, normalized, monthly-plan only', () => {
  const doc = organizationApplicationToFirestore(valid, 'app_1');
  assert.deepEqual(Object.keys(doc).sort(), [
    'businessType', 'city', 'createdAt', 'email', 'fullName', 'id',
    'notes', 'organizationName', 'phone', 'planId', 'status', 'storeName', 'updatedAt',
  ]);
  assert.equal(doc.status, 'pending');
  assert.equal(doc.email, 'owner@example.com');
  assert.equal(doc.phone, '0500000000');
  const back = organizationApplicationFromFirestore('app_1', { ...doc, createdAt: null, updatedAt: null });
  assert.equal(back.planId, 'business');
});

test('WhatsApp redirect targets the owner number with prefilled application', () => {
  const url = organizationApplicationWhatsAppUrl(valid);
  assert.ok(url.startsWith('https://wa.me/966541821068?text='));
  const text = decodeURIComponent(url.split('?text=')[1]);
  assert.ok(text.includes('فتح حساب مؤسسة في موقعي الإلكتروني'));
  assert.ok(text.includes('محمد الكامل'));
  assert.ok(text.includes('مؤسسة النور'));
  assert.ok(text.includes('باقة الأعمال (249 ر.س/شهر)'));
  const enterprise = decodeURIComponent(
    organizationApplicationWhatsAppUrl({ ...valid, planId: 'enterprise' }).split('?text=')[1]);
  assert.ok(enterprise.includes('باقة المؤسسات (سعر مخصص)'));
});

test('rules allow shaped public create with new plan ids, admin-only review, no delete', () => {
  const rules = fs.readFileSync(path.join(process.cwd(), 'firestore.rules'), 'utf8');
  const block = rules.slice(rules.indexOf('function isValidOrganizationApplicationCreate'));
  assert.ok(block.includes("data.planId in ['starter', 'business', 'professional', 'enterprise']"));
  assert.ok(!block.slice(0, 2000).includes('billingCycle'));
  assert.ok(block.includes("data.status == 'pending'"));
  assert.ok(block.includes('allow get, list: if isPlatformAdmin()'));
  assert.ok(block.includes('allow delete: if false'));
  assert.ok(rules.includes('ai-studio-aleqfal'));
});
