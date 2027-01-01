import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  PAID_STORE_TEMPLATES,
  TEMPLATE_PRICE_LABEL_AR,
  paidTemplateById,
  templateIdFromDetails,
  templateRequestDetails,
  templateStateFor,
  type TemplateRequestLike,
} from '../services/storeTemplates';

const req = (templateId: string, status: TemplateRequestLike['status'], createdAt = '2026-12-26T10:00:00Z'): TemplateRequestLike => ({
  kind: 'premium_template',
  details: `templateId=${templateId}; templateName=قالب`,
  status,
  createdAt,
});

test('paid gallery has named templates, no invented price', () => {
  assert.ok(PAID_STORE_TEMPLATES.length >= 3);
  assert.ok(PAID_STORE_TEMPLATES.every((t) => t.nameAr.length > 2));
  assert.equal(TEMPLATE_PRICE_LABEL_AR, 'السعر يُتفق عليه واتساب');
  assert.ok(paidTemplateById('premium-royal')?.palette);
  assert.equal(paidTemplateById('custom-design')?.palette, null);
});

test('template state: selection alone never activates', () => {
  assert.equal(templateStateFor([], 'premium-royal'), 'available');
  assert.equal(templateStateFor([req('premium-royal', 'pending')], 'premium-royal'), 'awaiting_payment');
  assert.equal(templateStateFor([req('premium-royal', 'approved')], 'premium-royal'), 'awaiting_activation');
  assert.equal(templateStateFor([req('premium-royal', 'activated')], 'premium-royal'), 'active');
  assert.equal(templateStateFor([req('premium-royal', 'rejected')], 'premium-royal'), 'rejected');
  // Another template's activation does not activate this one.
  assert.equal(templateStateFor([req('premium-pearl', 'activated')], 'premium-royal'), 'available');
  // Latest request wins.
  assert.equal(
    templateStateFor(
      [req('premium-royal', 'rejected', '2026-12-26T09:00:00Z'), req('premium-royal', 'pending', '2026-12-26T11:00:00Z')],
      'premium-royal'
    ),
    'awaiting_payment'
  );
});

test('details round-trip carries template id within rules limits', () => {
  const template = PAID_STORE_TEMPLATES[0];
  const details = templateRequestDetails(template, 'ألوان هويتي');
  assert.equal(templateIdFromDetails(details), template.id);
  assert.ok(details.length <= 1000);
});

