import React, { useEffect, useRef, useState } from 'react';
import {
  CalendarClock,
  Eye,
  EyeOff,
  Globe,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { useTheme } from '../../../contexts/ThemeContext';
import { usePlatform } from '../../../contexts/PlatformContext';
import { useToast } from '../../../contexts/ToastContext';
import { EmptyState } from '../../../components/common/EmptyState';
import type { Organization, StoreProfile } from '../../../types/metjar';
import { t } from '../../../utils/i18n';
import { resolveBusinessType } from '../../../services/businessTypes';
import {
  SITE_LIMITS,
  SITE_SECTION_IDS,
  decodeSiteContent,
  effectiveEnabledSections,
  encodeSiteContent,
  normalizeSiteContent,
  siteLabels,
  type SiteContent,
  type SiteSectionId,
} from '../../../services/siteContent';
import {
  subscribeOrgAppointments,
  updateAppointmentStatus,
  type AppointmentRequest,
  type AppointmentStatus,
} from '../../../services/firestoreDataService';
import { safeTelHref } from '../../../utils/safeLinks';

/**
 * «أقسام موقعك» (محمد 2026-12-26): every organization owner — hospital,
 * restaurant, grocery, bakery, pharmacy — adds their own about text,
 * services, team/doctors, facilities, photos and FAQ here, with a
 * live preview, and it appears on their storefront in clear nav
 * sections without breaking the catalog/cart. Saved in the store
 * palette map (palette.siteJson), so no rules publish is needed.
 */

const inputClass =
  'w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-[#C9A227] focus:ring-4 focus:ring-[#C9A227]/15 dark:border-stone-700 dark:bg-stone-950';
const labelClass = 'mb-1 block text-xs font-black text-stone-600 dark:text-stone-300';

const Field: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  textarea?: boolean;
  dir?: 'ltr' | 'rtl';
}> = ({ label, value, onChange, placeholder, textarea, dir }) => (
  <label className="block">
    <span className={labelClass}>{label}</span>
    {textarea ? (
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        rows={3}
        className={inputClass}
      />
    ) : (
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        dir={dir}
        className={inputClass}
      />
    )}
  </label>
);

