import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeSiteContent, encodeSiteContent, emptySiteContent, googleMapEmbedUrl, siteSectionVisible, siteSlug } from '../services/siteContent';
import { doctorExtra, stripSpecialtyMarker, withDoctorExtras, withSpecialtyMarker, productAsDoctor } from '../services/doctorCatalog';
import { extractStoreSlugFromPath, extractStoreSubRoute, storefrontSubPath } from '../utils/storefrontRouting';
import type { Product } from '../types/metjar';

test('insurance, articles, map and doctor extras round-trip in siteJson', () => {
  const c = emptySiteContent();
  c.insurance = ['بوبا', 'التعاونية'];
  c.articles = [{ title: 'صحة القلب', imageUrl: 'https://x.test/a.jpg', body: 'نص المقال', date: '2026-12-27' }];
  c.mapUrl = 'https://maps.app.goo.gl/abc';
  c.team = [{ name: 'د. سارة', role: 'باطنية', department: 'الباطنية', bio: 'نبذة', imageUrl: '', qualifications: 'زمالة', experienceYears: '12', clinicHours: 'الأحد–الخميس', languages: 'العربية' }];
  const back = decodeSiteContent(encodeSiteContent(c));
  assert.deepEqual(back.insurance, c.insurance);
  assert.equal(back.articles[0].title, 'صحة القلب');
  assert.equal(back.mapUrl, c.mapUrl);
  assert.equal(back.team[0].qualifications, 'زمالة');
  assert.equal(back.team[0].clinicHours, 'الأحد–الخميس');
  assert.equal(siteSectionVisible(back, 'insurance'), true);
  assert.equal(siteSectionVisible(back, 'blog'), true);
});

test('non-Google map links are rejected, address embeds', () => {
  const c = emptySiteContent(); c.mapUrl = 'https://evil.test/maps';
  assert.equal(decodeSiteContent(encodeSiteContent(c)).mapUrl, '');
  assert.match(googleMapEmbedUrl('', 'الرياض'), /google\.com\/maps\?q=/);
});

test('doctor extra markers hide from bio and reach the doctor page data', () => {
  const desc = withDoctorExtras(withSpecialtyMarker('نبذة الطبيب', 'استشاري باطنية'),
    { qualifications: 'زمالة كندية', experienceYears: '15', clinicHours: '9ص–5م', languages: 'العربية، الإنجليزية' });
  assert.equal(stripSpecialtyMarker(desc), 'نبذة الطبيب');
  assert.equal(doctorExtra(desc, 'experienceYears'), '15');
  const doctor = productAsDoctor({ name: 'د. خالد', description: desc, categoryId: 'c1', imageDataUrl: null } as Product,
    [{ id: 'c1', name: 'الباطنية' } as never]);
  assert.equal(doctor.role, 'استشاري باطنية');
  assert.equal(doctor.qualifications, 'زمالة كندية');
  assert.equal(doctor.languages, 'العربية، الإنجليزية');
});

test('department/doctor/article subpages route under the store slug', () => {
  assert.equal(siteSlug('عيادة الأسنان'), 'عيادة-الأسنان');
  const path = storefrontSubPath('hosp', 'doctor', siteSlug('د. سارة'), '/METJAR/');
  assert.equal(extractStoreSlugFromPath(path, '/METJAR/'), 'hosp');
  assert.deepEqual(extractStoreSubRoute(path, '/METJAR/'), { kind: 'doctor', key: 'د-سارة' });
  assert.equal(extractStoreSubRoute('/METJAR/store/hosp', '/METJAR/'), null);
});
