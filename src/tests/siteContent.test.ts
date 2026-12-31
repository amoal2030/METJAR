import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  appointmentWhatsappLines,
  decodeSiteContent,
  emptySiteContent,
  encodeSiteContent,
  filterTeamMembers,
  normalizeSiteContent,
  siteLabels,
  optionalSectionEnabled,
  siteSectionVisible,
  teamDepartments,
  validateAppointment,
  type SiteContent,
} from '../services/siteContent';
import { storeFromFirestore } from '../services/firestoreDataService';

const sample: SiteContent = {
  ...emptySiteContent(),
  heroImageUrl: 'https://example.com/hero.jpg',
  heroTitle: 'رعاية تليق بك',
  heroText: 'مستشفى متكامل',
  aboutTitle: 'نبذة عنا',
  aboutBody: 'بدأنا عام 2010',
  mission: 'رعاية آمنة',
  vision: 'الأول في المنطقة',
  services: [{ title: 'عيادة الأسنان', description: 'زراعة وتقويم', imageUrl: '' }],
  team: [
    { name: 'د. سارة', role: 'استشاري أسنان', department: 'عيادة الأسنان', bio: 'خبرة 12 سنة', imageUrl: 'https://example.com/sara.jpg' },
    { name: 'د. خالد', role: 'طبيب باطنية', department: 'الباطنية', bio: '', imageUrl: '' },
  ],
  facilities: [{ title: 'الطوارئ', description: '24 ساعة', imageUrl: '' }],
  gallery: ['https://example.com/a.jpg'],
  faqs: [{ question: 'هل تقبلون التأمين؟', answer: 'نعم، معظم الشركات.' }],
  emergencyPhone: '920000000',
  contactEmail: 'info@example.com',
  hoursText: 'السبت–الخميس 9ص–10م',
  hiddenSections: ['gallery'],
};

test('site content round-trips through palette.siteJson encoding', () => {
  const decoded = decodeSiteContent(encodeSiteContent(sample));
  assert.deepEqual(decoded, normalizeSiteContent(sample));
  assert.equal(decodeSiteContent(undefined).services.length, 0);
  assert.equal(decodeSiteContent('not json').team.length, 0);
});

test('normalize caps lists, drops nameless rows and bad image urls', () => {
  const clean = normalizeSiteContent({
    ...emptySiteContent(),
    heroImageUrl: 'javascript:alert(1)',
    services: Array.from({ length: 30 }, (_, i) => ({ title: `خدمة ${i}`, description: '', imageUrl: '' })),
    team: [{ name: '', role: 'x', department: '', bio: '', imageUrl: '' }],
    gallery: ['https://example.com/ok.jpg', 'not-a-url'],
  });
  assert.equal(clean.heroImageUrl, '');
  assert.equal(clean.services.length, 12);
  assert.equal(clean.team.length, 0);
  assert.deepEqual(clean.gallery, ['https://example.com/ok.jpg']);
});

test('section visibility: content-gated, optional forms opt-in only', () => {
  assert.equal(siteSectionVisible(sample, 'about'), true);
  assert.equal(siteSectionVisible(sample, 'services'), true);
  assert.equal(siteSectionVisible(sample, 'team'), true);
  assert.equal(siteSectionVisible(sample, 'gallery'), false);
  assert.equal(siteSectionVisible(emptySiteContent(), 'about'), false);
  assert.equal(siteSectionVisible(emptySiteContent(), 'booking'), false);
  assert.equal(siteSectionVisible(emptySiteContent(), 'booking', true), true);
  assert.equal(optionalSectionEnabled(emptySiteContent(), 'tableBooking'), false);
  assert.equal(optionalSectionEnabled({ ...emptySiteContent(), enabledSections: ['tableBooking'] }, 'tableBooking'), true);
  assert.deepEqual(decodeSiteContent(encodeSiteContent({ ...emptySiteContent(), enabledSections: [] })).enabledSections, []);
  assert.equal(siteSectionVisible(emptySiteContent(), 'contact'), true);
});

test('labels follow the business type for every activity', () => {
  assert.equal(siteLabels('hospital').teamAr, 'أطباؤنا');
  assert.equal(siteLabels('hospital').bookingAr, 'المواعيد');
  assert.equal(siteLabels('hospital').exploreAr, 'استكشف الخدمات');
  assert.equal(siteLabels('restaurant').teamAr, 'فريقنا وطهاتنا');
  assert.equal(siteLabels('bakery').bookingAr, 'طلب خاص وحجز');
  assert.equal(siteLabels('pharmacy').memberAr, 'صيدلي');
  assert.equal(siteLabels('grocery').aboutAr, 'نبذة عنا');
  assert.equal(siteLabels('buffet').servicesAr, 'خدماتنا ومناسباتنا');
  assert.equal(siteLabels('general').contactAr, 'اتصل بنا');
});