export const SiteContentSection: React.FC<{
  org: Organization;
  store: StoreProfile;
  onOpenStorefront: (slug: string) => void;
}> = ({ org, store, onOpenStorefront }) => {
  const { language } = useTheme();
  const { updateStoreProfile } = usePlatform();
  const { showToast } = useToast();
  const profile = resolveBusinessType(org.businessType);
  const labels = siteLabels(profile.id);

  const [content, setContent] = useState<SiteContent>(() =>
    decodeSiteContent(store.palette.siteJson)
  );
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  // Direct studio (محمد 2027-01-01): undo history, phone/desktop
  // preview, drag-to-reorder sections, click-text-to-edit in place.
  const historyRef = useRef<SiteContent[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [previewPhone, setPreviewPhone] = useState(true);
  const dragIdRef = useRef<SiteSectionId | null>(null);

  const edit = (patch: Partial<SiteContent>) => {
    setContent((prev) => {
      historyRef.current = [...historyRef.current.slice(-29), prev];
      return { ...prev, ...patch };
    });
    setCanUndo(true);
    setDirty(true);
  };
  const undo = () => {
    const prev = historyRef.current.pop();
    if (!prev) return;
    setContent(prev);
    setCanUndo(historyRef.current.length > 0);
    setDirty(true);
  };
  const moveSection = (id: SiteSectionId, toId: SiteSectionId) => {
    if (id === toId) return;
    const order = [...enabled];
    const from = order.indexOf(id); const to = order.indexOf(toId);
    if (from < 0 || to < 0) return;
    order.splice(from, 1); order.splice(to, 0, id);
    edit({ enabledSections: order, hiddenSections: SITE_SECTION_IDS.filter((x) => !order.includes(x)) });
  };
  const enabled = effectiveEnabledSections(content, profile.appointments);
  const isEnabled = (id: SiteSectionId) => enabled.includes(id);
  // The organization itself decides (محمد 2026-12-27 correction):
  // flipping a switch saves at once and reflects on its page —
  // no separate save step, no platform-owner control.
  const toggleSection = (id: SiteSectionId) => {
    const turningOn = !isEnabled(id);
    const next = turningOn ? [...enabled, id] : enabled.filter((x) => x !== id);
    const nextContent: SiteContent = {
      ...content,
      enabledSections: next,
      hiddenSections: SITE_SECTION_IDS.filter((x) => !next.includes(x)),
    };
    setContent(nextContent);
    void (async () => {
      setSaving(true);
      try {
        const clean = normalizeSiteContent(nextContent);
        await updateStoreProfile(org.id, {
          palette: { ...store.palette, siteJson: encodeSiteContent(clean) },
        });
        setContent(clean);
        setDirty(false);
        showToast(
          turningOn
            ? t(language, 'ظهر القسم الآن في صفحتك ويراه عميلك.', 'The section now shows on your page.')
            : t(language, 'حُذف القسم من صفحتك ولن يراه عميلك.', 'The section was removed from your page.'),
          'success'
        );
      } catch (err) {
        setContent(content);
        showToast(
          err instanceof Error
            ? err.message
            : t(language, 'تعذر الحفظ، حاول مرة أخرى.', 'Could not save, please try again.'),
          'error'
        );
      } finally {
        setSaving(false);
      }
    })();
  };
  const sectionLabel = (id: SiteSectionId): string => {
    switch (id) {
      case 'about': return t(language, labels.aboutAr, labels.aboutEn);
      case 'services': return t(language, labels.servicesAr, labels.servicesEn);
      case 'team': return t(language, labels.teamAr, labels.teamEn);
      case 'facilities': return t(language, labels.facilitiesAr, labels.facilitiesEn);
      case 'gallery': return t(language, labels.galleryAr, labels.galleryEn);
      case 'booking':
        return profile.appointments
          ? t(language, labels.bookingAr, labels.bookingEn)
          : t(language, 'المناسبات والحجز العام', 'Occasions & general booking');
      case 'faq': return t(language, labels.faqAr, labels.faqEn);
      case 'insurance': return t(language, 'شركات التأمين المعتمدة', 'Approved insurance');
      case 'blog': return t(language, 'المقالات الطبية', 'Health articles');
      case 'tableBooking': return t(language, 'حجز طاولة', 'Table booking');
      case 'customOrder': return t(language, 'طلب خاص ومناسبات', 'Custom & occasion orders');
      case 'branchMaps': return t(language, 'خرائط الفروع', 'Branch maps');
      case 'contact': return t(language, labels.contactAr, labels.contactEn);
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      const clean = normalizeSiteContent(content);
      await updateStoreProfile(org.id, {
        palette: { ...store.palette, siteJson: encodeSiteContent(clean) },
      });
      setContent(clean);
      setDirty(false);
      showToast(
        t(language, 'تم حفظ أقسام موقعك، ويراها عميلك الآن في واجهتك.', 'Saved — your customers see these sections now.'),
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : t(language, 'تعذر الحفظ، حاول مرة أخرى.', 'Could not save, please try again.'),
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const cardClass =
    'rounded-2xl border border-stone-200 bg-white p-5 shadow-sm dark:border-stone-800 dark:bg-stone-900';
  const addButtonClass =
    'inline-flex items-center gap-1.5 rounded-full bg-[#171512] px-4 py-2 text-xs font-black text-white transition hover:bg-[#8A6508] disabled:opacity-40 dark:bg-[#C9A227] dark:text-[#171512]';
  const removeButtonClass =
    'inline-flex items-center gap-1 rounded-full border border-rose-300 px-3 py-1.5 text-xs font-black text-rose-600 transition hover:bg-rose-50 dark:border-rose-900 dark:hover:bg-rose-950/40';

  const sectionHead = (id: SiteSectionId, hint: string) => (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <div>
        <h3 className="text-base font-black">{sectionLabel(id)}</h3>
        <p className="mt-0.5 text-xs leading-6 text-stone-500 dark:text-stone-400">{hint}</p>
      </div>
      <button
        type="button"
        onClick={() => toggleSection(id)}
        className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 px-3.5 py-1.5 text-xs font-black transition hover:border-[#C9A227] dark:border-stone-700"
        aria-pressed={isEnabled(id)}
      >
        {isEnabled(id) ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
        {isEnabled(id)
          ? t(language, 'مفعّل ويظهر للعميل', 'Enabled — visible to customers')
          : t(language, 'غير مفعّل — محذوف من صفحتك', 'Off — removed from your page')}
      </button>
    </div>
  );

  return (
    <div className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
      <div className="space-y-6">
        <div className={cardClass}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-xl font-black">
                <Globe className="h-6 w-6 text-[#8A6508] dark:text-[#C9A227]" />
                {t(language, 'أقسام موقعك', 'Your website sections')}
              </h2>
              <p className="mt-1 max-w-xl text-sm leading-7 text-stone-500 dark:text-stone-400">
                {profile.appointments
                  ? t(language, 'اكتب نبذة المستشفى وخدماته وأطباءه ومرافقه بنفسك، وتظهر في واجهتك بأقسام: الرئيسية، نبذة عنا، الخدمات، أطباء، المرافق، المواعيد، اتصل بنا.', 'Write your hospital about, services, doctors and facilities yourself; they appear as Home, About, Services, Doctors, Facilities, Appointments and Contact.')
                  : t(language, `اكتب نبذتك وخدماتك وفريقك وصورك بنفسك، وتظهر في واجهتك بأقسام واضحة بجانب ${profile.catalogAr} دون أن تكسر متجرك.`, 'Write your about, services, team and photos yourself; they appear in clear sections beside your catalog.')}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
            <button type="button" onClick={undo} disabled={!canUndo}
              className="rounded-full border border-stone-300 px-4 py-3 text-sm font-black disabled:opacity-40 dark:border-stone-700">
              {t(language, '↩ تراجع خطوة', '↩ Undo')}
            </button>
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving || !dirty}
              className="inline-flex items-center gap-2 rounded-full bg-[#C9A227] px-6 py-3 text-sm font-black text-[#171512] shadow transition hover:bg-[#A67F1A] disabled:opacity-40"
            >
              <Save className="h-4 w-4" />
              {saving
                ? t(language, 'جارٍ الحفظ…', 'Saving…')
                : t(language, 'حفظ أقسام الموقع', 'Save website sections')}
            </button>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {[...enabled, ...SITE_SECTION_IDS.filter((id) => !enabled.includes(id))].map((id) => (
              <span
                key={id}
                draggable={isEnabled(id)}
                onDragStart={() => { dragIdRef.current = id; }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => { if (dragIdRef.current) moveSection(dragIdRef.current, id); dragIdRef.current = null; }}
                title={isEnabled(id) ? t(language, 'اسحب لترتيب القسم', 'Drag to reorder') : undefined}
                className={`rounded-full px-3 py-1.5 text-[11px] font-black ${isEnabled(id) ? 'cursor-grab active:cursor-grabbing' : ''} ${
                  !isEnabled(id)
                    ? 'bg-stone-100 text-stone-400 line-through dark:bg-stone-800'
                    : 'bg-[#FAF7F0] text-[#8A6508] dark:bg-stone-800 dark:text-[#C9A227]'
                }`}
              >
                {sectionLabel(id)}
              </span>
            ))}
          </div>
        </div>


        {/* Optional features: off by default, owner opts in (محمد 2026-12-27) */}
        <div className={cardClass}>
          <h3 className="text-base font-black">{t(language, 'أنت تحدد ما يظهر في صفحتك', 'You decide what shows on your page')}</h3>
          <p className="mt-1 text-xs leading-6 text-stone-500 dark:text-stone-400">
            {t(language, 'حجز الطاولة والمناسبات وبقية الأقسام الاختيارية بيدك أنت: شغّل المفتاح فيظهر القسم في صفحتك فوراً، وأطفئه فيُحذف منها ومن قائمة التنقل. يُحفظ تلقائياً دون زر حفظ.', 'Table booking, occasions and the other optional sections are yours: switch one on and it shows on your page at once; switch it off and it is removed. Saved automatically.')}
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {([
              ...(profile.id === 'restaurant' || profile.id === 'buffet'
                ? [{ id: 'tableBooking' as SiteSectionId, hint: t(language, 'نموذج «احجز طاولتك» في صفحتك، ويصلك الحجز واتساب ولوحة الحجوزات.', '“Book your table” form on your page; bookings reach WhatsApp and your dashboard.') }]
                : []),
              ...(profile.customOrder
                ? [{ id: 'customOrder' as SiteSectionId, hint: t(language, 'كيكة مناسبة باسم مكتوب وطلبات خاصة.', 'Occasion cakes and custom orders.') }]
                : []),
              { id: 'booking' as SiteSectionId, hint: profile.appointments
                ? t(language, 'نموذج حجز موعد المريض.', 'Patient appointment form.')
                : t(language, 'نموذج مناسبات وحجز عام (ولائم، حفلات، طلبات خاصة) يصلك واتساب ولوحة الحجوزات.', 'Occasions and general booking form reaching WhatsApp and your dashboard.') },
              ...(profile.id === 'restaurant' || profile.id === 'buffet' || profile.id === 'bakery'
                ? [{ id: 'branchMaps' as SiteSectionId, hint: t(language, 'خريطة Google واتجاهات لكل فرع.', 'Google map and directions per branch.') }]
                : []),
            ]).map((item) => (
              <div key={item.id} className="flex items-start justify-between gap-3 rounded-2xl border border-stone-200 p-4 dark:border-stone-800">
                <div>
                  <div className="text-sm font-black">{sectionLabel(item.id)}</div>
                  <p className="mt-1 text-xs leading-6 text-stone-500 dark:text-stone-400">{item.hint}</p>
                  <p className="mt-1 text-[11px] font-black text-[#8A6508] dark:text-[#C9A227]">
                    {isEnabled(item.id) ? t(language, 'يظهر الآن في صفحتك', 'Showing on your page now') : t(language, 'محذوف من صفحتك', 'Removed from your page')}
                  </p>
                </div>
                <button type="button" role="switch" aria-checked={isEnabled(item.id)}
                  aria-label={`${sectionLabel(item.id)}: ${isEnabled(item.id) ? t(language, 'مفعّل', 'on') : t(language, 'غير مفعّل', 'off')}`}
                  onClick={() => toggleSection(item.id)}
                  className={`relative h-7 w-12 shrink-0 rounded-full transition ${isEnabled(item.id) ? 'bg-[#C9A227]' : 'bg-stone-300 dark:bg-stone-700'}`}>
                  <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${isEnabled(item.id) ? 'start-6' : 'start-1'}`} />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Hero */}
        <div className={cardClass}>
          <h3 className="mb-1 text-base font-black">{t(language, 'الواجهة الكبيرة', 'Hero')}</h3>
          <p className="mb-4 text-xs leading-6 text-stone-500 dark:text-stone-400">
            {t(language, 'صورة وعنوان ونص يراه العميل أول ما يفتح موقعك.', 'The image, title and text customers see first.')}
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={t(language, 'عنوان الواجهة', 'Hero title')}
              value={content.heroTitle}
              onChange={(v) => edit({ heroTitle: v })}
              placeholder={store.name}
            />
            <Field
              label={t(language, 'رابط صورة الواجهة', 'Hero image URL')}
              value={content.heroImageUrl}
              onChange={(v) => edit({ heroImageUrl: v })}
              placeholder="https://…"
              dir="ltr"
            />
            <div className="sm:col-span-2">
              <Field
                label={t(language, 'نص الواجهة', 'Hero text')}
                value={content.heroText}
                onChange={(v) => edit({ heroText: v })}
                textarea
                placeholder={t(language, 'جملة ترحيبية قصيرة بعميلك…', 'A short welcome line…')}
              />
            </div>
          </div>
        </div>

        {/* About */}
        <div className={cardClass}>
          {sectionHead('about', t(language, 'نبذتك ومهمتك ورؤيتك بكلماتك.', 'Your story, mission and vision in your words.'))}
          <div className="grid gap-4">
            <Field
              label={t(language, 'عنوان النبذة', 'About title')}
              value={content.aboutTitle}
              onChange={(v) => edit({ aboutTitle: v })}
              placeholder={t(language, labels.aboutAr, labels.aboutEn)}
            />
            <Field
              label={t(language, 'نبذة عنا', 'About us')}
              value={content.aboutBody}
              onChange={(v) => edit({ aboutBody: v })}
              textarea
              placeholder={t(language, 'من أنتم؟ ومتى بدأتم؟ وما يميزكم؟', 'Who are you, when did you start, what makes you special?')}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label={t(language, 'مهمتنا', 'Our mission')}
                value={content.mission}
                onChange={(v) => edit({ mission: v })}
                textarea
              />
              <Field
                label={t(language, 'رؤيتنا', 'Our vision')}
                value={content.vision}
                onChange={(v) => edit({ vision: v })}
                textarea
              />
            </div>
          </div>
        </div>

        {/* Services */}
        <div className={cardClass}>
          {sectionHead('services', profile.appointments
            ? t(language, 'أقسام المستشفى وخدماته: الأسنان، الباطنية، الطوارئ…', 'Hospital departments: dental, internal medicine, emergency…')
            : t(language, 'خدماتك التي تقدمها بجانب منتجاتك.', 'Services you offer beside your products.'))}
          <div className="space-y-4">
            {content.services.map((service, i) => (
              <div key={i} className="rounded-xl border border-stone-200 p-4 dark:border-stone-800">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field
                    label={t(language, 'اسم الخدمة/القسم', 'Service / department name')}
                    value={service.title}
                    onChange={(v) => edit({ services: content.services.map((s, j) => (j === i ? { ...s, title: v } : s)) })}
                  />
                  <Field
                    label={t(language, 'رابط صورة (اختياري)', 'Image URL (optional)')}
                    value={service.imageUrl}
                    onChange={(v) => edit({ services: content.services.map((s, j) => (j === i ? { ...s, imageUrl: v } : s)) })}
                    placeholder="https://…"
                    dir="ltr"
                  />
                  <div className="sm:col-span-2">
                    <Field
                      label={t(language, 'وصف قصير', 'Short description')}
                      value={service.description}
                      onChange={(v) => edit({ services: content.services.map((s, j) => (j === i ? { ...s, description: v } : s)) })}
                      textarea
                    />
                  </div>
                </div>
                <button
                  type="button"
                  className={`${removeButtonClass} mt-3`}
                  onClick={() => edit({ services: content.services.filter((_, j) => j !== i) })}
                >
                  <Trash2 className="h-3.5 w-3.5" /> {t(language, 'حذف الخدمة', 'Remove service')}
                </button>
              </div>
            ))}
            <button
              type="button"
              className={addButtonClass}
              disabled={content.services.length >= SITE_LIMITS.services}
              onClick={() => edit({ services: [...content.services, { title: '', description: '', imageUrl: '' }] })}
            >
              <Plus className="h-4 w-4" /> {t(language, 'أضف خدمة', 'Add a service')}
            </button>
          </div>
        </div>

        {/* Team / doctors */}
        <div className={cardClass}>
          {sectionHead('team', profile.appointments
            ? t(language, 'أطباؤك يُدارون من قسم «الأطباء» في القائمة، ويرتبط كل طبيب بقسمه من «الأقسام».', 'Your doctors are managed from Doctors in the menu, each linked to a department.')
            : t(language, 'بطاقة لكل فرد من فريقك: صورة ومسمى ونبذة.', 'A card per team member: photo, title and bio.'))}
          {profile.appointments ? (
            <div className="rounded-2xl border border-[#C9A227]/50 bg-[#FAF7F0] p-4 text-sm leading-7 dark:bg-stone-950">
              {t(language, 'لإضافة طبيب أو تعديله افتح «الأطباء» من القائمة، ولأقسام المستشفى افتح «الأقسام». الأطباء الذين أضفتهم هنا سابقاً ما زالوا يظهرون في موقعك، ولا يظهر الطبيب مرتين.', 'To add or edit a doctor open Doctors in the menu; for departments open Departments. Doctors you added here before still appear on your site, never twice.')}
              {content.team.filter((m) => m.name).length > 0 && (
                <span className="mt-1 block font-black">
                  {t(language, `أطباء مضافون هنا سابقاً: ${content.team.filter((m) => m.name).map((m) => m.name).join('، ')}`, 'Doctors previously added here are listed on your site.')}
                </span>
              )}
            </div>
          ) : (
          <>
          <div className="space-y-4">
            {content.team.map((member, i) => (
              <div key={i} className="rounded-xl border border-stone-200 p-4 dark:border-stone-800">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field
                    label={profile.appointments ? t(language, 'اسم الطبيب', 'Doctor name') : t(language, 'الاسم', 'Name')}
                    value={member.name}
                    onChange={(v) => edit({ team: content.team.map((m, j) => (j === i ? { ...m, name: v } : m)) })}
                  />
                  <Field
                    label={profile.appointments ? t(language, 'التخصص', 'Specialty') : t(language, 'المسمى', 'Job title')}
                    value={member.role}
                    onChange={(v) => edit({ team: content.team.map((m, j) => (j === i ? { ...m, role: v } : m)) })}
                    placeholder={profile.appointments ? t(language, 'مثال: استشاري طب الأسنان', 'e.g. Consultant dentist') : undefined}
                  />
                  <Field
                    label={t(language, 'القسم', 'Department')}
                    value={member.department}
                    onChange={(v) => edit({ team: content.team.map((m, j) => (j === i ? { ...m, department: v } : m)) })}
                    placeholder={profile.appointments ? t(language, 'مثال: عيادة الأسنان', 'e.g. Dental clinic') : undefined}
                  />
                  <Field
                    label={t(language, 'رابط الصورة (اختياري)', 'Photo URL (optional)')}
                    value={member.imageUrl}
                    onChange={(v) => edit({ team: content.team.map((m, j) => (j === i ? { ...m, imageUrl: v } : m)) })}
                    placeholder="https://…"
                    dir="ltr"
                  />
                  <div className="sm:col-span-2">
                    <Field
                      label={profile.appointments ? t(language, 'نبذة وملف شخصي', 'Bio & profile') : t(language, 'نبذة قصيرة', 'Short bio')}
                      value={member.bio}
                      onChange={(v) => edit({ team: content.team.map((m, j) => (j === i ? { ...m, bio: v } : m)) })}
                      textarea
                    />
                  </div>
                  {profile.appointments && (<>
                    <Field label={t(language, 'المؤهلات', 'Qualifications')} value={member.qualifications ?? ''}
                      onChange={(v) => edit({ team: content.team.map((m, j) => (j === i ? { ...m, qualifications: v } : m)) })}
                      placeholder={t(language, 'مثال: بكالوريوس طب، زمالة…', 'e.g. MBBS, fellowship…')} />
                    <Field label={t(language, 'سنوات الخبرة', 'Years of experience')} value={member.experienceYears ?? ''}
                      onChange={(v) => edit({ team: content.team.map((m, j) => (j === i ? { ...m, experienceYears: v } : m)) })} placeholder="10" />
                    <Field label={t(language, 'مواعيد العيادة', 'Clinic hours')} value={member.clinicHours ?? ''}
                      onChange={(v) => edit({ team: content.team.map((m, j) => (j === i ? { ...m, clinicHours: v } : m)) })}
                      placeholder={t(language, 'مثال: الأحد–الخميس 9ص–5م', 'e.g. Sun–Thu 9am–5pm')} />
                    <Field label={t(language, 'اللغات', 'Languages')} value={member.languages ?? ''}
                      onChange={(v) => edit({ team: content.team.map((m, j) => (j === i ? { ...m, languages: v } : m)) })}
                      placeholder={t(language, 'العربية، الإنجليزية', 'Arabic, English')} />
                  </>)}
                </div>
                <button
                  type="button"
                  className={`${removeButtonClass} mt-3`}
                  onClick={() => edit({ team: content.team.filter((_, j) => j !== i) })}
                >
                  <Trash2 className="h-3.5 w-3.5" /> {t(language, 'حذف', 'Remove')}
                </button>
              </div>
            ))}
            <button
              type="button"
              className={addButtonClass}
              disabled={content.team.length >= SITE_LIMITS.team}
              onClick={() => edit({ team: [...content.team, { name: '', role: '', department: '', bio: '', imageUrl: '' }] })}
            >
              <Plus className="h-4 w-4" />
              {profile.appointments ? t(language, 'أضف طبيباً', 'Add a doctor') : t(language, 'أضف عضو فريق', 'Add a team member')}
            </button>
          </div>
          </>
          )}
        </div>

        {/* Facilities */}
        <div className={cardClass}>
          {sectionHead('facilities', profile.appointments
            ? t(language, 'الطوارئ، المختبر، الأشعة، غرف التنويم…', 'Emergency, lab, radiology, inpatient rooms…')
            : t(language, 'مرافق مكانك وصالتك وتجهيزاتك.', 'Your place, hall and equipment.'))}
          <div className="space-y-4">
            {content.facilities.map((facility, i) => (
              <div key={i} className="rounded-xl border border-stone-200 p-4 dark:border-stone-800">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field
                    label={t(language, 'اسم المرفق', 'Facility name')}
                    value={facility.title}
                    onChange={(v) => edit({ facilities: content.facilities.map((f, j) => (j === i ? { ...f, title: v } : f)) })}
                  />
                  <Field
                    label={t(language, 'رابط صورة (اختياري)', 'Image URL (optional)')}
                    value={facility.imageUrl}
                    onChange={(v) => edit({ facilities: content.facilities.map((f, j) => (j === i ? { ...f, imageUrl: v } : f)) })}
                    placeholder="https://…"
                    dir="ltr"
                  />
                  <div className="sm:col-span-2">
                    <Field
                      label={t(language, 'وصف قصير', 'Short description')}
                      value={facility.description}
                      onChange={(v) => edit({ facilities: content.facilities.map((f, j) => (j === i ? { ...f, description: v } : f)) })}
                      textarea
                    />
                  </div>
                </div>
                <button
                  type="button"
                  className={`${removeButtonClass} mt-3`}
                  onClick={() => edit({ facilities: content.facilities.filter((_, j) => j !== i) })}
                >
                  <Trash2 className="h-3.5 w-3.5" /> {t(language, 'حذف المرفق', 'Remove facility')}
                </button>
              </div>
            ))}
            <button
              type="button"
              className={addButtonClass}
              disabled={content.facilities.length >= SITE_LIMITS.facilities}
              onClick={() => edit({ facilities: [...content.facilities, { title: '', description: '', imageUrl: '' }] })}
            >
              <Plus className="h-4 w-4" /> {t(language, 'أضف مرفقاً', 'Add a facility')}
            </button>
          </div>
        </div>

        {/* Gallery */}
        <div className={cardClass}>
          {sectionHead('gallery', t(language, 'روابط صور مكانك ومنتجاتك وفريقك.', 'Photo links of your place, products and team.'))}
          <div className="space-y-3">
            {content.gallery.map((url, i) => (
              <div key={i} className="flex items-end gap-2">
                <div className="flex-1">
                  <Field
                    label={`${t(language, 'رابط صورة', 'Image URL')} ${i + 1}`}
                    value={url}
                    onChange={(v) => edit({ gallery: content.gallery.map((g, j) => (j === i ? v : g)) })}
                    placeholder="https://…"
                    dir="ltr"
                  />
                </div>
                <button
                  type="button"
                  className={removeButtonClass}
                  onClick={() => edit({ gallery: content.gallery.filter((_, j) => j !== i) })}
                >
                  <Trash2 className="h-3.5 w-3.5" /> {t(language, 'حذف', 'Remove')}
                </button>
              </div>
            ))}
            <button
              type="button"
              className={addButtonClass}
              disabled={content.gallery.length >= SITE_LIMITS.gallery}
              onClick={() => edit({ gallery: [...content.gallery, ''] })}
            >
              <Plus className="h-4 w-4" /> {t(language, 'أضف صورة', 'Add a photo')}
            </button>
          </div>
        </div>

        {/* FAQ */}
        <div className={cardClass}>
          {sectionHead('faq', t(language, 'أسئلة عملائك المتكررة وإجاباتها.', 'Your customers’ repeated questions and answers.'))}
          <div className="space-y-4">
            {content.faqs.map((faq, i) => (
              <div key={i} className="rounded-xl border border-stone-200 p-4 dark:border-stone-800">
                <div className="grid gap-3">
                  <Field
                    label={t(language, 'السؤال', 'Question')}
                    value={faq.question}
                    onChange={(v) => edit({ faqs: content.faqs.map((f, j) => (j === i ? { ...f, question: v } : f)) })}
                  />
                  <Field
                    label={t(language, 'الإجابة', 'Answer')}
                    value={faq.answer}
                    onChange={(v) => edit({ faqs: content.faqs.map((f, j) => (j === i ? { ...f, answer: v } : f)) })}
                    textarea
                  />
                </div>
                <button
                  type="button"
                  className={`${removeButtonClass} mt-3`}
                  onClick={() => edit({ faqs: content.faqs.filter((_, j) => j !== i) })}
                >
                  <Trash2 className="h-3.5 w-3.5" /> {t(language, 'حذف السؤال', 'Remove question')}
                </button>
              </div>
            ))}
            <button
              type="button"
              className={addButtonClass}
              disabled={content.faqs.length >= SITE_LIMITS.faqs}
              onClick={() => edit({ faqs: [...content.faqs, { question: '', answer: '' }] })}
            >
              <Plus className="h-4 w-4" /> {t(language, 'أضف سؤالاً', 'Add a question')}
            </button>
          </div>
        </div>

        {profile.appointments && (
          <div className={cardClass}>
            {sectionHead('insurance', t(language, 'اكتب اسم كل شركة تأمين تتعاملون معها، وتظهر للمراجع في موقعك.', 'List each insurer you work with; patients see them on your site.'))}
            <div className="space-y-3">
              {content.insurance.map((name, i) => (
                <div key={i} className="flex items-end gap-2">
                  <div className="flex-1"><Field label={t(language, 'شركة التأمين', 'Insurer')} value={name}
                    onChange={(v) => edit({ insurance: content.insurance.map((x, j) => (j === i ? v : x)) })} /></div>
                  <button type="button" className={removeButtonClass}
                    onClick={() => edit({ insurance: content.insurance.filter((_, j) => j !== i) })}>
                    <Trash2 className="h-3.5 w-3.5" /> {t(language, 'حذف', 'Remove')}
                  </button>
                </div>
              ))}
              <button type="button" className={addButtonClass} disabled={content.insurance.length >= SITE_LIMITS.insurance}
                onClick={() => edit({ insurance: [...content.insurance, ''] })}>
                <Plus className="h-4 w-4" /> {t(language, 'أضف شركة تأمين', 'Add an insurer')}
              </button>
            </div>
          </div>
        )}

        {profile.appointments && (
          <div className={cardClass}>
            {sectionHead('blog', t(language, 'انشر مقالاً توعوياً بعنوان وصورة ونص، وله صفحة مستقلة في موقعك.', 'Publish a health article with title, photo and text; it gets its own page.'))}
            <div className="space-y-4">
              {content.articles.map((a, i) => (
                <div key={i} className="rounded-xl border border-stone-200 p-4 dark:border-stone-800">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label={t(language, 'عنوان المقال', 'Article title')} value={a.title}
                      onChange={(v) => edit({ articles: content.articles.map((x, j) => (j === i ? { ...x, title: v } : x)) })} />
                    <Field label={t(language, 'رابط الصورة (اختياري)', 'Photo URL (optional)')} value={a.imageUrl} dir="ltr" placeholder="https://…"
                      onChange={(v) => edit({ articles: content.articles.map((x, j) => (j === i ? { ...x, imageUrl: v } : x)) })} />
                    <div className="sm:col-span-2">
                      <Field label={t(language, 'نص المقال', 'Article text')} value={a.body} textarea
                        onChange={(v) => edit({ articles: content.articles.map((x, j) => (j === i ? { ...x, body: v } : x)) })} />
                    </div>
                  </div>
                  <button type="button" className={`${removeButtonClass} mt-3`}
                    onClick={() => edit({ articles: content.articles.filter((_, j) => j !== i) })}>
                    <Trash2 className="h-3.5 w-3.5" /> {t(language, 'حذف المقال', 'Remove article')}
                  </button>
                </div>
              ))}
              <button type="button" className={addButtonClass} disabled={content.articles.length >= SITE_LIMITS.articles}
                onClick={() => edit({ articles: [...content.articles, { title: '', imageUrl: '', body: '', date: new Date().toISOString().slice(0, 10) }] })}>
                <Plus className="h-4 w-4" /> {t(language, 'انشر مقالاً جديداً', 'New article')}
              </button>
            </div>
          </div>
        )}

        {/* Contact */}
        <div className={cardClass}>
          {sectionHead('contact', profile.appointments
            ? t(language, 'ساعات العمل ورقم الطوارئ وبريد التواصل؛ عنوان الفرع وهاتفه من قسم الفروع.', 'Hours, emergency number and email; branch address/phone come from Branches.')
            : t(language, 'ساعات العمل وبريد التواصل؛ عنوان الفرع وهاتفه من قسم الفروع.', 'Hours and contact email; branch address/phone come from Branches.'))}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={t(language, 'ساعات العمل', 'Working hours')}
              value={content.hoursText}
              onChange={(v) => edit({ hoursText: v })}
              placeholder={t(language, 'مثال: السبت–الخميس 9ص–10م', 'e.g. Sat–Thu 9am–10pm')}
            />
            <Field
              label={t(language, 'بريد التواصل', 'Contact email')}
              value={content.contactEmail}
              onChange={(v) => edit({ contactEmail: v })}
              placeholder="info@example.com"
              dir="ltr"
            />
            <Field
              label={t(language, 'رابط موقعك في خرائط Google (اختياري)', 'Google Maps link (optional)')}
              value={content.mapUrl}
              onChange={(v) => edit({ mapUrl: v })}
              placeholder="https://maps.app.goo.gl/…"
              dir="ltr"
            />
            {profile.appointments && (
              <Field
                label={t(language, 'رقم الطوارئ', 'Emergency number')}
                value={content.emergencyPhone}
                onChange={(v) => edit({ emergencyPhone: v })}
                placeholder="9200xxxxx"
                dir="ltr"
              />
            )}
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-stone-200 pt-4 dark:border-stone-800">
            <span className="text-sm font-black">{sectionLabel('booking')}</span>
            <button
              type="button"
              onClick={() => toggleSection('booking')}
              className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 px-3.5 py-1.5 text-xs font-black transition hover:border-[#C9A227] dark:border-stone-700"
              aria-pressed={isEnabled('booking')}
            >
              {isEnabled('booking') ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
              {isEnabled('booking')
                ? t(language, 'مفعّل ويظهر للعميل', 'Enabled — visible to customers')
                : t(language, 'غير مفعّل — محذوف من صفحتك', 'Off — removed from your page')}
            </button>
            <span className="text-xs text-stone-500 dark:text-stone-400">
              {profile.appointments
                ? t(language, 'نموذج حجز موعد كامل داخل موقعك يصلك واتساب ولوحة المواعيد.', 'A full appointment form on your site reaching WhatsApp and the appointments dashboard.')
                : t(language, 'نموذج طلب وحجز داخل موقعك يصلك واتساب الفرع.', 'A request/booking form on your site reaching branch WhatsApp.')}
            </span>
          </div>
        </div>
      </div>

      {/* Live preview */}
      <div className="xl:sticky xl:top-6 xl:self-start">
        <div className={`mx-auto overflow-hidden rounded-[1.6rem] border border-stone-200 bg-white shadow-xl transition-all dark:border-stone-800 dark:bg-stone-900 ${previewPhone ? 'max-w-[390px]' : 'max-w-none'}`}>
          <div className="flex items-center justify-between gap-2 border-b border-stone-200 px-5 py-3 dark:border-stone-800">
            <span className="text-sm font-black">{t(language, 'معاينة فورية — انقر النص وعدّله في مكانه', 'Live preview — click text to edit')}</span>
            <span className="flex gap-1" role="group" aria-label={t(language, 'حجم المعاينة', 'Preview size')}>
              <button type="button" aria-pressed={previewPhone} onClick={() => setPreviewPhone(true)}
                className={`rounded-full px-3 py-1 text-[11px] font-black ${previewPhone ? 'bg-[#171512] text-white' : 'border border-stone-300 dark:border-stone-700'}`}>📱 {t(language, 'جوال', 'Phone')}</button>
              <button type="button" aria-pressed={!previewPhone} onClick={() => setPreviewPhone(false)}
                className={`rounded-full px-3 py-1 text-[11px] font-black ${!previewPhone ? 'bg-[#171512] text-white' : 'border border-stone-300 dark:border-stone-700'}`}>🖥 {t(language, 'واسع', 'Wide')}</button>
            </span>
            <button
              type="button"
              onClick={() => onOpenStorefront(store.slug)}
              className="text-xs font-black text-[#8A6508] underline-offset-4 hover:underline dark:text-[#C9A227]"
            >
              {t(language, 'افتح موقعك', 'Open your site')}
            </button>
          </div>
          <div className="bg-[#171512] px-5 py-4 text-white">
            <div className="flex items-center gap-3">
              {store.logoDataUrl ? (
                <img src={store.logoDataUrl} alt={store.name} className="h-10 w-10 rounded-full bg-white object-contain p-1" />
              ) : (
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#C9A227] font-black text-[#171512]">
                  {store.name.trim().slice(0, 1)}
                </span>
              )}
              <span className="font-black">{store.name}</span>
            </div>
            <nav className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-bold text-stone-300" aria-label={t(language, 'أقسام الموقع', 'Site sections')}>
              <span>{t(language, 'الرئيسية', 'Home')}</span>
              {enabled.map((id) => (
                <span key={id}>{sectionLabel(id)}</span>
              ))}
            </nav>
          </div>
          {content.heroImageUrl ? (
            <img src={content.heroImageUrl} alt="" referrerPolicy="no-referrer" className="h-44 w-full object-cover" />
          ) : null}
          <div className="space-y-4 px-5 py-5">
            <div>
              <h4 className="text-xl font-black outline-none focus:ring-2 focus:ring-[#C9A227] rounded" contentEditable suppressContentEditableWarning
                aria-label={t(language, 'عنوان الواجهة — انقر وعدّل', 'Hero title — click to edit')}
                onBlur={(e) => edit({ heroTitle: e.currentTarget.textContent?.trim() ?? '' })}>{content.heroTitle || store.name}</h4>
              <p className="mt-1 rounded text-sm leading-7 text-stone-500 outline-none focus:ring-2 focus:ring-[#C9A227] dark:text-stone-400"
                contentEditable suppressContentEditableWarning
                aria-label={t(language, 'نص الواجهة — انقر وعدّل', 'Hero text — click to edit')}
                onBlur={(e) => edit({ heroText: e.currentTarget.textContent?.trim() ?? '' })}>
                {content.heroText || store.description || t(language, 'نص واجهتك يظهر هنا أثناء الكتابة.', 'Your hero text appears here as you type.')}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <span className="rounded-full bg-[#C9A227] px-4 py-2 text-xs font-black text-[#171512]">
                  {profile.appointments ? t(language, 'احجز موعدك', 'Book an appointment') : t(language, 'اطلب الآن', 'Order now')}
                </span>
                <span className="rounded-full border border-stone-300 px-4 py-2 text-xs font-black dark:border-stone-700">
                  {t(language, labels.exploreAr, labels.exploreEn)}
                </span>
              </div>
            </div>
            {content.aboutBody && isEnabled('about') && (
              <div>
                <h5 className="font-black text-[#8A6508] dark:text-[#C9A227]">{content.aboutTitle || sectionLabel('about')}</h5>
                <p className="mt-1 line-clamp-3 text-sm leading-7 text-stone-500 dark:text-stone-400">{content.aboutBody}</p>
              </div>
            )}
            {content.services.length > 0 && isEnabled('services') && (
              <div>
                <h5 className="font-black text-[#8A6508] dark:text-[#C9A227]">{sectionLabel('services')}</h5>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {content.services.filter((s) => s.title).slice(0, 4).map((s, i) => (
                    <div key={i} className="rounded-xl bg-[#FAF7F0] p-3 text-xs font-black dark:bg-stone-800">{s.title}</div>
                  ))}
                </div>
              </div>
            )}
            {content.team.length > 0 && isEnabled('team') && (
              <div>
                <h5 className="font-black text-[#8A6508] dark:text-[#C9A227]">{sectionLabel('team')}</h5>
                <div className="mt-2 space-y-2">
                  {content.team.filter((m) => m.name).slice(0, 3).map((m, i) => (
                    <div key={i} className="flex items-center gap-3 rounded-xl bg-[#FAF7F0] p-3 dark:bg-stone-800">
                      {m.imageUrl ? (
                        <img src={m.imageUrl} alt={m.name} referrerPolicy="no-referrer" className="h-10 w-10 rounded-full object-cover" />
                      ) : (
                        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#171512] font-black text-[#C9A227]">
                          {m.name.trim().slice(0, 1)}
                        </span>
                      )}
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-black">{m.name}</span>
                        <span className="block truncate text-xs text-stone-500 dark:text-stone-400">
                          {[m.role, m.department].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <p className="rounded-xl border border-dashed border-[#C9A227]/60 bg-[#FAF7F0] px-4 py-3 text-xs font-bold leading-6 text-[#8A6508] dark:bg-stone-800 dark:text-[#C9A227]">
              {dirty
                ? t(language, 'عندك تعديلات لم تُحفظ بعد؛ اضغط «حفظ أقسام الموقع».', 'You have unsaved edits; press Save.')
                : t(language, 'كل قسم تكتبه هنا يظهر في موقعك بعد الحفظ.', 'Everything you write here appears on your site after saving.')}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, { ar: string; en: string }> = {
  pending: { ar: 'بانتظار التأكيد', en: 'Awaiting confirmation' },
  confirmed: { ar: 'مؤكد', en: 'Confirmed' },
  cancelled: { ar: 'ملغي', en: 'Cancelled' },
  completed: { ar: 'مكتمل', en: 'Completed' },
};

/** Hospital appointments inbox. Until the prepared appointments
 * rules are published (محمد's approval), requests arrive on branch
 * WhatsApp and this list explains that honestly. */
export const AppointmentsSection: React.FC<{ org: Organization; embedded?: boolean }> = ({ org, embedded }) => {
  const { language } = useTheme();
  const isHospital = resolveBusinessType(org.businessType).appointments;
  const { showToast } = useToast();
  const [items, setItems] = useState<AppointmentRequest[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      return subscribeOrgAppointments(
        org.id,
        (list) => { setItems(list); setError(''); },
        (err) => setError(err.message)
      );
    } catch {
      setError(t(language, 'تعذر تحميل طلبات المواعيد الآن.', 'Could not load appointment requests now.'));
      return undefined;
    }
    // language only affects the fallback message text
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [org.id]);

  const setStatus = async (item: AppointmentRequest, status: AppointmentStatus) => {
    try {
      await updateAppointmentStatus(org.id, item.id, status);
      showToast(t(language, 'تم تحديث حالة الموعد.', 'Appointment status updated.'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        {!embedded && (
        <h2 className="flex items-center gap-2 text-xl font-black">
          <CalendarClock className="h-6 w-6 text-[#8A6508] dark:text-[#C9A227]" />
          {t(language, 'طلبات المواعيد', 'Appointment requests')}
        </h2>
        )}
        <p className="mt-1 text-sm leading-7 text-stone-500 dark:text-stone-400">
          {t(language, isHospital ? 'طلبات حجز المواعيد من موقعك. الموعد لا يُعدّ مؤكداً إلا بعد تأكيدك أنت للمريض.' : 'طلبات حجز الطاولات والرسائل من موقعك. الحجز لا يُعدّ مؤكداً إلا بعد تأكيدك أنت للضيف.', isHospital ? 'Booking requests from your site. An appointment is only confirmed once you confirm it with the patient.' : 'Table bookings and messages from your site. A booking is only confirmed once you confirm it with the guest.')}
        </p>
      </div>
      {error && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-bold leading-7 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200" role="status">
          {error}
        </div>
      )}
      {!error && items.length === 0 && (
        <EmptyState
          icon={CalendarClock}
          title={t(language, isHospital ? 'لا طلبات مواعيد بعد' : 'لا طلبات حجز بعد', isHospital ? 'No appointment requests yet' : 'No booking requests yet')}
          description={t(language, isHospital ? 'عندما يملأ مريض نموذج الحجز في موقعك سيظهر طلبه هنا ويصلك واتساب الفرع.' : 'عندما يحجز عميل طاولة من موقعك سيظهر طلبه هنا ويصلك واتساب الفرع.', isHospital ? 'When a patient fills the booking form on your site, the request appears here and on branch WhatsApp.' : 'When a customer books a table on your site, the request appears here and on branch WhatsApp.')}
        />
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        {items.map((item) => (
          <article key={item.id} className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm dark:border-stone-800 dark:bg-stone-900">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-black">{item.name}</h3>
                <p className="mt-0.5 text-xs font-bold text-stone-500 dark:text-stone-400">
                  {[item.doctor, item.branchName].filter(Boolean).join(' · ')}
                </p>
              </div>
              <span className="rounded-full bg-[#FAF7F0] px-3 py-1.5 text-[11px] font-black text-[#8A6508] dark:bg-stone-800 dark:text-[#C9A227]">
                {t(language, APPOINTMENT_STATUS_LABELS[item.status].ar, APPOINTMENT_STATUS_LABELS[item.status].en)}
              </span>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs font-black text-stone-400">{t(language, 'التاريخ والوقت', 'Date & time')}</dt>
                <dd className="mt-0.5 font-bold" dir="ltr">{item.date} · {item.time}</dd>
              </div>
              <div>
                <dt className="text-xs font-black text-stone-400">{t(language, 'الجوال', 'Phone')}</dt>
                <dd className="mt-0.5 font-bold" dir="ltr">
                  <a href={safeTelHref(item.phone)} className="hover:text-[#8A6508]">{item.phone}</a>
                </dd>
              </div>
              {item.email && (
                <div className="col-span-2">
                  <dt className="text-xs font-black text-stone-400">{t(language, 'البريد', 'Email')}</dt>
                  <dd className="mt-0.5 font-bold" dir="ltr">{item.email}</dd>
                </div>
              )}
              {item.message && (
                <div className="col-span-2">
                  <dt className="text-xs font-black text-stone-400">{t(language, isHospital ? 'رسالة المريض' : 'ملاحظة الضيف', isHospital ? 'Patient message' : 'Guest note')}</dt>
                  <dd className="mt-0.5 leading-7">{item.message}</dd>
                </div>
              )}
            </dl>
            <div className="mt-4 flex flex-wrap gap-2">
              {(['confirmed', 'completed', 'cancelled'] as AppointmentStatus[])
                .filter((status) => status !== item.status)
                .map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => void setStatus(item, status)}
                    className="rounded-full border border-stone-300 px-4 py-2 text-xs font-black transition hover:border-[#C9A227] dark:border-stone-700"
                  >
                    {t(language, APPOINTMENT_STATUS_LABELS[status].ar, APPOINTMENT_STATUS_LABELS[status].en)}
                  </button>
                ))}
              <a
                href={`https://wa.me/${item.phone.replace(/\D/g, '').replace(/^0/, '966')}`}
                target="_blank"
                rel="noreferrer"
                className="rounded-full bg-[#171512] px-4 py-2 text-xs font-black text-white transition hover:bg-[#8A6508] dark:bg-[#C9A227] dark:text-[#171512]"
              >
                {t(language, isHospital ? 'واتساب المريض' : 'واتساب الضيف', isHospital ? 'WhatsApp patient' : 'WhatsApp guest')}
              </a>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
};
