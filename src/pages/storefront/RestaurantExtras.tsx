import React, { useState } from 'react';
import { Armchair, Clock, MapPin, MessageCircle, Navigation, Phone } from 'lucide-react';
import type { Branch, Language } from '../../types/metjar';
import { t } from '../../utils/i18n';
import { createAppointmentRequest } from '../../services/firestoreDataService';
import {
  branchDirectionsUrl, branchMapEmbedUrl, supportsTableBooking,
  tableBookingLabel, tableBookingWhatsappLines, validateTableBooking,
} from '../../services/restaurantPlan';

/**
 * Restaurant plan sections (محمد 2026-12-27): table booking (lands
 * in the dashboard «مواعيد وحجز» tab + branch WhatsApp, confirmed by
 * the restaurant) and a Google map card per branch with directions.
 */
interface Props {
  language: Language; orgId: string; storeName: string; profileId: string;
  branches: Branch[]; activeBranch: Branch | null; mapUrl: string;
  whatsappFor: (branch: Branch | null) => string;
  orderBase: number;
  showTableBooking: boolean;
  showBranchMaps: boolean;
  onToast: (m: string, type: 'success' | 'error') => void;
}
const inputClass = 'w-full rounded-xl border border-store-accent/25 bg-white px-4 py-3 text-sm outline-none focus:border-store-accent dark:border-stone-700 dark:bg-stone-950';
const cardClass = 'overflow-hidden rounded-[1.4rem] border border-store-accent/20 bg-white shadow dark:border-stone-800 dark:bg-stone-900';
const heading = (title: string, sub?: string) => (
  <div className="mb-8 text-center"><h2 className="text-3xl font-black text-store-accent-ink dark:text-store-accent">{title}</h2>
  <div className="mx-auto mt-3 h-1 w-16 rounded-full bg-store-accent" />{sub && <p className="mx-auto mt-3 max-w-2xl text-sm leading-8 text-[#6B6252] dark:text-stone-400">{sub}</p>}</div>
);

