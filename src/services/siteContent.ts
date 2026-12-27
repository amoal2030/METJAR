import type { BusinessTypeId } from './businessTypes';
import type { DeliveryArea } from './groceryPos';

/**
 * Editable website sections for EVERY business type (محمد
 * 2026-12-26, hospital-site video): the hospital storefront follows
 * the reference site — home/about/services/doctors/facilities/
 * appointments/contact — and the same editable sections belong to a
 * restaurant, grocery, bakery or pharmacy owner, who writes their
 * own about text, services, team, photos and FAQ from the dashboard
 * without touching the catalog/cart.
 *
 * Storage within the published Firestore rules: the store palette is
 * an unrestricted map, so the content rides compactly in
 * palette.siteJson (like palette.designJson). No rules publish is
 * needed for the content itself; appointment requests reaching the
 * dashboard DO need the prepared appointments rules (see
 * firestore.rules), so until محمد approves publishing them the
 * booking form also opens the branch WhatsApp.
 */

export interface SiteService {
  title: string;
  description: string;
  imageUrl: string;
}

export interface SiteTeamMember {
  name: string;
  /** Specialty for doctors, job title for other teams. */
  role: string;
  department: string;
  bio: string;
  imageUrl: string;
  qualifications?: string;
  experienceYears?: string;
  clinicHours?: string;
  languages?: string;
}

export interface SiteArticle {
  title: string;
  imageUrl: string;
  body: string;
  date: string;
}

export interface SiteFacility {
  title: string;
  description: string;
  imageUrl: string;
}

export interface SiteFaq {
  question: string;
  answer: string;
}

export type SiteSectionId =
  | 'about'
  | 'services'
  | 'team'
  | 'facilities'
  | 'gallery'
  | 'booking'
  | 'faq'
  | 'insurance'
  | 'blog'
  | 'tableBooking'
  | 'customOrder'
  | 'branchMaps'
  | 'contact';

export interface SiteContent {
  heroImageUrl: string;
  heroTitle: string;
  heroText: string;
  aboutTitle: string;
  aboutBody: string;
  mission: string;
  vision: string;
  services: SiteService[];
  team: SiteTeamMember[];
  facilities: SiteFacility[];
  gallery: string[];
  faqs: SiteFaq[];
  insurance: string[];
  articles: SiteArticle[];
  mapUrl: string;
  emergencyPhone: string;
  contactEmail: string;
  hoursText: string;
  /** Sections the owner hid; absent = visible when it has content. */
  hiddenSections: SiteSectionId[];
  /** Explicit opt-ins; null = legacy content (optional forms off). */
  enabledSections: SiteSectionId[] | null;
  /** Delivery neighborhoods with min order + fee (محمد 2026-12-27). */
  deliveryAreas: DeliveryArea[];
}

export const SITE_SECTION_IDS: SiteSectionId[] = [
  'about', 'services', 'team', 'facilities', 'gallery', 'booking', 'faq', 'insurance', 'blog', 'tableBooking', 'customOrder', 'branchMaps', 'contact',
];

/** Per-type wording: doctors for a hospital, team for everyone else. */
export interface SiteLabels {
  aboutAr: string; aboutEn: string;
  servicesAr: string; servicesEn: string;
  teamAr: string; teamEn: string;
  facilitiesAr: string; facilitiesEn: string;
  galleryAr: string; galleryEn: string;
  bookingAr: string; bookingEn: string;
  faqAr: string; faqEn: string;
  contactAr: string; contactEn: string;
  memberAr: string; memberEn: string;
  exploreAr: string; exploreEn: string;
}

