import React, { useEffect, useState } from 'react';
import { CalendarClock, MapPin, MessageCircle, ShieldCheck, Stethoscope } from 'lucide-react';
import type { Branch, Language } from '../../types/metjar';
import { t } from '../../utils/i18n';
import { googleMapEmbedUrl, siteSectionVisible, siteSlug, type SiteContent } from '../../services/siteContent';
import { createAppointmentRequest } from '../../services/firestoreDataService';
import { storefrontPath, storefrontSubPath, type StoreSubRoute } from '../../utils/storefrontRouting';

export interface SavedBooking { doctor: string; date: string; time: string; name: string; phone: string; }
export const savedBookingsKey = (orgId: string) => `metjar-bookings-${orgId}`;
export function loadSavedBookings(orgId: string): SavedBooking[] {
  try { const v = JSON.parse(localStorage.getItem(savedBookingsKey(orgId)) ?? '[]'); return Array.isArray(v) ? v.slice(0, 20) : []; } catch { return []; }
}
export function rememberBooking(orgId: string, b: SavedBooking) {
  try { localStorage.setItem(savedBookingsKey(orgId), JSON.stringify([b, ...loadSavedBookings(orgId)].slice(0, 20))); } catch { /* private mode */ }
}

interface Props {
  content: SiteContent; language: Language; orgId: string; storeName: string; storeSlug: string;
  branch: Branch | null; whatsappNumber: string; orderBase: number;
  onToast: (m: string, type: 'success' | 'error') => void;
}
const inputClass = 'w-full rounded-xl border border-store-accent/25 bg-white px-4 py-3 text-sm outline-none focus:border-store-accent dark:border-stone-700 dark:bg-stone-950';
const cardClass = 'overflow-hidden rounded-[1.4rem] border border-store-accent/20 bg-white shadow dark:border-stone-800 dark:bg-stone-900';
const heading = (title: string, sub?: string) => (
  <div className="mb-8 text-center"><h2 className="text-3xl font-black text-store-accent-ink dark:text-store-accent">{title}</h2>
  <div className="mx-auto mt-3 h-1 w-16 rounded-full bg-store-accent" />{sub && <p className="mx-auto mt-3 max-w-2xl text-sm leading-8 text-[#6B6252] dark:text-stone-400">{sub}</p>}</div>
);

async function sendRequest(p: Props, kind: string, name: string, phone: string, message: string) {
  const now = new Date();
  const date = now.toISOString().slice(0, 10);
  const time = now.toTimeString().slice(0, 5);
  let saved = false;
  if (p.branch) {
    try {
      await createAppointmentRequest({ orgId: p.orgId, branchId: p.branch.id, branchName: p.branch.name, name, email: '', phone, doctor: kind, date, time, message });
      saved = true;
    } catch { saved = false; }
  }
  if (p.whatsappNumber) {
    const lines = [`${kind} — ${p.storeName}`, `الاسم: ${name}`, `الجوال: ${phone}`, message];
    window.open(`https://wa.me/${p.whatsappNumber}?text=${encodeURIComponent(lines.join('\n'))}`, '_blank', 'noopener,noreferrer');
  }
  return saved;
}