export const RestaurantExtras: React.FC<Props> = (p) => {
  const { language } = p;
  const [form, setForm] = useState({ name: '', phone: '', date: '', time: '', guests: '2', note: '' });
  const [branchId, setBranchId] = useState('');
  const [busy, setBusy] = useState(false);
  const bookingBranch = p.branches.find((b) => b.id === branchId) ?? p.activeBranch;
  const today = new Date().toISOString().slice(0, 10);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const input = {
      name: form.name, phone: form.phone, date: form.date, time: form.time,
      guests: Number(form.guests) || 0, note: form.note,
    };
    const error = validateTableBooking(input);
    if (error) { p.onToast(error, 'error'); return; }
    if (!bookingBranch) {
      p.onToast(t(language, 'لا فرع مفتوحاً للحجز الآن.', 'No open branch for booking now.'), 'error'); return;
    }
    setBusy(true);
    let saved = false;
    try {
      await createAppointmentRequest({
        orgId: p.orgId, branchId: bookingBranch.id, branchName: bookingBranch.name,
        name: input.name, email: '', phone: input.phone,
        doctor: tableBookingLabel(input.guests),
        date: input.date, time: input.time,
        message: input.note.trim() || 'حجز طاولة من موقع المطعم.',
      });
      saved = true;
    } catch { saved = false; }
    setBusy(false);
    const whatsapp = p.whatsappFor(bookingBranch);
    if (whatsapp) {
      const lines = tableBookingWhatsappLines(p.storeName, bookingBranch.name, input);
      window.open(`https://wa.me/${whatsapp}?text=${encodeURIComponent(lines.join('\n'))}`, '_blank', 'noopener,noreferrer');
    }
    p.onToast(saved
      ? t(language, 'وصل طلب حجز طاولتك إلى المطعم وواتساب الفرع؛ يُعتمد بعد تأكيدهم.', 'Your table request reached the restaurant; it is confirmed once they reply.')
      : t(language, 'أُرسل طلب حجز طاولتك إلى واتساب الفرع؛ يُعتمد بعد تأكيدهم.', 'Sent to branch WhatsApp; confirmed once they reply.'), 'success');
    setForm({ name: '', phone: '', date: '', time: '', guests: '2', note: '' });
  };

  return (
    <>
      {p.showTableBooking && supportsTableBooking(p.profileId) && (
        <section id="store-table-booking" className="scroll-mt-32" style={{ order: p.orderBase }}>
          {heading(t(language, 'احجز طاولتك', 'Book your table'),
            t(language, 'اختر اليوم والوقت وعدد الأشخاص، وسيؤكد المطعم حجزك. الحجز طلبٌ يُعتمد بعد رد المطعم.',
              'Pick the day, time and party size; the restaurant confirms your booking.'))}
          <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-[0.9fr_1.1fr]">
            <div className="rounded-[1.5rem] bg-store-primary p-7 text-store-on-primary shadow-xl">
              <Armchair className="h-10 w-10 text-store-accent" />
              <h3 className="mt-4 text-2xl font-black">{t(language, 'طاولتك بانتظارك', 'Your table awaits')}</h3>
              <p className="mt-3 text-sm leading-8 text-stone-300">
                {t(language, 'للعائلات والمناسبات والاجتماعات: احجز قبل وصولك وتجنب الانتظار. للطلبات الكبيرة اكتب ملاحظتك وسنجهزها لك.',
                  'For families, occasions and meetings: book ahead and skip the wait.')}
              </p>
              {bookingBranch && (
                <div className="mt-6 space-y-2 text-sm font-bold">
                  <div className="flex items-center gap-2"><MapPin className="h-4 w-4 text-store-accent" />{bookingBranch.name}{bookingBranch.address ? ` · ${bookingBranch.address}` : ''}</div>
                  {bookingBranch.workingHours && <div className="flex items-center gap-2"><Clock className="h-4 w-4 text-store-accent" />{bookingBranch.workingHours}</div>}
                </div>
              )}
            </div>
            <form onSubmit={(e) => void submit(e)} className={`${cardClass} space-y-4 p-6`}>
              {p.branches.length > 1 && (
                <label className="block text-xs font-black">{t(language, 'في أي فرع؟', 'Which branch?')}
                  <select value={bookingBranch?.id ?? ''} onChange={(e) => setBranchId(e.target.value)} className={`${inputClass} mt-1`}>
                    {p.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </label>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder={t(language, 'اسمك *', 'Your name *')} className={inputClass} />
                <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder={t(language, 'رقم الجوال *', 'Phone *')} type="tel" className={inputClass} />
                <label className="block text-xs font-black">{t(language, 'تاريخ الحجز *', 'Date *')}
                  <input value={form.date} min={today} onChange={(e) => setForm({ ...form, date: e.target.value })}
                    type="date" className={`${inputClass} mt-1`} />
                </label>
                <label className="block text-xs font-black">{t(language, 'وقت الحجز *', 'Time *')}
                  <input value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })}
                    type="time" className={`${inputClass} mt-1`} />
                </label>
                <label className="block text-xs font-black">{t(language, 'عدد الأشخاص *', 'Guests *')}
                  <select value={form.guests} onChange={(e) => setForm({ ...form, guests: e.target.value })} className={`${inputClass} mt-1`}>
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 30, 50].map((n) => (
                      <option key={n} value={n}>{n} {t(language, n === 1 ? 'شخص' : n === 2 ? 'شخصان' : 'أشخاص', n === 1 ? 'guest' : 'guests')}</option>
                    ))}
                  </select>
                </label>
                <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })}
                  placeholder={t(language, 'ملاحظة (اختياري): جلسة خارجية، كرسي أطفال…', 'Note (optional)')} className={`${inputClass} self-end`} />
              </div>
              <button type="submit" disabled={busy}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-store-accent px-6 py-3.5 text-sm font-black text-store-on-accent disabled:opacity-50">
                <MessageCircle className="h-5 w-5" />
                {busy ? t(language, 'جارٍ إرسال الحجز…', 'Sending booking…') : t(language, 'أرسل طلب حجز الطاولة', 'Send table booking')}
              </button>
            </form>
          </div>
        </section>
      )}

      {p.showBranchMaps && p.branches.length > 0 && (
        <section id="store-branch-maps" className="scroll-mt-32" style={{ order: p.orderBase + 1 }}>
          {heading(t(language, 'فروعنا ومواقعها', 'Our branches & locations'),
            t(language, 'خريطة كل فرع واتجاهات الوصول إليه بضغطة واحدة.', 'Each branch on the map, with one-tap directions.'))}
          <div className={`mx-auto grid max-w-5xl gap-6 ${p.branches.length > 1 ? 'lg:grid-cols-2' : ''}`}>
            {p.branches.map((branch) => {
              const embed = branchMapEmbedUrl(branch.address, p.mapUrl);
              const directions = branchDirectionsUrl(branch.address, p.mapUrl);
              return (
                <article key={branch.id} className={cardClass}>
                  {embed ? (
                    <iframe title={`${t(language, 'خريطة فرع', 'Map of')} ${branch.name}`} src={embed} loading="lazy"
                      className="h-64 w-full border-0" referrerPolicy="no-referrer-when-downgrade" />
                  ) : (
                    <div className="flex h-64 items-center justify-center bg-store-primary text-store-accent"><MapPin className="h-12 w-12" /></div>
                  )}
                  <div className="space-y-2 p-5 text-sm font-bold leading-7">
                    <h3 className="text-lg font-black">{branch.name}</h3>
                    {branch.address && <p className="flex items-center gap-2 text-[#6B6252] dark:text-stone-400"><MapPin className="h-4 w-4 shrink-0" />{branch.address}</p>}
                    {branch.workingHours && <p className="flex items-center gap-2 text-[#6B6252] dark:text-stone-400"><Clock className="h-4 w-4 shrink-0" />{branch.workingHours}</p>}
                    {branch.phone && <p className="flex items-center gap-2 text-[#6B6252] dark:text-stone-400"><Phone className="h-4 w-4 shrink-0" /><span dir="ltr">{branch.phone}</span></p>}
                    {directions && (
                      <a href={directions} target="_blank" rel="noopener noreferrer"
                        className="mt-2 inline-flex items-center gap-2 rounded-full bg-store-primary px-5 py-2.5 text-xs font-black text-store-on-primary">
                        <Navigation className="h-4 w-4" />{t(language, 'الاتجاهات إلى الفرع', 'Directions to branch')}
                      </a>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
};