export function siteLabels(type: BusinessTypeId): SiteLabels {
  const base: SiteLabels = {
    aboutAr: 'نبذة عنا', aboutEn: 'About us',
    servicesAr: 'خدماتنا', servicesEn: 'Our services',
    teamAr: 'فريقنا', teamEn: 'Our team',
    facilitiesAr: 'مرافقنا', facilitiesEn: 'Our facilities',
    galleryAr: 'معرض الصور', galleryEn: 'Gallery',
    bookingAr: 'طلب وحجز', bookingEn: 'Request & booking',
    faqAr: 'أسئلة شائعة', faqEn: 'FAQ',
    contactAr: 'اتصل بنا', contactEn: 'Contact us',
    memberAr: 'عضو الفريق', memberEn: 'Team member',
    exploreAr: 'استكشف خدماتنا', exploreEn: 'Explore our services',
  };
  switch (type) {
    case 'hospital':
      return {
        ...base,
        servicesAr: 'الخدمات والأقسام', servicesEn: 'Services & departments',
        teamAr: 'أطباؤنا', teamEn: 'Our doctors',
        facilitiesAr: 'المرافق', facilitiesEn: 'Facilities',
        bookingAr: 'المواعيد', bookingEn: 'Appointments',
        memberAr: 'طبيب', memberEn: 'Doctor',
        exploreAr: 'استكشف الخدمات', exploreEn: 'Explore services',
      };
    case 'restaurant':
    case 'buffet':
      return {
        ...base,
        servicesAr: 'خدماتنا ومناسباتنا', servicesEn: 'Services & occasions',
        teamAr: 'فريقنا وطهاتنا', teamEn: 'Our team & chefs',
        facilitiesAr: 'صالتنا ومرافقنا', facilitiesEn: 'Our hall & facilities',
        bookingAr: 'حجز طاولة ومناسبات', bookingEn: 'Table & occasion booking',
        memberAr: 'من فريقنا', memberEn: 'Team member',
      };
    case 'bakery':
      return {
        ...base,
        servicesAr: 'خدماتنا وطلبات المناسبات', servicesEn: 'Services & occasion orders',
        teamAr: 'فريقنا وخبازونا', teamEn: 'Our team & bakers',
        facilitiesAr: 'مخبزنا ومرافقنا', facilitiesEn: 'Our bakery & facilities',
        bookingAr: 'طلب خاص وحجز', bookingEn: 'Custom order & booking',
      };
    case 'pharmacy':
      return {
        ...base,
        servicesAr: 'خدمات الصيدلية', servicesEn: 'Pharmacy services',
        teamAr: 'صيادلتنا وفريقنا', teamEn: 'Our pharmacists & team',
        bookingAr: 'طلب واستشارة', bookingEn: 'Request & consultation',
        memberAr: 'صيدلي', memberEn: 'Pharmacist',
      };
    case 'grocery':
      return {
        ...base,
        servicesAr: 'خدماتنا وتوصيلنا', servicesEn: 'Our services & delivery',
        facilitiesAr: 'متجرنا ومرافقنا', facilitiesEn: 'Our store & facilities',
      };
    default:
      return base;
  }
}

export function emptySiteContent(): SiteContent {
  return {
    heroImageUrl: '', heroTitle: '', heroText: '',
    aboutTitle: '', aboutBody: '', mission: '', vision: '',
    services: [], team: [], facilities: [], gallery: [], faqs: [], insurance: [], articles: [], mapUrl: '',
    emergencyPhone: '', contactEmail: '', hoursText: '',
    hiddenSections: [], enabledSections: null, deliveryAreas: [],
  };
}

const text = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
const imageUrl = (v: unknown) =>
  /^https?:\/\/\S+$/.test(String(v ?? '').trim()) ? String(v).trim().slice(0, 400) : '';

/** Caps keep palette.siteJson small enough for the free read quota. */
export const SITE_LIMITS = {
  services: 12, team: 24, facilities: 12, gallery: 12, faqs: 12, insurance: 30, articles: 12, deliveryAreas: 40,
} as const;

