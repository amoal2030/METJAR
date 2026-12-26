import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  activatedTemplateConfigForRules,
  customConfigFromDetails,
  customTemplateRequestDetails,
  decodeDesign,
  defaultDesignForLayout,
  designSectionOrder,
  designSectionVisible,
  effectiveDesign,
  encodeDesign,
  normalizeDesign,
  type StoreDesign,
  type TemplateCustomConfig,
} from '../services/storeTemplates';

const fullDesign: StoreDesign = {
  headerStyle: 'accent',
  heroStyle: 'arch',
  productCard: 'list',
  buttonStyle: 'sharp',
  imageStyle: 'circle',
  fontSize: 'large',
  spacing: 'roomy',
  logoPosition: 'center',
  heroTitle: 'أهلاً بكم في متجرنا',
  heroButtonText: 'تسوّق الآن',
  sections: [
    { id: 'featured', visible: true },
    { id: 'banner', visible: true },
    { id: 'menu', visible: true },
    { id: 'text', visible: true },
    { id: 'offers', visible: false },
    { id: 'banners', visible: true },
    { id: 'about', visible: false },
    { id: 'contact', visible: true },
  ],
  bannerTitle: 'عرض الأسبوع',
  bannerText: 'خصم على كل شيء',
  bannerImageUrl: 'https://example.com/banner.jpg',
  textTitle: 'قصتنا',
  textBody: 'بدأنا من حيّنا ونخدمكم بحب.',
};

const config: TemplateCustomConfig = {
  layout: 'oasis',
  palette: { primary: '#052E22', secondary: '#0B5340', accent: '#D9A441', surface: '#F2F7F0', acceptedFromLogo: false },
  font: 'plex',
  sectionOrder: 'offers-first',
  cardStyle: 'rounded',
  design: fullDesign,
};

test('every shape choice round-trips through the compact codec', () => {
  const decoded = decodeDesign(encodeDesign(fullDesign, 'oasis'), 'oasis');
  assert.deepEqual(decoded, normalizeDesign(fullDesign, 'oasis'));
});

test('added banner/text sections, hide and reorder survive', () => {
  const decoded = decodeDesign(encodeDesign(fullDesign, 'oasis'), 'oasis');
  const order = designSectionOrder(decoded);
  assert.ok(order.featured < order.banner && order.banner < order.menu && order.menu < order.text);
  assert.equal(designSectionVisible(decoded, 'banner'), true);
  assert.equal(designSectionVisible(decoded, 'text'), true);
  assert.equal(designSectionVisible(decoded, 'offers'), false);
  assert.equal(designSectionVisible(decoded, 'about'), false);
  assert.equal(decoded.bannerTitle, 'عرض الأسبوع');
  assert.equal(decoded.textBody, 'بدأنا من حيّنا ونخدمكم بحب.');
});

test('design request details fit the 1000-char rules limit and round-trip', () => {
  const details = customTemplateRequestDetails(config, 'ملاحظة', 'premium-oasis');
  assert.ok(details.length <= 1000, `details ${details.length} chars`);
  const parsed = customConfigFromDetails(details);
  assert.ok(parsed?.design);
  assert.deepEqual(parsed.design, normalizeDesign(fullDesign, 'oasis'));
});

test('owner activation carries design inside palette map (published rules)', () => {
  const activated = activatedTemplateConfigForRules(config);
  assert.ok(!('layout' in activated) && !('design' in activated));
  assert.equal(activated.palette.templateLayout, 'oasis');
  assert.ok(activated.palette.designJson);
  const seen = effectiveDesign(activated, null);
  assert.deepEqual(seen, normalizeDesign(fullDesign, 'oasis'));
});

test('free standard design applies from store palette; paid config wins over it', () => {
  const freePalette = { ...config.palette, designJson: encodeDesign(fullDesign, 'classic') };
  assert.equal(effectiveDesign(null, freePalette).heroStyle, 'arch');
  const activated = activatedTemplateConfigForRules({
    ...config,
    design: { ...fullDesign, heroStyle: 'frame' },
  });
  // A manager-written free design can never override the paid one.
  assert.equal(effectiveDesign(activated, freePalette).heroStyle, 'frame');
});

test('defaults per ready shape and invalid values fall back safely', () => {
  assert.equal(defaultDesignForLayout('royal').heroStyle, 'frame');
  assert.equal(defaultDesignForLayout('royal').productCard, 'wide');
  assert.equal(defaultDesignForLayout('oasis').heroStyle, 'arch');
  assert.equal(defaultDesignForLayout('modern').headerStyle, 'dark');
  const bad = normalizeDesign({ heroStyle: 'bogus' as never, bannerImageUrl: 'javascript:alert(1)' });
  assert.equal(bad.heroStyle, 'classic');
  assert.equal(bad.bannerImageUrl, '');
  assert.equal(decodeDesign('not json').heroStyle, 'classic');
  assert.equal(decodeDesign(undefined).sections.length, 8);
});

test('editor offers shapes/sections and preview mirrors storefront markers', () => {
  const editor = readFileSync(
    new URL('../pages/org/sections/StoreAndBranchesSections.tsx', import.meta.url), 'utf8');
  const storefront = readFileSync(
    new URL('../pages/storefront/CustomerStorefront.tsx', import.meta.url), 'utf8');
  for (const label of ['اختر الأشكال', 'شكل الترويسة', 'شكل الواجهة الكبيرة', 'شكل بطاقة المنتج',
    'شكل الأزرار', 'شكل صورة المنتج', 'حجم الخط', 'المسافات', 'موضع الشعار',
    'عنوان الواجهة الكبيرة', 'أضف ورتّب الأقسام', 'بانرك الذي أضفته', 'قسمك النصي الحر']) {
    assert.match(editor, new RegExp(label), label);
  }
  // Preview and customer storefront render the same design fields.
  for (const marker of ['data-preview-header', 'data-preview-hero', 'data-preview-card', 'data-preview-sections']) {
    assert.match(editor, new RegExp(marker), marker);
  }
  for (const marker of ['data-design-header', 'data-design-hero', 'data-product-card-shape',
    'data-design-section="banner"', 'data-design-section="text"']) {
    assert.match(storefront, new RegExp(marker.replace(/"/g, '\\"')), marker);
  }
  // No self-activation: paid design only via request + owner activation.
  assert.doesNotMatch(editor, /تم تفعيل طلبي|وصلتني موافقة/);
  assert.match(editor, /designJson: encodeDesign\(design, 'classic'\)/);
});
