import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  BUILT_IN_HELP_ARTICLES,
  HELP_CATEGORIES,
  helpWhatsAppUrl,
  mergeHelpArticles,
  normalizeHelpText,
  searchHelpArticles,
  validateHelpArticle,
  validateHelpRequest,
  type HelpArticle,
} from '../services/helpCenter';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('help center has every requested category with built-in step guides', () => {
  assert.deepEqual(
    HELP_CATEGORIES.map((c) => c.labelAr),
    [
      'البدء وفتح مؤسسة',
      'المنتجات والفروع',
      'الطلبات',
      'القوالب والتخصيص',
      'الاشتراك والتجربة والتعليق',
      'الموظفون والصلاحيات',
      'التقارير',
      'طلب تطبيق جوال',
      'الدفع عند الاستلام',
      'المستشفى والمواعيد',
    ]
  );
  for (const category of HELP_CATEGORIES) {
    const items = BUILT_IN_HELP_ARTICLES.filter((a) => a.categoryId === category.id);
    assert.ok(items.length >= 2, category.id);
    assert.ok(items.every((a) => a.steps.length >= 3 && a.summary.length > 10));
  }
});

test('instant Arabic search ignores hamza, ta marbuta and diacritics', () => {
  assert.equal(normalizeHelpText('إضافةُ منتجٍ ١٥'), 'اضافه منتج 15');
  const articles = mergeHelpArticles([]);
  assert.ok(searchHelpArticles(articles, 'اضافة منتج', 'all').some((a) => a.id === 'catalog-add-product'));
  assert.ok(searchHelpArticles(articles, 'تجديد الاشتراك', 'subscription').length >= 1);
  assert.equal(searchHelpArticles(articles, 'اضافة منتج', 'hospital').length, 0);
  assert.ok(searchHelpArticles(articles, '', 'reports').every((a) => a.categoryId === 'reports'));
});

test('owner articles merge only when published and can replace a guide', () => {
  const custom: HelpArticle = {
    id: 'catalog-add-product',
    categoryId: 'catalog',
    title: 'دليل صاحب المنصة المحدث',
    summary: 'ملخص محدث',
    steps: ['خطوة'],
    keywords: '',
    status: 'published',
    sortOrder: 1,
    source: 'owner',
  };
  const draft = { ...custom, id: 'draft-one', status: 'draft' as const };
  const merged = mergeHelpArticles([custom, draft]);
  assert.equal(merged.find((a) => a.id === custom.id)?.title, custom.title);
  assert.equal(merged.some((a) => a.id === 'draft-one'), false);
});

test('article and support request validation is Arabic and bounded', () => {
  assert.equal(validateHelpArticle({
    categoryId: 'orders', title: 'دليل الطلبات', summary: 'ملخص واضح',
    stepsText: 'افتح الطلبات\nأكّد الطلب', keywords: 'طلب', status: 'published', sortOrder: 10,
  }), null);
  assert.match(validateHelpArticle({
    categoryId: 'orders', title: '', summary: 'ملخص واضح', stepsText: 'خطوة',
    keywords: '', status: 'published', sortOrder: 10,
  }) ?? '', /عنوان/);
  const request = {
    name: 'محمد', contact: '+966500000000', categoryId: 'orders' as const,
    subject: 'طلب لا يظهر', message: 'الطلب الجديد لا يظهر في اللوحة',
    context: 'لوحة المؤسسة', orgId: 'org1', storeSlug: 'borost',
  };
  assert.equal(validateHelpRequest(request), null);
  assert.match(validateHelpRequest({ ...request, contact: 'abc' }) ?? '', /بريداً|جوال/);
  const url = helpWhatsAppUrl(request);
  assert.match(url, /^https:\/\/wa\.me\/966541821068\?text=/);
  assert.match(decodeURIComponent(url), /طلب لا يظهر/);
  assert.match(decodeURIComponent(url), /لوحة المؤسسة/);
});

test('help center is linked from landing, dashboards and storefront', () => {
  const landing = read('../pages/LandingAndAuthPage.tsx');
  assert.match(landing, /href="#help-center"/);
  assert.match(landing, /<HelpCenterSection id="help-center"/);

  const org = read('../pages/org/OrgDashboard.tsx');
  assert.match(org, /id: 'help_center', labelAr: 'مركز المساعدة'/);
  assert.match(org, /allowed: true/);
  assert.match(org, /<HelpCenterSection/);

  const platform = read('../pages/platform/PlatformAdminDashboard.tsx');
  assert.match(platform, /id: 'helpCenter'/);
  assert.match(platform, /<HelpCenterAdmin \/>/);

  const storefront = read('../pages/storefront/CustomerStorefront.tsx');
  assert.equal(storefront.split("id: 'help-center'").length - 1, 2);
  assert.match(storefront, /storefrontHelpPath\(storeSlug\)/);
  assert.match(storefront, /isStorefrontHelpPath/);
  assert.equal(storefront.split('<HelpCenterSection').length - 1, 1);
  assert.match(storefront, /العودة إلى المتجر/);

  const component = read('../components/help/HelpCenter.tsx');
  assert.match(component, /بحث في مركز المساعدة/);
  assert.match(component, /واتساب الدعم/);
  assert.match(component, /تعذر تسجيل طلب المساعدة داخل المنصة/);
});

test('prepared rules protect drafts and support requests; owner writes articles', () => {
  const rules = read('../../firestore.rules');
  assert.match(rules, /match \/helpArticles\/\{articleId\}/);
  assert.match(rules, /existing\(\)\.status == 'published'/);
  assert.match(rules, /match \/helpRequests\/\{requestId\}/);
  assert.match(rules, /allow get, list: if isPlatformAdmin\(\);\n      allow create: if isValidId\(requestId\)/);
  assert.match(rules, /never to the locks\s+\/\/ database ai-studio-aleqfal/);
});