export function normalizeSiteContent(raw: Partial<SiteContent> | null | undefined): SiteContent {
  const empty = emptySiteContent();
  if (!raw || typeof raw !== 'object') return empty;
  const list = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  return {
    heroImageUrl: imageUrl(raw.heroImageUrl),
    heroTitle: text(raw.heroTitle, 100),
    heroText: text(raw.heroText, 300),
    aboutTitle: text(raw.aboutTitle, 100),
    aboutBody: text(raw.aboutBody, 1200),
    mission: text(raw.mission, 400),
    vision: text(raw.vision, 400),
    services: list<SiteService>(raw.services)
      .map((s) => ({
        title: text(s?.title, 80),
        description: text(s?.description, 300),
        imageUrl: imageUrl(s?.imageUrl),
      }))
      .filter((s) => s.title)
      .slice(0, SITE_LIMITS.services),
    team: list<SiteTeamMember>(raw.team)
      .map((m) => ({
        name: text(m?.name, 80),
        role: text(m?.role, 80),
        department: text(m?.department, 80),
        bio: text(m?.bio, 400),
        imageUrl: imageUrl(m?.imageUrl),
        qualifications: text(m?.qualifications, 200),
        experienceYears: text(m?.experienceYears, 20),
        clinicHours: text(m?.clinicHours, 120),
        languages: text(m?.languages, 80),
      }))
      .filter((m) => m.name)
      .slice(0, SITE_LIMITS.team),
    facilities: list<SiteFacility>(raw.facilities)
      .map((f) => ({
        title: text(f?.title, 80),
        description: text(f?.description, 300),
        imageUrl: imageUrl(f?.imageUrl),
      }))
      .filter((f) => f.title)
      .slice(0, SITE_LIMITS.facilities),
    gallery: list<string>(raw.gallery)
      .map(imageUrl)
      .filter(Boolean)
      .slice(0, SITE_LIMITS.gallery),
    faqs: list<SiteFaq>(raw.faqs)
      .map((f) => ({ question: text(f?.question, 160), answer: text(f?.answer, 500) }))
      .filter((f) => f.question && f.answer)
      .slice(0, SITE_LIMITS.faqs),
    insurance: list<string>(raw.insurance).map((v) => text(v, 80)).filter(Boolean).slice(0, SITE_LIMITS.insurance),
    articles: list<SiteArticle>(raw.articles)
      .map((a) => ({ title: text(a?.title, 120), imageUrl: imageUrl(a?.imageUrl), body: text(a?.body, 3000), date: text(a?.date, 20) }))
      .filter((a) => a.title && a.body)
      .slice(0, SITE_LIMITS.articles),
    mapUrl: /^https:\/\/(www\.)?(google\.[a-z.]+\/maps|maps\.google\.[a-z.]+|maps\.app\.goo\.gl|goo\.gl\/maps)\S*$/.test(String(raw.mapUrl ?? '').trim()) ? String(raw.mapUrl).trim().slice(0, 400) : '',
    emergencyPhone: text(raw.emergencyPhone, 32),
    contactEmail: text(raw.contactEmail, 120),
    hoursText: text(raw.hoursText, 200),
    hiddenSections: list<SiteSectionId>(raw.hiddenSections).filter((id) =>
      SITE_SECTION_IDS.includes(id)
    ),
    enabledSections: Array.isArray(raw.enabledSections)
      ? [...new Set(list<SiteSectionId>(raw.enabledSections).filter((id) => SITE_SECTION_IDS.includes(id)))]
      : null,
    deliveryAreas: list<DeliveryArea>(raw.deliveryAreas)
      .map((a) => ({
        name: text(a?.name, 60),
        minOrder: Math.min(100000, Math.max(0, Number(a?.minOrder) || 0)),
        fee: Math.min(1000, Math.max(0, Number(a?.fee) || 0)),
        branchId: text(a?.branchId, 80),
      }))
      .filter((a) => a.name)
      .slice(0, SITE_LIMITS.deliveryAreas),
  };
}