test('activation applies palette only from owner flow, rules untouched shape', () => {
  const service = readFileSync(new URL('../services/firestoreDataService.ts', import.meta.url), 'utf8');
  assert.match(service, /activateTemplateRequest/);
  assert.match(service, /saveStoreDoc\(\{\s*\.\.\.store,/);
  const org = readFileSync(
    new URL('../pages/org/sections/StoreAndBranchesSections.tsx', import.meta.url),
    'utf8'
  );
  assert.match(org, /اختر شكل متجرك/);
  assert.match(org, /يعمل بعد الدفع وتفعيل صاحب المنصة/);
  const admin = readFileSync(
    new URL('../pages/platform/PlatformAdminDashboard.tsx', import.meta.url),
    'utf8'
  );
  assert.match(admin, /اعتماد الدفع/);
  assert.match(admin, /تفعيل القالب للعميل/);
});

test('advanced customization draft round-trips and stays within limits', async () => {
  const { customConfigFromDetails, customTemplateRequestDetails, sectionOrderValues } =
    await import('../services/storeTemplates');
  const config = {
    layout: 'royal' as const,
    palette: { primary: '#112233', secondary: '#445566', accent: '#C9A227', surface: '#FAF7F0', acceptedFromLogo: false },
    font: 'serif' as const,
    sectionOrder: 'menu-first' as const,
    cardStyle: 'sharp' as const,
  };
  const details = customTemplateRequestDetails(config, 'ملاحظة');
  assert.ok(details.length <= 1000);
  assert.deepEqual(customConfigFromDetails(details), config);
  assert.equal(customConfigFromDetails('templateId=custom-design'), null);
  assert.ok(sectionOrderValues('menu-first').menu < sectionOrderValues('menu-first').offers);
  const rules = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
  assert.match(rules, /templateConfig/);
  assert.match(rules, /incoming\(\)\.get\('templateConfig', null\) == existing\(\)\.get\('templateConfig', null\)/);
  const storefront = readFileSync(
    new URL('../pages/storefront/CustomerStorefront.tsx', import.meta.url),
    'utf8'
  );
  assert.match(storefront, /templateConfig/);
  assert.match(storefront, /sectionOrder\.offers/);
});

test('ready-made premium templates are distinct SHAPES, not only palettes', async () => {
  const { templateDefaultConfig, customConfigFromDetails, templateLayoutOf } =
    await import('../services/storeTemplates');
  const premium = PAID_STORE_TEMPLATES.filter((t) => t.kind === 'premium_template');
  assert.ok(premium.length >= 4, 'at least four ready-made premium shapes');
  const layouts = new Set(premium.map((t) => t.layout));
  assert.equal(layouts.size, premium.length, 'every premium template has its own layout');
  assert.ok(!layouts.has('classic'), 'premium shapes differ from the free classic');
  for (const tpl of premium) {
    const cfg = templateDefaultConfig(tpl);
    assert.ok(cfg && cfg.layout === tpl.layout);
    // The request itself carries the shape, so owner activation
    // applies the layout even without extra customization.
    const parsed = customConfigFromDetails(templateRequestDetails(tpl));
    assert.equal(parsed?.layout, tpl.layout, `${tpl.id} request carries its shape`);
    assert.deepEqual(parsed?.palette, tpl.palette);
  }
  assert.equal(templateLayoutOf(null), 'classic');
  assert.equal(templateLayoutOf({ layout: 'bogus' }), 'classic');
  // Storefront renders shape variants: header/hero/card/grid differ.
  const storefront = readFileSync(
    new URL('../pages/storefront/CustomerStorefront.tsx', import.meta.url), 'utf8');
  assert.match(storefront, /data-template-layout=\{layout\}/);
  assert.match(storefront, /data-hero-layout=\{layout\}/);
  assert.match(storefront, /data-card-layout=\{cardLayout\}/);
  assert.match(storefront, /design\.productCard === 'wide'/);
  assert.match(storefront, /layout === 'pearl' \? 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4'/);
  assert.match(storefront, /rounded-t-\[10rem\]/); // oasis arch hero
  assert.match(storefront, /data-store-search-bar/); // search sits in-flow atop the menu
  // Rules prepared for layout field, owner-only change preserved.
  const rules = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
  assert.match(rules, /data\.templateConfig\.layout in \['classic', 'royal', 'pearl', 'oasis', 'modern', 'glass', 'bento', 'swiss', 'clay', 'orbit'\]/);
});

test('only the actually-live template says live now (محمد video 2026-12-26)', async () => {
  const { liveTemplateIdFromConfig, templateSaveMessageAr } =
    await import('../services/storeTemplates');
  // Several old activated requests: only the latest counts.
  const many = [
    req('premium-royal', 'activated', '2026-12-26T09:00:00Z'),
    req('premium-oasis', 'activated', '2026-12-26T10:00:00Z'),
    req('premium-pearl', 'activated', '2026-12-26T11:00:00Z'),
  ];
  const live = PAID_STORE_TEMPLATES.filter((t) => templateStateFor(many, t.id) === 'active');
  assert.deepEqual(live.map((t) => t.id), ['premium-pearl']);
  // With live truth from the store config: standard live (null)
  // means NO paid template is live, whatever old requests say.
  for (const t of PAID_STORE_TEMPLATES) {
    assert.notEqual(templateStateFor(many, t.id, null), 'active', t.id);
  }
  assert.equal(templateStateFor(many, 'premium-oasis', 'premium-oasis'), 'active');
  assert.notEqual(templateStateFor(many, 'premium-royal', 'premium-oasis'), 'active');
  // Selecting/saving a paid template before payment: awaiting payment.
  assert.equal(templateStateFor([req('premium-oasis', 'pending')], 'premium-oasis', null), 'awaiting_payment');
  assert.equal(templateStateFor([req('premium-oasis', 'approved')], 'premium-oasis', null), 'awaiting_activation');
  // Live id derives from activated config only.
  assert.equal(liveTemplateIdFromConfig(null), null);
  assert.equal(liveTemplateIdFromConfig({ layout: 'oasis' }), 'premium-oasis');
  assert.equal(liveTemplateIdFromConfig({ layout: 'classic' }), 'custom-design');
  // Save messages never promise the new look before activation.
  assert.match(templateSaveMessageAr('premium-oasis', 'awaiting_payment'), /سُجّل طلبك: بانتظار الدفع/);
  assert.match(templateSaveMessageAr('premium-oasis', 'awaiting_payment'), /يبقى بالشكل الحالي/);
  assert.doesNotMatch(templateSaveMessageAr('premium-oasis', 'awaiting_payment'), /افتح متجرك لترى الشكل الجديد/);
  assert.match(templateSaveMessageAr('standard', null), /يراه عميلك الآن/);
  // UI wires live truth and honest save, no false promise left.
  const org = readFileSync(
    new URL('../pages/org/sections/StoreAndBranchesSections.tsx', import.meta.url), 'utf8');
  assert.match(org, /liveTemplateIdFromConfig\(store\.templateConfig\)/);
  assert.match(org, /templateStateFor\(templateRequests, template\.id, liveTemplateId\)/);
  assert.doesNotMatch(org, /افتح متجرك لترى الشكل الجديد/);
});


test('preview shape reaches store: legacy activation without layout derives shape from activated palette (محمد video)', async () => {
  const { templateLayoutOf, liveTemplateIdFromConfig, activatedTemplateConfigForRules, isValidTemplateCustomConfig } =
    await import('../services/storeTemplates');
  const premium = PAID_STORE_TEMPLATES.filter((t) => t.kind === 'premium_template');
  for (const tpl of premium) {
    // Exactly what an older owner activation saved under the
    // published rules: palette/font/order/card, NO layout field.
    const legacy = {
      palette: tpl.palette!,
      font: tpl.font,
      sectionOrder: tpl.sectionOrder,
      cardStyle: tpl.cardStyle,
    };
    assert.equal(isValidTemplateCustomConfig(legacy), true, tpl.id);
    assert.equal(templateLayoutOf(legacy), tpl.layout, `${tpl.id} shape, not colors only`);
    assert.equal(liveTemplateIdFromConfig(legacy), tpl.id);
    // New activation: shape marker rides inside palette (allowed
    // map, owner-only templateConfig), no layout key for rules.
    const customized = {
      layout: tpl.layout,
      palette: { primary: '#101010', secondary: '#202020', accent: '#C9A227', surface: '#FAF7F0', acceptedFromLogo: false },
      font: tpl.font, sectionOrder: tpl.sectionOrder, cardStyle: tpl.cardStyle,
    };
    const forRules = activatedTemplateConfigForRules(customized);
    assert.ok(!('layout' in forRules), 'published rules reject templateConfig.layout');
    assert.equal(forRules.palette.templateLayout, tpl.layout);
    assert.equal(isValidTemplateCustomConfig(forRules), true);
    assert.equal(templateLayoutOf(forRules), tpl.layout, `${tpl.id} customized shape survives`);
  }
  // A manager-written store palette alone never derives a shape:
  // derivation reads only the owner-activated templateConfig.
  assert.equal(templateLayoutOf(null), 'classic');
  assert.equal(templateLayoutOf({ palette: { primary: '#123456', secondary: '#234567', accent: '#345678', surface: '#FFFFFF', acceptedFromLogo: false } }), 'classic');
  // Wiring: activation normalizes, admin falls back to ready shape,
  // storefront paints activated palette, preview uses chosen shape.
  const service = readFileSync(new URL('../services/firestoreDataService.ts', import.meta.url), 'utf8');
  assert.match(service, /activatedTemplateConfigForRules\(templateConfig\)/);
  const admin = readFileSync(new URL('../pages/platform/PlatformAdminDashboard.tsx', import.meta.url), 'utf8');
  assert.match(admin, /customConfig \?\? templateDefaultConfig\(template\)/);
  const storefront = readFileSync(new URL('../pages/storefront/CustomerStorefront.tsx', import.meta.url), 'utf8');
  assert.match(storefront, /storePaletteVars\(templateConfig\?\.palette \?\? store\.palette\)/);
  assert.match(storefront, /data-template-layout=\{layout\}/);
  assert.match(storefront, /data-hero-layout=\{layout\}/);
  assert.match(storefront, /data-card-layout=\{cardLayout\}/);
  const org = readFileSync(new URL('../pages/org/sections/StoreAndBranchesSections.tsx', import.meta.url), 'utf8');
  assert.match(org, /selectedPaid\?\.layout \?\? customConfig\.layout/);
});

test('featured above menu, search in flow, readable branch chips, real card previews (محمد attachments)', async () => {
  const { effectiveSectionOrder, sectionOrderValues: sov } = await import('../services/storeTemplates');
  // Ready-made defaults: featured before menu for every paid template.
  for (const tpl of PAID_STORE_TEMPLATES.filter((t) => t.kind === 'premium_template')) {
    const v = sov(tpl.sectionOrder);
    assert.ok(v.featured < v.menu, `${tpl.id} featured above menu`);
  }
  // Legacy modern activation (untouched palette, old menu-first
  // default) is shown featured-first; explicit customization that
  // chose menu-first with its own palette is honoured.
  const modern = PAID_STORE_TEMPLATES.find((t) => t.id === 'premium-modern')!;
  assert.equal(effectiveSectionOrder({ sectionOrder: 'menu-first', palette: modern.palette! }), 'featured-first');
  assert.equal(effectiveSectionOrder({
    sectionOrder: 'menu-first',
    palette: { primary: '#101010', secondary: '#202020', accent: '#C9A227', surface: '#FAF7F0', acceptedFromLogo: false },
  }), 'menu-first');
  assert.equal(effectiveSectionOrder(null), 'offers-first');
  const storefront = readFileSync(
    new URL('../pages/storefront/CustomerStorefront.tsx', import.meta.url), 'utf8');
  assert.match(storefront, /effectiveDesign\(templateConfig, store\.palette\)/);
  assert.match(storefront, /designSectionOrder\(design\)/);
  // Search bar is static in-flow at the top of the menu: no sticky
  // bar floating over product cards while scrolling.
  assert.match(storefront, /data-store-search-bar/);
  assert.doesNotMatch(storefront, /sticky top-\[104px\]/);
  // Branch chips readable on the dark modern surface.
  assert.match(storefront, /border-store-accent\/25 bg-white px-3 py-1\.5 text-stone-900/);
  assert.doesNotMatch(storefront, /bg-store-surface px-3 py-1\.5 text-store-primary/);
  // Template cards show a real mini storefront, not empty blocks,
  // and customization is clearly labelled and opens on pick.
  const org = readFileSync(
    new URL('../pages/org/sections/StoreAndBranchesSections.tsx', import.meta.url), 'utf8');
  assert.match(org, /data-template-mini-preview=\{layout\}/);
  assert.match(org, /TemplateMiniPreview layout=\{template\.layout\}/);
  assert.match(org, /خصّصه بنفسك/);
  assert.match(org, /setCustomOpen\(true\);\s+if \(template\.id === 'custom-design'\)/);
});