test('doctor search by name, specialty and department', () => {
  assert.equal(filterTeamMembers(sample.team, 'سارة').length, 1);
  assert.equal(filterTeamMembers(sample.team, 'باطنية').length, 1);
  assert.equal(filterTeamMembers(sample.team, 'استشاري').length, 1);
  assert.equal(filterTeamMembers(sample.team, '').length, 2);
  assert.deepEqual(teamDepartments(sample.team), ['عيادة الأسنان', 'الباطنية']);
});

test('appointment validation and WhatsApp lines carry every field', () => {
  const input = {
    name: 'محمد', email: 'a@b.com', phone: '0500000000',
    doctor: 'د. سارة', date: new Date(Date.now() + 86400000).toISOString().slice(0, 10), time: '10:30', message: 'ألم ضرس',
  };
  assert.equal(validateAppointment(input), null);
  assert.match(validateAppointment({ ...input, phone: '123' }) ?? '', /جوال/);
  assert.match(validateAppointment({ ...input, email: 'bad' }) ?? '', /البريد/);
  assert.match(validateAppointment({ ...input, date: '' }) ?? '', /تاريخ/);
  const lines = appointmentWhatsappLines('مستشفى النور', 'الفرع الرئيسي', input).join('\n');
  for (const part of ['طلب حجز موعد', 'الفرع الرئيسي', 'محمد', 'a@b.com', '0500000000', 'د. سارة', input.date, '10:30', 'ألم ضرس']) {
    assert.ok(lines.includes(part), part);
  }
});

test('store palette markers survive a Firestore read (design + site)', () => {
  const store = storeFromFirestore('s1', 'org1', {
    name: 'متجر', slug: 'store', description: '',
    palette: {
      primary: '#111111', secondary: '#222222', accent: '#C9A227', surface: '#FAF7F0',
      acceptedFromLogo: false, designJson: '{"h":"dark"}', siteJson: encodeSiteContent(sample),
    },
    suggestedPalettes: [], activeSuggestionIndex: 0,
    moyasarStatus: 'not_configured', updatedAt: '2026-12-26',
  });
  assert.equal(store.palette.designJson, '{"h":"dark"}');
  assert.equal(decodeSiteContent(store.palette.siteJson).team[0].name, 'د. سارة');
});

test('storefront renders hospital sections and every-type sections, no cart for hospital', () => {
  const storefront = readFileSync(new URL('../pages/storefront/CustomerStorefront.tsx', import.meta.url), 'utf8');
  const sections = readFileSync(new URL('../pages/storefront/SiteSections.tsx', import.meta.url), 'utf8');
  // Hospital nav like the reference site, from editable content.
  assert.match(storefront, /الرئيسية/);
  assert.match(storefront, /siteNav/);
  assert.match(storefront, /store-booking/);
  assert.match(sections, /ابحث عن طبيب بالاسم أو التخصص/);
  assert.match(sections, /الملف الشخصي/);
  assert.match(sections, /احجز موعداً/);
  assert.match(sections, /createAppointmentRequest/);
  assert.match(sections, /الطوارئ/);
  // Every type gets the sections; hospital keeps no catalog/cart.
  assert.match(storefront, /Editable website sections for every business type/);
  assert.match(storefront, /!profile\.appointments && cartOpen/);
});

test('dashboard editor covers every section; appointments inbox exists', () => {
  const editor = readFileSync(new URL('../pages/org/sections/SiteContentSection.tsx', import.meta.url), 'utf8');
  for (const label of ['أقسام موقعك', 'نبذة عنا', 'مهمتنا', 'رؤيتنا', 'أضف خدمة', 'أضف طبيباً', 'أضف مرفقاً', 'أضف صورة', 'أضف سؤالاً', 'رقم الطوارئ', 'معاينة فورية', 'طلبات المواعيد']) {
    assert.ok(editor.includes(label), label);
  }
  const dashboard = readFileSync(new URL('../pages/org/OrgDashboard.tsx', import.meta.url), 'utf8');
  assert.match(dashboard, /site_content/);
  assert.match(dashboard, /appointments/);
});

test('prepared appointments rules: public exact-shape create, manager-only read', () => {
  const rules = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
  assert.match(rules, /match \/appointments\/\{appointmentId\}/);
  assert.match(rules, /PREPARED, NOT YET PUBLISHED/);
  assert.match(rules, /allow get, list: if isPlatformAdmin\(\) \|\| isOrgManager\(orgId\)/);
  assert.match(rules, /incoming\(\)\.status == 'pending'/);
});