export function encodeSiteContent(content: SiteContent): string {
  const c = normalizeSiteContent(content);
  const out: Record<string, unknown> = {};
  const put = (k: string, v: unknown) => {
    if (v !== '' && !(Array.isArray(v) && v.length === 0)) out[k] = v;
  };
  put('hi', c.heroImageUrl);
  put('ht', c.heroTitle);
  put('hx', c.heroText);
  put('at', c.aboutTitle);
  put('ab', c.aboutBody);
  put('mi', c.mission);
  put('vi', c.vision);
  put('sv', c.services.map((s) => [s.title, s.description, s.imageUrl]));
  put('tm', c.team.map((m) => [m.name, m.role, m.department, m.bio, m.imageUrl, m.qualifications ?? '', m.experienceYears ?? '', m.clinicHours ?? '', m.languages ?? '']));
  put('fc', c.facilities.map((f) => [f.title, f.description, f.imageUrl]));
  put('gl', c.gallery);
  put('fq', c.faqs.map((f) => [f.question, f.answer]));
  put('ins', c.insurance);
  put('art', c.articles.map((a) => [a.title, a.imageUrl, a.body, a.date]));
  put('map', c.mapUrl);
  put('em', c.emergencyPhone);
  put('ce', c.contactEmail);
  put('hr', c.hoursText);
  put('hd', c.hiddenSections);
  if (c.enabledSections !== null) out.en = c.enabledSections;
  put('da', c.deliveryAreas.map((a) => [a.name, String(a.minOrder), String(a.fee), a.branchId]));
  return JSON.stringify(out);
}

export function decodeSiteContent(encoded: string | null | undefined): SiteContent {
  if (!encoded) return emptySiteContent();
  try {
    const r = JSON.parse(encoded) as Record<string, unknown>;
    const rows = (v: unknown): string[][] =>
      Array.isArray(v) ? v.map((row) => (Array.isArray(row) ? row.map(String) : [])) : [];
    return normalizeSiteContent({
      heroImageUrl: r.hi as string,
      heroTitle: r.ht as string,
      heroText: r.hx as string,
      aboutTitle: r.at as string,
      aboutBody: r.ab as string,
      mission: r.mi as string,
      vision: r.vi as string,
      services: rows(r.sv).map(([title, description, img]) => ({ title, description, imageUrl: img })),
      team: rows(r.tm).map(([name, role, department, bio, img, qualifications, experienceYears, clinicHours, languages]) => ({
        name, role, department, bio, imageUrl: img, qualifications, experienceYears, clinicHours, languages,
      })),
      facilities: rows(r.fc).map(([title, description, img]) => ({ title, description, imageUrl: img })),
      gallery: Array.isArray(r.gl) ? r.gl.map(String) : [],
      faqs: rows(r.fq).map(([question, answer]) => ({ question, answer })),
      insurance: Array.isArray(r.ins) ? r.ins.map(String) : [],
      articles: rows(r.art).map(([title, img, body, date]) => ({ title, imageUrl: img, body, date })),
      mapUrl: r.map as string,
      emergencyPhone: r.em as string,
      contactEmail: r.ce as string,
      hoursText: r.hr as string,
      hiddenSections: Array.isArray(r.hd) ? (r.hd as SiteSectionId[]) : [],
      enabledSections: Array.isArray(r.en) ? (r.en as SiteSectionId[]) : null,
      deliveryAreas: rows(r.da).map(([name, minOrder, fee, branchId]) => ({
        name, minOrder: Number(minOrder) || 0, fee: Number(fee) || 0, branchId: branchId ?? '',
      })),
    });
  } catch {
    return emptySiteContent();
  }
}

function sectionHasContent(content: SiteContent, id: SiteSectionId): boolean {
  switch (id) {
    case 'about': return Boolean(content.aboutBody || content.mission || content.vision);
    case 'services': return content.services.length > 0;
    case 'team': return content.team.length > 0;
    case 'facilities': return content.facilities.length > 0;
    case 'gallery': return content.gallery.length > 0;
    case 'faq': return content.faqs.length > 0;
    case 'insurance': return content.insurance.length > 0;
    case 'blog': return content.articles.length > 0;
    default: return true;
  }
}

/** Effective opt-ins. Legacy stores: sections the owner actually filled
 * stay visible; optional forms (table/custom/generic booking/maps) are
 * OFF until explicitly enabled (محمد 2026-12-27). Hospital booking is
 * core, so legacy hospitals keep it. */