export const HospitalExtras: React.FC<Props> = (p) => {
  const { content, language } = p;
  const [complaint, setComplaint] = useState({ name: '', phone: '', message: '' });
  const [busy, setBusy] = useState(false);
  const [bookings, setBookings] = useState<SavedBooking[]>([]);
  useEffect(() => { setBookings(loadSavedBookings(p.orgId)); }, [p.orgId]);
  const embed = googleMapEmbedUrl(content.mapUrl, p.branch?.address ?? '');

  const submitComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (complaint.name.trim().length < 2 || complaint.phone.replace(/\D/g, '').length < 9 || complaint.message.trim().length < 3) {
      p.onToast(t(language, 'اكتب اسمك ورقم جوالك ورسالتك.', 'Write your name, phone and message.'), 'error'); return;
    }
    setBusy(true);
    const saved = await sendRequest(p, 'شكوى أو اقتراح', complaint.name, complaint.phone, complaint.message);
    setBusy(false);
    p.onToast(saved
      ? t(language, 'وصلت رسالتك إلى لوحة المؤسسة وواتساب الفرع. شكراً لك.', 'Your message reached the dashboard and branch WhatsApp.')
      : t(language, 'أُرسلت رسالتك إلى واتساب الفرع. شكراً لك.', 'Your message was sent to branch WhatsApp.'), 'success');
    setComplaint({ name: '', phone: '', message: '' });
  };

  const patientRequest = async (b: SavedBooking, action: 'تعديل' | 'إلغاء') => {
    setBusy(true);
    const saved = await sendRequest(p, `طلب ${action} موعد`, b.name, b.phone,
      `أطلب ${action} موعدي عند ${b.doctor || 'المستشفى'} بتاريخ ${b.date} الساعة ${b.time}.`);
    setBusy(false);
    p.onToast(saved
      ? t(language, `وصل طلب ${action} موعدك إلى لوحة المستشفى وواتساب الفرع، ويُعتمد بعد ردهم.`, 'Your request reached the hospital; it applies once they reply.')
      : t(language, `أُرسل طلب ${action} موعدك إلى واتساب الفرع، ويُعتمد بعد ردهم.`, 'Sent to branch WhatsApp; applies once they reply.'), 'success');
  };

  return (
    <>
      {siteSectionVisible(content, 'insurance') && (
        <section id="store-site-insurance" className="scroll-mt-32" style={{ order: p.orderBase + 6 }}>
          {heading(t(language, 'شركات التأمين المعتمدة', 'Approved insurance companies'),
            t(language, 'نتعامل مع شركات التأمين التالية؛ تأكد من تغطية وثيقتك عند الحجز.', 'We work with these insurers; confirm your policy coverage when booking.'))}
          <div className="mx-auto flex max-w-4xl flex-wrap justify-center gap-3">
            {content.insurance.map((name) => (
              <span key={name} className="inline-flex items-center gap-2 rounded-full border border-store-accent/30 bg-white px-5 py-2.5 text-sm font-black shadow-sm dark:bg-stone-900">
                <ShieldCheck className="h-4 w-4 text-store-accent-ink dark:text-store-accent" />{name}
              </span>
            ))}
          </div>
        </section>
      )}

      {siteSectionVisible(content, 'blog') && (
        <section id="store-site-blog" className="scroll-mt-32" style={{ order: p.orderBase + 7 }}>
          {heading(t(language, 'المقالات الطبية', 'Health articles'))}
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {content.articles.map((a) => (
              <article key={a.title} className={cardClass}>
                {a.imageUrl && <img src={a.imageUrl} alt={a.title} referrerPolicy="no-referrer" className="h-44 w-full object-cover" />}
                <div className="p-5">
                  <h3 className="text-lg font-black">{a.title}</h3>
                  {a.date && <p className="mt-1 text-xs font-bold text-[#6B6252]">{a.date}</p>}
                  <p className="mt-2 line-clamp-3 text-sm leading-7 text-[#6B6252] dark:text-stone-400">{a.body}</p>
                  <a href={storefrontSubPath(p.storeSlug, 'article', siteSlug(a.title))}
                     className="mt-4 inline-block rounded-full bg-store-accent px-5 py-2 text-xs font-black text-store-on-accent">
                    {t(language, 'اقرأ المقال', 'Read article')}
                  </a>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <section id="store-site-patient" className="scroll-mt-32" style={{ order: p.orderBase + 8 }}>
        {heading(t(language, 'مواعيدي', 'My appointments'),
          t(language, 'مواعيد طلبتها من هذا الجهاز؛ اطلب تعديلاً أو إلغاءً ويصلك تأكيد المستشفى. نتائج المختبر والأشعة والوصفات غير متاحة هنا حفاظاً على خصوصيتك.',
            'Appointments requested from this device. Lab results, imaging and prescriptions are not shown here for your privacy.'))}
        {bookings.length === 0 ? (
          <p className="mx-auto max-w-md rounded-[1.4rem] border border-dashed border-store-accent/50 bg-white px-6 py-8 text-center text-sm font-bold text-[#6B6252] dark:bg-stone-900">
            {t(language, 'لا مواعيد محفوظة على هذا الجهاز بعد؛ احجز موعدك وسيظهر هنا.', 'No appointments saved on this device yet.')}
          </p>
        ) : (
          <div className="mx-auto grid max-w-4xl gap-4">
            {bookings.map((b, i) => (
              <div key={i} className={`${cardClass} flex flex-wrap items-center justify-between gap-3 p-5`}>
                <div className="text-sm font-bold leading-7">
                  <span className="flex items-center gap-2 font-black"><Stethoscope className="h-4 w-4 text-store-accent-ink" />{b.doctor || t(language, 'موعد', 'Appointment')}</span>
                  <span className="flex items-center gap-2 text-[#6B6252]"><CalendarClock className="h-4 w-4" />{b.date} · {b.time}</span>
                </div>
                <div className="flex gap-2">
                  <button type="button" disabled={busy} onClick={() => void patientRequest(b, 'تعديل')}
                    className="rounded-full border border-store-accent/50 px-4 py-2 text-xs font-black disabled:opacity-50">{t(language, 'طلب تعديل', 'Request change')}</button>
                  <button type="button" disabled={busy} onClick={() => void patientRequest(b, 'إلغاء')}
                    className="rounded-full border border-rose-300 px-4 py-2 text-xs font-black text-rose-600 disabled:opacity-50">{t(language, 'طلب إلغاء', 'Request cancellation')}</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section id="store-site-contact-map" className="scroll-mt-32" style={{ order: p.orderBase + 9 }}>
        {heading(t(language, 'موقعنا والشكاوى والاقتراحات', 'Find us, complaints & suggestions'))}
        <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-2">
          <div className={cardClass}>
            {embed ? (
              <iframe title={t(language, 'خريطة المستشفى', 'Hospital map')} src={embed} loading="lazy"
                className="h-72 w-full border-0" referrerPolicy="no-referrer-when-downgrade" />
            ) : (
              <div className="flex h-72 items-center justify-center bg-store-primary text-store-accent"><MapPin className="h-12 w-12" /></div>
            )}
            <div className="p-5 text-sm font-bold leading-7">
              {p.branch?.name}{p.branch?.address ? ` · ${p.branch.address}` : ''}
              {(content.mapUrl || p.branch?.address) && (
                <a className="mt-2 block font-black text-store-accent-ink underline dark:text-store-accent" target="_blank" rel="noopener noreferrer"
                   href={content.mapUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.branch?.address ?? '')}`}>
                  {t(language, 'افتح في خرائط Google', 'Open in Google Maps')}
                </a>
              )}
            </div>
          </div>
          <form onSubmit={(e) => void submitComplaint(e)} className={`${cardClass} space-y-4 p-6`}>
            <h3 className="text-lg font-black">{t(language, 'أرسل شكوى أو اقتراحاً', 'Send a complaint or suggestion')}</h3>
            <input value={complaint.name} onChange={(e) => setComplaint({ ...complaint, name: e.target.value })}
              placeholder={t(language, 'اسمك *', 'Your name *')} className={inputClass} />
            <input value={complaint.phone} onChange={(e) => setComplaint({ ...complaint, phone: e.target.value })}
              placeholder={t(language, 'رقم الجوال *', 'Phone *')} type="tel" className={inputClass} />
            <textarea value={complaint.message} onChange={(e) => setComplaint({ ...complaint, message: e.target.value })}
              placeholder={t(language, 'رسالتك *', 'Your message *')} rows={4} className={inputClass} />
            <button type="submit" disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-store-accent px-6 py-3 text-sm font-black text-store-on-accent disabled:opacity-50">
              <MessageCircle className="h-5 w-5" />{busy ? t(language, 'جارٍ الإرسال…', 'Sending…') : t(language, 'إرسال', 'Send')}
            </button>
          </form>
        </div>
      </section>
    </>
  );
};

/** Standalone department / doctor / article page inside the hospital site. */
export const HospitalSubPage: React.FC<Props & { subRoute: StoreSubRoute }> = (p) => {
  const { content, language, subRoute } = p;
  const pageTitle = subRoute.kind === 'article'
    ? content.articles.find((x) => siteSlug(x.title) === subRoute.key)?.title
    : subRoute.kind === 'doctor'
      ? content.team.find((x) => siteSlug(x.name) === subRoute.key)?.name
      : content.services.find((x) => siteSlug(x.title) === subRoute.key)?.title
        ?? content.team.find((m) => siteSlug(m.department) === subRoute.key)?.department;
  useEffect(() => {
    if (pageTitle) document.title = `${pageTitle} | ${p.storeName}`;
  }, [pageTitle, p.storeName]);
  const bookHref = `${storefrontPath(p.storeSlug)}#store-booking`;
  const back = (
    <a href={storefrontPath(p.storeSlug)} className="text-sm font-black text-store-accent-ink underline dark:text-store-accent">
      {t(language, `عودة إلى موقع ${p.storeName}`, `Back to ${p.storeName}`)}
    </a>
  );
  if (subRoute.kind === 'article') {
    const a = content.articles.find((x) => siteSlug(x.title) === subRoute.key);
    if (!a) return <section className="py-10 text-center" style={{ order: p.orderBase }}>{back}<p className="mt-6 font-bold">{t(language, 'المقال غير موجود.', 'Article not found.')}</p></section>;
    return (
      <article className="mx-auto max-w-3xl py-6" style={{ order: p.orderBase }}>
        {back}
        <h1 className="mt-6 text-4xl font-black leading-tight">{a.title}</h1>
        {a.date && <p className="mt-2 text-sm font-bold text-[#6B6252]">{a.date} · {p.storeName}</p>}
        {a.imageUrl && <img src={a.imageUrl} alt={a.title} referrerPolicy="no-referrer" className="mt-6 w-full rounded-[1.4rem] object-cover" />}
        {a.body.split(/\n+/).map((para, i) => <p key={i} className="mt-5 text-base leading-9 text-[#4A4234] dark:text-stone-300">{para}</p>)}
        <a href={bookHref} className="mt-8 inline-block rounded-full bg-store-accent px-7 py-3.5 text-sm font-black text-store-on-accent">
          {t(language, 'احجز موعدك الآن', 'Book your appointment')}
        </a>
      </article>
    );
  }
  if (subRoute.kind === 'doctor') {
    const m = content.team.find((x) => siteSlug(x.name) === subRoute.key);
    if (!m) return <section className="py-10 text-center" style={{ order: p.orderBase }}>{back}<p className="mt-6 font-bold">{t(language, 'الطبيب غير موجود.', 'Doctor not found.')}</p></section>;
    const facts = [
      [t(language, 'التخصص', 'Specialty'), m.role],
      [t(language, 'القسم', 'Department'), m.department],
      [t(language, 'المؤهلات', 'Qualifications'), m.qualifications ?? ''],
      [t(language, 'سنوات الخبرة', 'Experience'), m.experienceYears ? `${m.experienceYears} ${t(language, 'سنة', 'years')}` : ''],
      [t(language, 'مواعيد العيادة', 'Clinic hours'), m.clinicHours ?? ''],
      [t(language, 'اللغات', 'Languages'), m.languages ?? ''],
    ].filter(([, v]) => v);
    return (
      <article className="mx-auto max-w-3xl py-6 text-center" style={{ order: p.orderBase }}>
        <div className="text-start">{back}</div>
        {m.imageUrl
          ? <img src={m.imageUrl} alt={m.name} referrerPolicy="no-referrer" className="mx-auto mt-6 h-40 w-40 rounded-full border-4 border-store-accent/30 object-cover shadow-lg" />
          : <span className="mx-auto mt-6 flex h-40 w-40 items-center justify-center rounded-full bg-store-primary text-6xl font-black text-store-accent">{m.name.slice(0, 1)}</span>}
        <h1 className="mt-5 text-4xl font-black">{m.name}</h1>
        {m.role && <p className="mt-2 font-black text-store-accent-ink dark:text-store-accent">{m.role}</p>}
        {m.bio && <p className="mx-auto mt-5 max-w-2xl text-base leading-9 text-[#4A4234] dark:text-stone-300">{m.bio}</p>}
        <dl className="mx-auto mt-8 grid max-w-2xl gap-3 text-start sm:grid-cols-2">
          {facts.map(([k, v]) => (
            <div key={k} className={`${cardClass} p-4`}><dt className="text-xs font-black text-[#6B6252]">{k}</dt><dd className="mt-1 font-black">{v}</dd></div>
          ))}
        </dl>
        {m.department && (
          <a href={storefrontSubPath(p.storeSlug, 'department', siteSlug(m.department))}
             className="mt-6 inline-block text-sm font-black text-store-accent-ink underline dark:text-store-accent">
            {t(language, `كل أطباء ${m.department}`, `All ${m.department} doctors`)}
          </a>
        )}
        <div><a href={bookHref} className="mt-6 inline-block rounded-full bg-store-accent px-8 py-3.5 text-sm font-black text-store-on-accent">
          {t(language, `احجز موعداً عند ${m.name}`, `Book with ${m.name}`)}
        </a></div>
      </article>
    );
  }
  const service = content.services.find((x) => siteSlug(x.title) === subRoute.key);
  const doctors = content.team.filter((m) => siteSlug(m.department) === subRoute.key);
  const title = service?.title ?? doctors[0]?.department ?? '';
  if (!title) return <section className="py-10 text-center" style={{ order: p.orderBase }}>{back}<p className="mt-6 font-bold">{t(language, 'القسم غير موجود.', 'Department not found.')}</p></section>;
  return (
    <article className="py-6" style={{ order: p.orderBase }}>
      {back}
      <h1 className="mt-6 text-center text-4xl font-black">{title}</h1>
      {service?.imageUrl && <img src={service.imageUrl} alt={title} referrerPolicy="no-referrer" className="mx-auto mt-6 max-h-96 w-full max-w-4xl rounded-[1.4rem] object-cover" />}
      {service?.description && <p className="mx-auto mt-6 max-w-3xl text-center text-base leading-9 text-[#4A4234] dark:text-stone-300">{service.description}</p>}
      <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {doctors.map((m) => (
          <div key={m.name} className={`${cardClass} p-5 text-center`}>
            <h2 className="text-lg font-black">{m.name}</h2>
            {m.role && <p className="mt-1 text-sm font-black text-store-accent-ink dark:text-store-accent">{m.role}</p>}
            {m.clinicHours && <p className="mt-2 text-sm font-bold text-[#6B6252]">{m.clinicHours}</p>}
            <a href={storefrontSubPath(p.storeSlug, 'doctor', siteSlug(m.name))}
               className="mt-4 inline-block rounded-full border border-store-accent/50 px-4 py-2 text-xs font-black">
              {t(language, 'الملف الشخصي', 'Profile')}
            </a>
          </div>
        ))}
      </div>
      <div className="text-center"><a href={bookHref} className="mt-8 inline-block rounded-full bg-store-accent px-8 py-3.5 text-sm font-black text-store-on-accent">
        {t(language, 'احجز موعدك في هذا القسم', 'Book in this department')}
      </a></div>
    </article>
  );
};
