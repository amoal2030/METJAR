import React, { useMemo, useState } from 'react';
import {
  Building2,
  CalendarClock,
  ChevronDown,
  Clock,
  HeartPulse,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Search,
  Siren,
  Stethoscope,
  Target,
  Eye,
  Users,
} from 'lucide-react';
import type { Branch, Language } from '../../types/metjar';
import { t } from '../../utils/i18n';
import type { BusinessTypeProfile } from '../../services/businessTypes';
import {
  appointmentWhatsappLines,
  filterTeamMembers,
  siteLabels,
  siteSectionVisible,
  teamDepartments,
  validateAppointment,
  type AppointmentInput,
  type SiteContent,
  type SiteTeamMember,
} from '../../services/siteContent';
import { createAppointmentRequest } from '../../services/firestoreDataService';
import { Modal } from '../../components/common/Modal';
import { safeMailtoHref, safeTelHref } from '../../utils/safeLinks';
import { HospitalExtras, HospitalSubPage, rememberBooking } from './HospitalExtras';
import { extractStoreSubRoute, storefrontSubPath } from '../../utils/storefrontRouting';
import { siteSlug } from '../../services/siteContent';

/**
 * Editable website sections on the customer storefront (محمد
 * 2026-12-26, reference hospital site): about/mission/vision,
 * services/departments, doctors/team with search + profile + book,
 * facilities, gallery, FAQ and a full booking form. Same sections
 * for every business type with its own wording; a hospital has no
 * catalog/cart, other types keep theirs untouched.
 */

export interface SiteSectionsProps {
  content: SiteContent;
  profile: BusinessTypeProfile;
  language: Language;
  orgId: string;
  storeName: string;
  branch: Branch | null;
  whatsappNumber: string;
  orderBase: number;
  onToast: (message: string, type: 'success' | 'error') => void;
  /** Which group to render: info sections or the booking form, so
   * the storefront can place booking where its nav expects it. */
  part: 'info' | 'booking';
  storeSlug: string;
}

const heading = (title: string, sub?: string) => (
  <div className="mb-8 text-center">
    <h2 className="text-3xl font-black tracking-tight text-store-accent-ink dark:text-store-accent sm:text-4xl">
      {title}
    </h2>
    <div className="mx-auto mt-3 h-1 w-16 rounded-full bg-store-accent" aria-hidden="true" />
    {sub ? (
      <p className="mx-auto mt-3 max-w-2xl text-sm leading-8 text-[#6B6252] dark:text-stone-400">{sub}</p>
    ) : null}
  </div>
);

