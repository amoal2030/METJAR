import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  SUBSCRIPTION_FEATURE_START_ISO,
  renewalWindow,
  subscriptionLabelAr,
  subscriptionRenewalRequestUrl,
  subscriptionState,
  trialWindow,
} from '../services/subscription';
import type { Organization } from '../types/metjar';

const baseOrg: Organization = {
  id: 'org_1',
  name: 'مؤسسة اختبار',
  slug: 'test',
  status: 'active',
  businessType: 'restaurant',
  createdAt: '2026-12-20T00:00:00.000Z',
  managerId: 'inv_1',
  currency: 'SAR',
  defaultDeliveryFee: 0,
  taxPercent: 0,
};

test('trial window is exactly the approved 15 free days', () => {
  const w = trialWindow(new Date('2026-12-26T12:00:00.000Z'));
  assert.equal(w.kind, 'trial');
  assert.equal(w.startsAt, '2026-12-26T12:00:00.000Z');
  assert.equal(w.endsAt, '2027-01-10T12:00:00.000Z');
});

test('new org without recorded dates derives trial from creation; legacy never locks', () => {
  const created = new Date(Date.parse(SUBSCRIPTION_FEATURE_START_ISO) + 60_000);
  const org = { ...baseOrg, createdAt: created.toISOString() };
  const during = subscriptionState(org, new Date(created.getTime() + 14 * 86400000));
  assert.equal(during.status, 'active');
  assert.equal(during.kind, 'trial');
  assert.equal(during.daysRemaining, 1);
  assert.equal(during.warning, true);
  assert.equal(during.locked, false);

  const legacy = subscriptionState(baseOrg, new Date('2027-06-01T00:00:00.000Z'));
  assert.equal(legacy.status, 'unrecorded');
  assert.equal(legacy.locked, false);
});

test('expiry closes under 30-day suspension, then suspension ends with no auto deletion', () => {
  const org = {
    ...baseOrg,
    subscriptionKind: 'trial' as const,
    subscriptionStartsAt: '2026-12-26T12:00:00.000Z',
    subscriptionEndsAt: '2027-01-10T12:00:00.000Z',
  };
  const suspended = subscriptionState(org, new Date('2027-01-20T12:00:00.000Z'));
  assert.equal(suspended.status, 'expired');
  assert.equal(suspended.locked, true);
  assert.equal(suspended.suspensionDaysRemaining, 20);
  assert.equal(suspended.suspensionEnded, false);
  assert.match(subscriptionLabelAr(suspended), /مغلقة تحت التعليق/);

  const ended = subscriptionState(org, new Date('2027-02-15T12:00:00.000Z'));
  assert.equal(ended.locked, true);
  assert.equal(ended.suspensionDaysRemaining, 0);
  assert.equal(ended.suspensionEnded, true);
  assert.match(subscriptionLabelAr(ended), /انتهى التعليق/);
});

test('warning inside last 3 days, renewal adds a month without losing remaining days', () => {
  const org = {
    ...baseOrg,
    subscriptionKind: 'paid' as const,
    subscriptionStartsAt: '2026-12-26T12:00:00.000Z',
    subscriptionEndsAt: '2027-01-26T12:00:00.000Z',
  };
  const warn = subscriptionState(org, new Date('2027-01-24T12:00:00.000Z'));
  assert.equal(warn.daysRemaining, 2);
  assert.equal(warn.warning, true);

  const early = renewalWindow(org, new Date('2027-01-20T12:00:00.000Z'));
  assert.equal(early.kind, 'paid');
  assert.equal(early.startsAt, '2027-01-26T12:00:00.000Z');
  assert.equal(early.endsAt, '2027-02-26T12:00:00.000Z');

  const late = renewalWindow(org, new Date('2027-02-01T12:00:00.000Z'));
  assert.equal(late.startsAt, '2027-02-01T12:00:00.000Z');
  assert.equal(late.endsAt, '2027-03-01T12:00:00.000Z');
});

test('renewal WhatsApp carries org, plan price and reopening request', () => {
  const org = {
    ...baseOrg,
    subscriptionKind: 'trial' as const,
    subscriptionEndsAt: '2027-01-10T12:00:00.000Z',
  };
  const url = subscriptionRenewalRequestUrl({
    orgName: org.name,
    planId: 'starter',
    state: subscriptionState(org, new Date('2027-01-11T12:00:00.000Z')),
  });
  const text = decodeURIComponent(url);
  assert.match(text, /966541821068/);
  assert.match(text, /باقة البداية \(99 ر\.س شهرياً\)/);
  assert.match(text, /إعادة فتح مؤسستي المعلّقة/);
});

test('wiring: approval starts trial, dashboard/store close suspended, owner renews', () => {
  const ctx = readFileSync(new URL('../contexts/PlatformContext.tsx', import.meta.url), 'utf8');
  assert.match(ctx, /const trial = trialWindow/);
  assert.match(ctx, /subscriptionState\(org\)\.locked/);
  assert.match(ctx, /مغلق تحت التعليق/);

  const dash = readFileSync(new URL('../pages/org/OrgDashboard.tsx', import.meta.url), 'utf8');
  assert.match(dash, /مؤسستك مغلقة تحت التعليق/);
  assert.match(dash, /باقي \$\{sub\.suspensionDaysRemaining\} يوم من 30/);
  assert.match(dash, /جدّد اشتراكك واتساب/);
  assert.match(dash, /باقي \$\{sub\.daysRemaining\} يوم/);

  const storefront = readFileSync(
    new URL('../pages/storefront/CustomerStorefront.tsx', import.meta.url),
    'utf8'
  );
  assert.match(storefront, /هذه المؤسسة منتهية أو معلّقة مؤقتاً/);
  assert.match(storefront, /لا تظهر منتجاتها ولا يمكن الطلب منها/);
  // Closed screen returns before header/products/cart render, so
  // direct store/product links and the cart never expose products.
  assert.ok(
    storefront.indexOf('subState?.locked') < storefront.indexOf('data-template-layout'),
    'suspension screen must return before the storefront (products/cart) renders'
  );
  assert.doesNotMatch(storefront, /مفتوح للتصفح، والطلبات الجديدة موقوفة/);

  const admin = readFileSync(
    new URL('../pages/platform/PlatformAdminDashboard.tsx', import.meta.url),
    'utf8'
  );
  assert.match(admin, /اعتماد وإنشاء وبدء التجربة/);
  assert.match(admin, /انتهى تعليقها بانتظار قرارك/);

  const detail = readFileSync(
    new URL('../pages/platform/OrganizationDetail.tsx', import.meta.url),
    'utf8'
  );
  assert.match(detail, /تجديد شهر وتفعيل/);
  assert.match(detail, /تاريخ الانتهاء يدوياً/);
  assert.match(detail, /لا حذف تلقائياً/);
});

test('prepared rules persist subscription fields and stop orders while suspended', () => {
  const rules = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
  assert.match(rules, /'subscriptionKind', 'subscriptionStartsAt', 'subscriptionEndsAt'/);
  assert.match(rules, /function isOrgSubscriptionOpen/);
  assert.match(rules, /org\.subscriptionEndsAt > request\.time/);
  assert.match(rules, /isValidOrderCreate\(\s+incoming\(\), orgId,/);
  // Manager can never write subscription fields: only admin affectedKeys carry them.
  const managerBlock = rules.slice(rules.indexOf('isOrgManager(orgId) &&\n            existing().status'));
  assert.doesNotMatch(
    managerBlock.slice(0, managerBlock.indexOf('allow delete')),
    /affectedKeys\(\)\.hasOnly\(\[[^\]]*subscription/
  );
});
