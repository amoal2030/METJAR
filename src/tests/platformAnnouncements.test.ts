import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  normalizeAnnouncementSlideSeconds,
  validateAnnouncement,
  visibleAnnouncementsForRole,
  type PlatformAnnouncement,
} from '../services/platformAnnouncements';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

const ann = (patch: Partial<PlatformAnnouncement>): PlatformAnnouncement => ({
  id: 'a1',
  title: 'عنوان',
  body: 'نص',
  imageUrl: '',
  linkUrl: '',
  linkLabel: '',
  audience: 'all',
  status: 'active',
  expiresAt: null,
  createdByUid: 'owner',
  createdAt: '2026-12-26T00:00:00.000Z',
  updatedAt: '2026-12-26T00:00:00.000Z',
  ...patch,
});

test('announcements reach managers/employees by audience, never customers', () => {
  const items = [
    ann({ id: 'all' }),
    ann({ id: 'mgr', audience: 'managers' }),
    ann({ id: 'emp', audience: 'employees' }),
    ann({ id: 'paused', status: 'paused' }),
    ann({ id: 'expired', expiresAt: '2026-12-25T00:00:00.000Z' }),
    ann({ id: 'future', expiresAt: '2027-01-01T00:00:00.000Z' }),
  ];
  const now = new Date('2026-12-26T12:00:00.000Z');
  assert.deepEqual(
    visibleAnnouncementsForRole(items, 'organization_manager', now).map((a) => a.id).sort(),
    ['all', 'future', 'mgr']
  );
  assert.deepEqual(
    visibleAnnouncementsForRole(items, 'employee', now).map((a) => a.id).sort(),
    ['all', 'emp', 'future']
  );
  assert.deepEqual(visibleAnnouncementsForRole(items, 'customer', now), []);
  assert.deepEqual(visibleAnnouncementsForRole(items, 'platform_admin', now), []);
  assert.deepEqual(visibleAnnouncementsForRole(items, undefined, now), []);
});

test('announcement validation is Arabic and rejects bad links', () => {
  const base = {
    title: 'عنوان',
    body: 'نص الإعلان',
    imageUrl: '',
    linkUrl: '',
    linkLabel: '',
    audience: 'all' as const,
    status: 'active' as const,
    expiresAt: null,
  };
  assert.equal(validateAnnouncement(base), null);
  assert.match(validateAnnouncement({ ...base, title: '' }) ?? '', /عنوان/);
  assert.match(validateAnnouncement({ ...base, body: '' }) ?? '', /نص/);
  assert.match(validateAnnouncement({ ...base, imageUrl: 'javascript:alert(1)' }) ?? '', /الصورة/);
  assert.match(validateAnnouncement({ ...base, linkUrl: 'not-a-url' }) ?? '', /رابط/);
  assert.equal(
    validateAnnouncement({ ...base, linkUrl: 'https://example.com', imageUrl: 'https://example.com/a.png' }),
    null
  );
});

test('managers/employees cannot dismiss an owner announcement', () => {
  const component = read('../components/platform/PlatformAnnouncements.tsx');
  const orgHome = component.slice(0, component.indexOf('const EMPTY_INPUT'));
  assert.doesNotMatch(orgHome, /dismiss|announcementDismissKey|safeLocalStorage|إغلاق الإعلان/);
  assert.match(orgHome, /visibleAnnouncementsForRole\(items, session\.role\)/);
});

test('owner section and org home wiring exist; rules prepared', () => {
  const platform = read('../pages/platform/PlatformAdminDashboard.tsx');
  assert.match(platform, /إعلانات المنصة/);
  assert.match(platform, /PlatformAnnouncementsAdmin/);
  const home = read('../pages/org/sections/StoreAndBranchesSections.tsx');
  assert.equal(home.split('<OrgHomeAnnouncements />').length - 1, 2);
  const rules = read('../../firestore.rules');
  assert.match(rules, /match \/platformAnnouncements\/\{announcementId\}/);
  assert.match(rules, /existing\(\)\.audience == 'managers'/);
  assert.match(rules, /allow create: if isPlatformAdmin\(\)/);
  assert.match(rules, /allow delete: if isPlatformAdmin\(\)/);
});