export const SiteSections: React.FC<SiteSectionsProps> = ({
  content,
  profile,
  language,
  orgId,
  storeName,
  branch,
  whatsappNumber,
  orderBase,
  onToast,
  part,
  storeSlug,
}) => {
  const labels = siteLabels(profile.id);
  const [teamQuery, setTeamQuery] = useState('');
  const [department, setDepartment] = useState('all');
  const [profileMember, setProfileMember] = useState<SiteTeamMember | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [booking, setBooking] = useState<AppointmentInput>({
    name: '', email: '', phone: '', doctor: '', date: '', time: '', message: '',
  });
  const [bookingBusy, setBookingBusy] = useState(false);
  const [bookingDone, setBookingDone] = useState('');

  const departments = useMemo(() => teamDepartments(content.team), [content.team]);
  const visibleTeam = useMemo(
    () =>
      filterTeamMembers(content.team, teamQuery).filter(
        (m) => department === 'all' || m.department === department
      ),
    [content.team, teamQuery, department]
  );

  const scrollToBooking = (doctorName?: string) => {
    if (doctorName) setBooking((prev) => ({ ...prev, doctor: doctorName }));
    setProfileMember(null);
    document
      .getElementById('store-booking')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const submitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    const error = validateAppointment(booking);
    if (error) {
      onToast(error, 'error');
      return;
    }
    if (!branch) {
      onToast(
        t(language, 'لا يوجد فرع مفتوح حالياً لاستقبال الحجز.', 'No open branch to receive bookings right now.'),
        'error'
      );
      return;
    }
    setBookingBusy(true);
    let savedToDashboard = false;
    try {
      await createAppointmentRequest({
        orgId,
        branchId: branch.id,
        branchName: branch.name,
        name: booking.name,
        email: booking.email,
        phone: booking.phone,
        doctor: booking.doctor,
        date: booking.date,
        time: booking.time,
        message: booking.message,
      });
      savedToDashboard = true;
    } catch {
      // Prepared appointments rules not published yet: WhatsApp below
      // still carries the request; never claim a saved booking.
      savedToDashboard = false;
    } finally {
      setBookingBusy(false);
    }
    const lines = appointmentWhatsappLines(
      storeName,
      branch.name,
      booking,
      profile.appointments ? 'طلب حجز موعد' : 'طلب حجز'
    );
    if (whatsappNumber) {
      window.open(
        `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(lines.join('\n'))}`,
        '_blank',
        'noopener,noreferrer'
      );
    } else if (branch.phone) {
      const href = safeTelHref(branch.phone); if (href) window.location.href = href;
    }
    const done = savedToDashboard
      ? t(
          language,
          profile.appointments
            ? 'وصل طلب حجزك إلى لوحة المستشفى وواتساب الفرع. الموعد يُعدّ مؤكداً بعد رد المستشفى عليك.'
            : 'وصل طلبك إلى لوحة المؤسسة وواتساب الفرع، وسيؤكدونه لك.',
          'Your request reached the dashboard and branch WhatsApp; it is confirmed once they reply.'
        )
      : t(
          language,
          profile.appointments
            ? 'أُرسل طلب حجزك إلى واتساب الفرع. الموعد يُعدّ مؤكداً بعد رد المستشفى عليك.'
            : 'أُرسل طلبك إلى واتساب الفرع، وسيؤكدونه لك.',
          'Your request was sent to branch WhatsApp; it is confirmed once they reply.'
        );
    rememberBooking(orgId, { doctor: booking.doctor, date: booking.date, time: booking.time, name: booking.name, phone: booking.phone });
    setBookingDone(done);
    onToast(done, 'success');
  };

  const inputClass =
    'w-full rounded-xl border border-store-accent/25 bg-white px-4 py-3 text-sm outline-none transition focus:border-store-accent focus:ring-4 focus:ring-store-accent/15 dark:border-stone-700 dark:bg-stone-950';
  const labelClass = 'mb-1.5 block text-xs font-black text-store-primary dark:text-stone-100';
  const cardClass =
    'overflow-hidden rounded-[1.4rem] border border-store-accent/20 bg-white shadow-[0_10px_35px_rgb(23_21_18/0.06)] transition duration-300 hover:-translate-y-1 hover:border-store-accent/60 dark:border-stone-800 dark:bg-stone-900';

  if (part === 'booking') {
    if (!siteSectionVisible(content, 'booking', profile.appointments)) return null;
    return (
      <section id="store-booking" className="scroll-mt-32" style={{ order: orderBase }}>
        {heading(
          t(language, labels.bookingAr, labels.bookingEn),
          profile.appointments
            ? t(language, 'املأ النموذج لطلب موعدك، وسيؤكد المستشفى الموعد بنفسه.', 'Fill the form to request your appointment; the hospital confirms it.')
            : t(language, 'املأ النموذج وسنؤكد طلبك.', 'Fill the form and we will confirm your request.')
        )}
        <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-[0.9fr_1.1fr]">
          <div className="rounded-[1.5rem] bg-store-primary p-7 text-store-on-primary shadow-xl">
            {profile.appointments ? (
              <Stethoscope className="h-10 w-10 text-store-accent" />
            ) : (
              <CalendarClock className="h-10 w-10 text-store-accent" />
            )}
            <h3 className="mt-4 text-2xl font-black">
              {profile.appointments
                ? t(language, 'احجز موعدك', 'Book your appointment')
                : t(language, labels.bookingAr, labels.bookingEn)}
            </h3>
            <p className="mt-3 text-sm leading-8 text-stone-300">
              {profile.appointments
                ? t(language, 'اختر الطبيب أو القسم والتاريخ والوقت المناسب، ويصل طلبك إلى لوحة المستشفى وواتساب الفرع. لا يُعدّ الموعد محجوزاً إلا بعد تأكيد المستشفى.', 'Pick the doctor or department, date and time; your request reaches the hospital dashboard and branch WhatsApp. It is booked only once the hospital confirms.')
                : t(language, 'يصل طلبك إلى لوحة المؤسسة وواتساب الفرع، ويُعدّ مؤكداً بعد ردهم عليك.', 'Your request reaches the dashboard and branch WhatsApp, confirmed once they reply.')}
            </p>
            <div className="mt-6 space-y-2.5 text-sm font-bold">
              {branch && (
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 shrink-0 text-store-accent" />
                  {branch.name}
                  {branch.address ? ` · ${branch.address}` : ''}
                </div>
              )}
              {(content.hoursText || branch?.workingHours) && (
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 shrink-0 text-store-accent" />
                  {content.hoursText || branch?.workingHours}
                </div>
              )}
              {branch?.phone && (
                <a href={safeTelHref(branch.phone)} className="flex items-center gap-2 hover:text-store-accent-on-primary" dir="ltr">
                  <Phone className="h-4 w-4 shrink-0 text-store-accent" />
                  {branch.phone}
                </a>
              )}
              {content.emergencyPhone && (
                <a href={safeTelHref(content.emergencyPhone)} className="flex items-center gap-2 text-rose-300 hover:text-rose-200" dir="ltr">
                  <Siren className="h-4 w-4 shrink-0" />
                  {t(language, 'الطوارئ', 'Emergency')}: {content.emergencyPhone}
                </a>
              )}
              {content.contactEmail && (
                <a href={safeMailtoHref(content.contactEmail)} className="flex items-center gap-2 hover:text-store-accent-on-primary" dir="ltr">
                  <Mail className="h-4 w-4 shrink-0 text-store-accent" />
                  {content.contactEmail}
                </a>
              )}
            </div>
          </div>

          <form
            onSubmit={(e) => void submitBooking(e)}
            className="rounded-[1.5rem] border border-store-accent/25 bg-white p-7 shadow-lg dark:border-stone-800 dark:bg-stone-900"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="booking-name" className={labelClass}>
                  {t(language, 'الاسم الكامل *', 'Full name *')}
                </label>
                <input
                  id="booking-name"
                  required
                  value={booking.name}
                  onChange={(e) => setBooking({ ...booking, name: e.target.value })}
                  placeholder={profile.appointments ? t(language, 'اسم المريض', 'Patient name') : t(language, 'اسمك', 'Your name')}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="booking-email" className={labelClass}>
                  {t(language, 'البريد الإلكتروني', 'Email')}
                </label>
                <input
                  id="booking-email"
                  type="email"
                  value={booking.email}
                  onChange={(e) => setBooking({ ...booking, email: e.target.value })}
                  placeholder="name@example.com"
                  dir="ltr"
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="booking-phone" className={labelClass}>
                  {t(language, 'رقم الهاتف *', 'Phone *')}
                </label>
                <input
                  id="booking-phone"
                  type="tel"
                  required
                  value={booking.phone}
                  onChange={(e) => setBooking({ ...booking, phone: e.target.value })}
                  placeholder="05xxxxxxxx"
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="booking-doctor" className={labelClass}>
                  {profile.appointments
                    ? t(language, 'الطبيب / القسم', 'Doctor / department')
                    : t(language, 'الخدمة / الطلب', 'Service / request')}
                </label>
                {content.team.length > 0 || content.services.length > 0 ? (
                  <select
                    id="booking-doctor"
                    value={booking.doctor}
                    onChange={(e) => setBooking({ ...booking, doctor: e.target.value })}
                    className={inputClass}
                  >
                    <option value="">
                      {profile.appointments
                        ? t(language, 'اختر الطبيب أو القسم', 'Choose doctor or department')
                        : t(language, 'اختر الخدمة', 'Choose a service')}
                    </option>
                    {content.team.map((m) => (
                      <option key={`team-${m.name}`} value={m.name}>
                        {m.name}
                        {m.role ? ` — ${m.role}` : ''}
                      </option>
                    ))}
                    {content.services.map((s) => (
                      <option key={`svc-${s.title}`} value={s.title}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id="booking-doctor"
                    value={booking.doctor}
                    onChange={(e) => setBooking({ ...booking, doctor: e.target.value })}
                    placeholder={profile.appointments ? t(language, 'مثال: عيادة الأسنان', 'e.g. Dental clinic') : ''}
                    className={inputClass}
                  />
                )}
              </div>
              <div>
                <label htmlFor="booking-date" className={labelClass}>
                  {t(language, 'التاريخ *', 'Date *')}
                </label>
                <input
                  id="booking-date"
                  type="date"
                  required
                  value={booking.date}
                  onChange={(e) => setBooking({ ...booking, date: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="booking-time" className={labelClass}>
                  {t(language, 'الوقت *', 'Time *')}
                </label>
                <input
                  id="booking-time"
                  type="time"
                  required
                  value={booking.time}
                  onChange={(e) => setBooking({ ...booking, time: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="booking-message" className={labelClass}>
                  {t(language, 'رسالتك', 'Your message')}
                </label>
                <textarea
                  id="booking-message"
                  rows={3}
                  value={booking.message}
                  onChange={(e) => setBooking({ ...booking, message: e.target.value })}
                  placeholder={profile.appointments
                    ? t(language, 'أي تفاصيل تساعد الطبيب…', 'Anything that helps the doctor…')
                    : t(language, 'تفاصيل طلبك…', 'Your request details…')}
                  className={inputClass}
                />
              </div>
            </div>
            {bookingDone && (
              <p role="status" className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold leading-7 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                {bookingDone}
              </p>
            )}
            <button
              type="submit"
              disabled={bookingBusy || (!whatsappNumber && !branch?.phone)}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-store-accent px-7 py-3.5 text-sm font-black text-store-on-accent shadow transition hover:bg-store-accent-ink disabled:opacity-50"
            >
              {whatsappNumber ? <MessageCircle className="h-5 w-5" /> : <Phone className="h-5 w-5" />}
              {bookingBusy
                ? t(language, 'جارٍ إرسال طلبك…', 'Sending your request…')
                : profile.appointments
                  ? t(language, 'احجز موعدك الآن', 'Book your appointment now')
                  : t(language, 'أرسل طلب الحجز', 'Send booking request')}
            </button>
            {!whatsappNumber && !branch?.phone && (
              <p className="mt-3 text-center text-xs font-bold text-amber-700 dark:text-amber-300">
                {t(language, 'لا يوجد رقم تواصل لهذا الفرع حالياً.', 'No contact number for this branch yet.')}
              </p>
            )}
          </form>
        </div>
      </section>
    );
  }

  const subRoute = typeof window !== 'undefined' ? extractStoreSubRoute(window.location.pathname) : null;
  if (subRoute && profile.appointments) {
    return <HospitalSubPage content={content} language={language} orgId={orgId} storeName={storeName} storeSlug={storeSlug} branch={branch} whatsappNumber={whatsappNumber} orderBase={orderBase} onToast={onToast} subRoute={subRoute} />;
  }
  return (
    <>
      {siteSectionVisible(content, 'about') && (
        <section id="store-site-about" className="scroll-mt-32" style={{ order: orderBase }}>
          {heading(content.aboutTitle || t(language, labels.aboutAr, labels.aboutEn))}
          <div className="mx-auto max-w-4xl text-center">
            {content.aboutBody && (
              <p className="text-base leading-9 text-[#4A4234] dark:text-stone-300">{content.aboutBody}</p>
            )}
            {(content.mission || content.vision) && (
              <div className="mt-8 grid gap-4 text-start sm:grid-cols-2">
                {content.mission && (
                  <div className={`${cardClass} p-6`}>
                    <Target className="h-8 w-8 text-store-accent" />
                    <h3 className="mt-3 text-lg font-black">{t(language, 'مهمتنا', 'Our mission')}</h3>
                    <p className="mt-2 text-sm leading-8 text-[#6B6252] dark:text-stone-400">{content.mission}</p>
                  </div>
                )}
                {content.vision && (
                  <div className={`${cardClass} p-6`}>
                    <Eye className="h-8 w-8 text-store-accent" />
                    <h3 className="mt-3 text-lg font-black">{t(language, 'رؤيتنا', 'Our vision')}</h3>
                    <p className="mt-2 text-sm leading-8 text-[#6B6252] dark:text-stone-400">{content.vision}</p>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {siteSectionVisible(content, 'services') && (
        <section id="store-site-services" className="scroll-mt-32" style={{ order: orderBase + 1 }}>
          {heading(
            t(language, labels.servicesAr, labels.servicesEn),
            profile.appointments
              ? t(language, 'أقسام وخدمات متكاملة لرعايتك.', 'Integrated departments and services for your care.')
              : undefined
          )}
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {content.services.map((service, i) => (
              <article key={`${service.title}-${i}`} className={cardClass}>
                {service.imageUrl ? (
                  <img src={service.imageUrl} alt={service.title} referrerPolicy="no-referrer" className="h-44 w-full object-cover" />
                ) : (
                  <div className="flex h-32 items-center justify-center bg-store-primary">
                    {profile.appointments ? (
                      <HeartPulse className="h-12 w-12 text-store-accent" />
                    ) : (
                      <Building2 className="h-12 w-12 text-store-accent" />
                    )}
                  </div>
                )}
                <div className="p-5">
                  <h3 className="text-lg font-black">{service.title}</h3>
                  {service.description && (
                    <p className="mt-2 text-sm leading-7 text-[#6B6252] dark:text-stone-400">{service.description}</p>
                  )}
                  {profile.appointments && (
                    <a href={storefrontSubPath(storeSlug, 'department', siteSlug(service.title))}
                       className="mt-4 me-2 inline-block rounded-full border border-store-accent/50 px-5 py-2 text-xs font-black">
                      {t(language, 'صفحة القسم', 'Department page')}
                    </a>
                  )}
                  {(profile.appointments || siteSectionVisible(content, 'booking')) && (
                  <button
                    type="button"
                    onClick={() => scrollToBooking(service.title)}
                    className="mt-4 rounded-full bg-store-accent px-5 py-2 text-xs font-black text-store-on-accent transition hover:bg-store-accent-ink"
                  >
                    {profile.appointments ? t(language, 'احجز في هذا القسم', 'Book in this department') : t(language, 'اطلب هذه الخدمة', 'Request this service')}
                  </button>)}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {siteSectionVisible(content, 'team') && (
        <section id="store-site-team" className="scroll-mt-32" style={{ order: orderBase + 2 }}>
          {heading(
            t(language, labels.teamAr, labels.teamEn),
            profile.appointments
              ? t(language, 'ابحث بالاسم أو التخصص أو القسم، واطّلع على الملف الشخصي ثم احجز.', 'Search by name, specialty or department, view the profile, then book.')
              : undefined
          )}
          <div className="mx-auto mb-8 flex max-w-3xl flex-col gap-3 sm:flex-row">
            <label className="relative flex-1">
              <Search className="pointer-events-none absolute start-4 top-1/2 h-5 w-5 -translate-y-1/2 text-store-accent-ink dark:text-store-accent" />
              <input
                value={teamQuery}
                onChange={(e) => setTeamQuery(e.target.value)}
                placeholder={profile.appointments
                  ? t(language, 'ابحث عن طبيب بالاسم أو التخصص…', 'Search a doctor by name or specialty…')
                  : t(language, 'ابحث في فريقنا…', 'Search our team…')}
                aria-label={profile.appointments ? t(language, 'بحث طبيب', 'Search doctors') : t(language, 'بحث الفريق', 'Search team')}
                className={`${inputClass} ps-12`}
              />
            </label>
            {departments.length > 0 && (
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                aria-label={t(language, 'القسم', 'Department')}
                className={`${inputClass} sm:w-56`}
              >
                <option value="all">{t(language, 'كل الأقسام', 'All departments')}</option>
                {departments.map((dept) => (
                  <option key={dept} value={dept}>{dept}</option>
                ))}
              </select>
            )}
          </div>
          {visibleTeam.length === 0 ? (
            <p className="mx-auto max-w-md rounded-[1.4rem] border border-dashed border-store-accent/50 bg-white px-6 py-10 text-center text-sm font-bold text-[#6B6252] dark:bg-stone-900 dark:text-stone-400">
              {profile.appointments
                ? t(language, 'لا طبيب يطابق بحثك؛ جرّب اسماً أو قسماً آخر.', 'No doctor matches your search; try another name or department.')
                : t(language, 'لا نتيجة تطابق بحثك.', 'No match for your search.')}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {visibleTeam.map((member, i) => (
                <article key={`${member.name}-${i}`} className={`${cardClass} text-center`}>
                  <div className="bg-store-surface px-5 pb-2 pt-7 dark:bg-stone-800/60">
                    {member.imageUrl ? (
                      <img
                        src={member.imageUrl}
                        alt={member.name}
                        referrerPolicy="no-referrer"
                        className="mx-auto h-28 w-28 rounded-full border-4 border-white object-cover shadow-lg dark:border-stone-900"
                      />
                    ) : (
                      <span className="mx-auto flex h-28 w-28 items-center justify-center rounded-full border-4 border-white bg-store-primary text-4xl font-black text-store-accent shadow-lg dark:border-stone-900">
                        {member.name.trim().slice(0, 1)}
                      </span>
                    )}
                  </div>
                  <div className="p-5">
                    <h3 className="text-lg font-black">{member.name}</h3>
                    {member.role && (
                      <p className="mt-1 text-sm font-black text-store-accent-ink dark:text-store-accent">{member.role}</p>
                    )}
                    {member.department && (
                      <p className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-store-surface px-3 py-1 text-[11px] font-black text-[#6B6252] dark:bg-stone-800 dark:text-stone-300">
                        <Building2 className="h-3.5 w-3.5" /> {member.department}
                      </p>
                    )}
                    {member.bio && (
                      <p className="mt-3 line-clamp-3 text-sm leading-7 text-[#6B6252] dark:text-stone-400">{member.bio}</p>
                    )}
                    {(member.experienceYears || member.clinicHours) && (
                      <p className="mt-2 text-xs font-black text-[#6B6252] dark:text-stone-400">
                        {[member.experienceYears ? `${t(language, 'خبرة', 'Experience')} ${member.experienceYears} ${t(language, 'سنة', 'years')}` : '', member.clinicHours ?? ''].filter(Boolean).join(' · ')}
                      </p>
                    )}
                    <div className="mt-5 flex justify-center gap-2">
                      {profile.appointments ? (
                        <a href={storefrontSubPath(storeSlug, 'doctor', siteSlug(member.name))}
                           className="rounded-full border border-store-accent/50 px-4 py-2 text-xs font-black text-store-accent-ink dark:text-store-accent">
                          {t(language, 'الملف الشخصي', 'Profile')}
                        </a>
                      ) : (
                      <button
                        type="button"
                        onClick={() => setProfileMember(member)}
                        className="rounded-full border border-store-accent/50 px-4 py-2 text-xs font-black text-store-accent-ink transition hover:bg-store-accent/10 dark:text-store-accent"
                      >
                        {t(language, 'الملف الشخصي', 'Profile')}
                      </button>
                      )}
                      <button
                        type="button"
                        onClick={() => scrollToBooking(member.name)}
                        className="rounded-full bg-store-accent px-4 py-2 text-xs font-black text-store-on-accent transition hover:bg-store-accent-ink"
                      >
                        {profile.appointments ? t(language, 'احجز موعداً', 'Book appointment') : t(language, 'اطلب', 'Request')}
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {siteSectionVisible(content, 'facilities') && (
        <section id="store-site-facilities" className="scroll-mt-32" style={{ order: orderBase + 3 }}>
          {heading(t(language, labels.facilitiesAr, labels.facilitiesEn))}
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {content.facilities.map((facility, i) => (
              <article key={`${facility.title}-${i}`} className={cardClass}>
                {facility.imageUrl ? (
                  <img src={facility.imageUrl} alt={facility.title} referrerPolicy="no-referrer" className="h-44 w-full object-cover" />
                ) : (
                  <div className="flex h-32 items-center justify-center bg-store-primary">
                    <Building2 className="h-12 w-12 text-store-accent" />
                  </div>
                )}
                <div className="p-5">
                  <h3 className="text-lg font-black">{facility.title}</h3>
                  {facility.description && (
                    <p className="mt-2 text-sm leading-7 text-[#6B6252] dark:text-stone-400">{facility.description}</p>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {siteSectionVisible(content, 'gallery') && (
        <section id="store-site-gallery" className="scroll-mt-32" style={{ order: orderBase + 4 }}>
          {heading(t(language, labels.galleryAr, labels.galleryEn))}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {content.gallery.map((url, i) => (
              <img
                key={`${url}-${i}`}
                src={url}
                alt={`${storeName} ${i + 1}`}
                referrerPolicy="no-referrer"
                loading="lazy"
                className="h-48 w-full rounded-[1.2rem] object-cover shadow transition duration-300 hover:scale-[1.02] sm:h-56"
              />
            ))}
          </div>
        </section>
      )}

      {siteSectionVisible(content, 'faq') && (
        <section id="store-site-faq" className="scroll-mt-32" style={{ order: orderBase + 5 }}>
          {heading(t(language, labels.faqAr, labels.faqEn))}
          <div className="mx-auto max-w-3xl space-y-3">
            {content.faqs.map((faq, i) => {
              const open = openFaq === i;
              return (
                <div key={`${faq.question}-${i}`} className="overflow-hidden rounded-2xl border border-store-accent/25 bg-white dark:border-stone-800 dark:bg-stone-900">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(open ? null : i)}
                    aria-expanded={open}
                    className="flex w-full items-center justify-between gap-3 px-5 py-4 text-start font-black"
                  >
                    {faq.question}
                    <ChevronDown className={`h-5 w-5 shrink-0 text-store-accent-ink transition dark:text-store-accent ${open ? 'rotate-180' : ''}`} />
                  </button>
                  {open && (
                    <p className="border-t border-store-accent/15 px-5 py-4 text-sm leading-8 text-[#6B6252] dark:border-stone-800 dark:text-stone-400">
                      {faq.answer}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {profile.appointments && (
        <HospitalExtras content={content} language={language} orgId={orgId} storeName={storeName} storeSlug={storeSlug} branch={branch} whatsappNumber={whatsappNumber} orderBase={orderBase} onToast={onToast} />
      )}
      <Modal
        isOpen={Boolean(profileMember)}
        onClose={() => setProfileMember(null)}
        title={profileMember?.name ?? ''}
        subtitle={[profileMember?.role, profileMember?.department].filter(Boolean).join(' · ') || undefined}
      >
        {profileMember && (
          <div className="space-y-5 text-center">
            {profileMember.imageUrl ? (
              <img
                src={profileMember.imageUrl}
                alt={profileMember.name}
                referrerPolicy="no-referrer"
                className="mx-auto h-36 w-36 rounded-full border-4 border-store-accent/30 object-cover shadow-lg"
              />
            ) : (
              <span className="mx-auto flex h-36 w-36 items-center justify-center rounded-full bg-store-primary text-5xl font-black text-store-accent shadow-lg">
                {profileMember.name.trim().slice(0, 1)}
              </span>
            )}
            <div className="flex flex-wrap justify-center gap-2 text-xs font-black">
              {profileMember.role && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-store-surface px-3.5 py-1.5 text-store-accent-ink dark:bg-stone-800 dark:text-store-accent">
                  {profile.appointments ? <Stethoscope className="h-4 w-4" /> : <Users className="h-4 w-4" />}
                  {profileMember.role}
                </span>
              )}
              {profileMember.department && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-store-surface px-3.5 py-1.5 text-[#6B6252] dark:bg-stone-800 dark:text-stone-300">
                  <Building2 className="h-4 w-4" /> {profileMember.department}
                </span>
              )}
            </div>
            {profileMember.bio ? (
              <p className="text-start text-sm leading-8 text-[#4A4234] dark:text-stone-300">{profileMember.bio}</p>
            ) : (
              <p className="text-sm text-[#6B6252] dark:text-stone-400">
                {t(language, 'نبذة هذا العضو ستُضاف قريباً.', 'This profile bio is coming soon.')}
              </p>
            )}
            <button
              type="button"
              onClick={() => scrollToBooking(profileMember.name)}
              className="w-full rounded-full bg-store-accent px-7 py-3.5 text-sm font-black text-store-on-accent shadow transition hover:bg-store-accent-ink"
            >
              {profile.appointments
                ? t(language, `احجز موعداً عند ${profileMember.name}`, `Book with ${profileMember.name}`)
                : t(language, 'اطلب الآن', 'Request now')}
            </button>
          </div>
        )}
      </Modal>
    </>
  );
};
