import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  mobileAppRequestDetails,
  mobileAppRequestUrl,
  mobileAppStatusLabelAr,
  mobileAppStoreFeesAr,
} from '../services/serviceRequests';

const input = {
  orgName: 'مؤسسة طعمية جاد',
  storeName: 'برستد مشوار',
  platform: 'both' as const,
  appName: 'برستد مشوار',
  iconUrl: 'https://example.com/icon.png',
  description: 'اطلب وجباتك من التطبيق',
  storeAccount: '',
  notes: '',
};

test('mobile app: developer-account costs kept internal, per platform', () => {
  assert.deepEqual(mobileAppStoreFeesAr('android'), ['Google Play: 25 ريالاً لمدة سنة']);
  assert.deepEqual(mobileAppStoreFeesAr('ios'), ['Apple App Store: 99 دولاراً لمدة سنة']);
  assert.equal(mobileAppStoreFeesAr('both').length, 2);
});

test('mobile app: request details and WhatsApp carry app data, no invented service fee', () => {
  const details = mobileAppRequestDetails(input);
  assert.match(details, /طلب تطبيق جوال: برستد مشوار/);
  assert.match(details, /أندرويد وآيفون معاً/);
  assert.match(details, /النشر: في حساب مطوّر موقعي الإلكتروني/);
  assert.match(details, /رسوم خدمة سنوية تُحدد عند الطلب واتساب/);
  assert.doesNotMatch(details, /25 ريالاً|99 دولاراً/);
  assert.ok(details.length <= 1000);
  const url = decodeURIComponent(mobileAppRequestUrl(input));
  assert.match(url, /تغليف موقع متجري بفلاتر/);
  assert.match(url, /حساب مطوّر موقعي الإلكتروني، ولا أحتاج حساب مطوّر خاصاً/);
  assert.match(url, /رسوم خدمة سنوية تُحدد عند الطلب واتساب/);
  assert.doesNotMatch(url, /25 ريالاً|99 دولاراً/);
});

test('mobile app: statuses and prepared rules kind', () => {
  assert.equal(mobileAppStatusLabelAr('pending'), 'بانتظار الاتفاق والدفع');
  assert.equal(mobileAppStatusLabelAr('approved'), 'قيد التغليف والنشر');
  assert.equal(mobileAppStatusLabelAr('activated'), 'نُشر التطبيق');
  const rules = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
  assert.match(rules, /'mobile_app'/);
  const section = readFileSync(
    new URL('../pages/org/sections/MobileAppSection.tsx', import.meta.url),
    'utf8'
  );
  assert.match(section, /طلب تطبيق جوال لمتجرك/);
  assert.match(section, /حساب مطوّر موقعي الإلكتروني/);
  assert.match(section, /لا تحتاج حساب مطوّر خاصاً ولا تدفع رسوم متاجر مباشرة/);
  assert.match(section, /التحديثات الأساسية/);
  assert.doesNotMatch(section, /حساب المتجر إن وجد/);
  assert.match(section, /kind: 'mobile_app'/);
});