export function effectiveEnabledSections(content: SiteContent, appointments = false): SiteSectionId[] {
  if (content.enabledSections !== null) return content.enabledSections;
  const contentIds: SiteSectionId[] = ['about','services','team','facilities','gallery','faq','insurance','blog'];
  return [
    ...contentIds.filter((id) => sectionHasContent(content, id) && !content.hiddenSections.includes(id)),
    ...(appointments && !content.hiddenSections.includes('booking') ? ['booking' as const] : []),
    'contact',
  ];
}
export function optionalSectionEnabled(content: SiteContent, id: SiteSectionId, appointments = false): boolean {
  return effectiveEnabledSections(content, appointments).includes(id);
}

/** A section shows only when enabled/opted-in and it has content. */
export function siteSectionVisible(content: SiteContent, id: SiteSectionId, appointments = false): boolean {
  if (!optionalSectionEnabled(content, id, appointments)) return false;
  switch (id) {
    case 'about':
      return Boolean(content.aboutBody || content.mission || content.vision);
    case 'services':
      return content.services.length > 0;
    case 'team':
      return content.team.length > 0;
    case 'facilities':
      return content.facilities.length > 0;
    case 'gallery':
      return content.gallery.length > 0;
    case 'faq':
      return content.faqs.length > 0;
    case 'insurance':
      return content.insurance.length > 0;
    case 'blog':
      return content.articles.length > 0;
    case 'booking':
    case 'tableBooking':
    case 'customOrder':
    case 'branchMaps':
    case 'contact':
      return true;
  }
}

/** Doctor/team search by name, specialty/role or department. */
export function filterTeamMembers(team: SiteTeamMember[], query: string): SiteTeamMember[] {
  const q = query.trim().toLowerCase();
  if (!q) return team;
  return team.filter((m) =>
    [m.name, m.role, m.department, m.bio].some((field) => field.toLowerCase().includes(q))
  );
}

export function teamDepartments(team: SiteTeamMember[]): string[] {
  return [...new Set(team.map((m) => m.department.trim()).filter(Boolean))];
}

/** Appointment / booking request (hospital form in the reference). */
export interface AppointmentInput {
  name: string;
  email: string;
  phone: string;
  doctor: string;
  date: string;
  time: string;
  message: string;
}

export function validateAppointment(input: AppointmentInput): string | null {
  if (input.name.trim().length < 2) return 'اكتب اسمك الكامل.';
  if (input.phone.replace(/\D/g, '').length < 9) return 'اكتب رقم جوال صحيحاً.';
  if (input.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    return 'البريد الإلكتروني غير صحيح.';
  }
  if (!input.date) return 'اختر تاريخ الموعد.';
  const day = /^\d{4}-\d{2}-\d{2}$/.test(input.date)
    ? new Date(`${input.date}T00:00:00`) : new Date(NaN);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  if (Number.isNaN(day.getTime()) || day < today) return 'اختر تاريخ موعد صحيحاً من اليوم فصاعداً.';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time)) return 'اختر وقت موعد صحيحاً.';
  return null;
}

export function appointmentWhatsappLines(
  storeName: string,
  branchName: string | null,
  input: AppointmentInput,
  kindAr = 'طلب حجز موعد'
): string[] {
  return [
    `${kindAr} في ${storeName}`,
    ...(branchName ? [`الفرع: ${branchName}`] : []),
    `الاسم: ${input.name.trim()}`,
    ...(input.email.trim() ? [`البريد: ${input.email.trim()}`] : []),
    `الجوال: ${input.phone.trim()}`,
    ...(input.doctor.trim() ? [`الطبيب/القسم: ${input.doctor.trim()}`] : []),
    `التاريخ: ${input.date}`,
    `الوقت: ${input.time}`,
    ...(input.message.trim() ? [`رسالة: ${input.message.trim()}`] : []),
  ];
}

/** URL key for a department/doctor/article subpage (Arabic kept). */
export function siteSlug(value: string): string {
  return value.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'page';
}
export function googleMapEmbedUrl(mapUrl: string, address: string): string {
  const q = address.trim();
  if (q) return `https://www.google.com/maps?q=${encodeURIComponent(q)}&output=embed`;
  return mapUrl ? `https://www.google.com/maps?q=${encodeURIComponent(mapUrl)}&output=embed` : '';
}