test('staff query is constrained to rules; home never banners the error', () => {
  const service = read('../services/platformAnnouncements.ts');
  assert.match(service, /where\('status', '==', 'active'\)/);
  assert.match(service, /where\('audience', 'in', \['all', mine\]\)/);
  const component = read('../components/platform/PlatformAnnouncements.tsx');
  const orgHome = component.slice(0, component.indexOf('const EMPTY_INPUT'));
  assert.match(orgHome, /session\.role\n      \)/);
  assert.doesNotMatch(orgHome, /رفضت قواعد|amber-300|setError\(err/);
  const rules = read('../../firestore.rules');
  assert.match(rules, /allow list: if isPlatformAdmin\(\) \|\| \(isOrgManagerOrEmployee\(\) &&\n        existing\(\)\.status == 'active'/);
  assert.match(rules, /allow get: if isPlatformAdmin\(\) \|\| \(isOrgManagerOrEmployee\(\) &&\n        existing\(\)\.status == 'active' &&\n        \(existing\(\)\.expiresAt == null/);
});

test('slide interval defaults to 5s and clamps to 2-60', () => {
  assert.equal(normalizeAnnouncementSlideSeconds(undefined), 5);
  assert.equal(normalizeAnnouncementSlideSeconds('x'), 5);
  assert.equal(normalizeAnnouncementSlideSeconds(1), 2);
  assert.equal(normalizeAnnouncementSlideSeconds(90), 60);
  assert.equal(normalizeAnnouncementSlideSeconds(7.6), 8);
});

test('org home announcements are one auto-rotating slider, owner sets the interval', () => {
  const component = read('../components/platform/PlatformAnnouncements.tsx');
  const orgHome = component.slice(0, component.indexOf('const EMPTY_INPUT'));
  // One current slide, not stacked cards.
  assert.match(orgHome, /const current = visible\[/);
  assert.doesNotMatch(orgHome, /visible\.map\(\(a\) => \(\s*<article/);
  // Auto-advance on the owner-set interval, paused on hover/touch/focus,
  // and never auto-rotating under reduced motion.
  assert.match(orgHome, /setInterval\(/);
  assert.match(orgHome, /slideSeconds \* 1000/);
  assert.match(orgHome, /db\.platformSettings\.announcementSlideSeconds/);
  assert.match(orgHome, /onMouseEnter=\{\(\) => setPaused\(true\)\}/);
  assert.match(orgHome, /onTouchStart/);
  assert.match(orgHome, /prefers-reduced-motion: reduce/);
  assert.match(orgHome, /visible\.length < 2 \|\| paused \|\| reducedMotion/);
  // Dots + arrows + swipe, full image without distorted cropping.
  assert.match(orgHome, /aria-label=\{t\(language, `الإعلان \$\{i \+ 1\}`/);
  assert.match(orgHome, /الإعلان التالي/);
  assert.match(orgHome, /الإعلان السابق/);
  assert.match(orgHome, /object-contain/);
  assert.doesNotMatch(orgHome, /object-cover/);
  // Owner field saves through platform settings.
  assert.match(component, /كل كم ثانية يقلب الإعلان؟/);
  assert.match(component, /updatePlatformSettings\(\{ announcementSlideSeconds: seconds \}\)/);
  // Rules prepared: optional validated field, old clients keep working.
  const rules = read('../../firestore.rules');
  assert.match(rules, /'announcementSlideSeconds'/);
  assert.match(rules, /data\.announcementSlideSeconds is int/);
  assert.match(rules, /data\.announcementSlideSeconds >= 2/);
  assert.match(rules, /data\.announcementSlideSeconds <= 60/);
});
