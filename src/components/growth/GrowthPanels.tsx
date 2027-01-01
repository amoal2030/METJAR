import React, { useMemo, useState } from 'react';
import { BellRing, Download, Globe, ShieldCheck, Star, X } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { usePlatform } from '../../contexts/PlatformContext';
import { useToast } from '../../contexts/ToastContext';
import { t, formatCurrency } from '../../utils/i18n';
import type { Branch, Order, Organization, StoreProfile } from '../../types/metjar';
import { createAppointmentRequest } from '../../services/firestoreDataService';
import { decodePosSettings, encodePosSettings } from '../../services/posPhase3';
import {
  PRIVACY_AR, SECURITY_CHECKLIST, TERMS_AR, dismissReview, inactiveCustomers,
  loadDismissedReviews, loadLocalErrors, loyaltyCouponAudit, orgBackupJson,
  reviewPromptOrder, slowestHour, tableFromSearch, validGoogleReviewUrl,
  waiterCallError, waiterCallPayload, winbackWhatsappUrl,
} from '../../services/growthFeatures';
import {
  DOMAIN_STATUS_AR, decodeDomainRequest, dnsRecordsFor, domainErrorAr,
  encodeDomainRequest, type DomainKind,
} from '../../services/customDomain';

const inputClass = 'w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm font-semibold dark:border-stone-700 dark:bg-stone-900';

/** «نادِ النادل» from the table QR (?table=N) or by typing the table. */
export const WaiterCallButton: React.FC<{ org: Organization; branch: Branch }> = ({ org, branch }) => {
  const { language } = useTheme();
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [table, setTable] = useState(() => tableFromSearch(window.location.search));
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [sentAt, setSentAt] = useState(0);

  const send = async () => {
    const error = waiterCallError(table, phone);
    if (error) { showToast(error, 'error'); return; }
    if (Date.now() - sentAt < 60_000) {
      showToast(t(language, 'وصلنا طلبك قبل لحظة؛ النادل في طريقه إليك.', 'We got your call; the waiter is coming.'), 'success');
      return;
    }
    setBusy(true);
    try {
      await createAppointmentRequest(waiterCallPayload({
        orgId: org.id, branchId: branch.id, branchName: branch.name,
        table, phone, note, now: new Date(),
      }));
      setSentAt(Date.now());
      setOpen(false);
      showToast(t(language, `وصل طلبك: النادل جاي لطاولة ${table} 🛎️`, `Waiter called to table ${table}.`), 'success');
    } catch {
      showToast(t(language, 'تعذر إرسال الطلب؛ جرّب مجدداً أو نادِ النادل مباشرة.', 'Could not send; try again.'), 'error');
    } finally { setBusy(false); }
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-full bg-store-accent px-5 py-2.5 text-sm font-black text-store-on-accent shadow-lg">
        <BellRing className="h-4 w-4" />
        {t(language, 'نادِ النادل', 'Call the waiter')}
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center" role="dialog" aria-label="استدعاء النادل">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 text-stone-900 shadow-2xl dark:bg-stone-900 dark:text-stone-100">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black">{t(language, 'نادِ النادل 🛎️', 'Call the waiter')}</h3>
              <button type="button" onClick={() => setOpen(false)} aria-label="إغلاق"><X className="h-5 w-5" /></button>
            </div>
            <p className="mt-1 text-sm text-stone-500">{t(language, 'اكتب رقم طاولتك وبيوصلك النادل.', 'Enter your table number.')}</p>
            <div className="mt-4 space-y-3">
              <input className={inputClass} inputMode="numeric" value={table} onChange={(e) => setTable(e.target.value)}
                placeholder={t(language, 'رقم الطاولة *', 'Table number *')} aria-label="رقم الطاولة" />
              <input className={inputClass} inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)}
                placeholder={t(language, 'رقم جوالك (اختياري)', 'Mobile (optional)')} aria-label="رقم الجوال" />
              <input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)}
                placeholder={t(language, 'وش تحتاج؟ مثال: ماء، الفاتورة (اختياري)', 'What do you need? (optional)')} aria-label="ملاحظة" />
              <button type="button" disabled={busy} onClick={() => void send()}
                className="w-full rounded-xl bg-[#C9A227] px-4 py-3 text-sm font-black text-[#171512] disabled:opacity-50">
                {busy ? t(language, 'جارٍ الإرسال…', 'Sending…') : t(language, 'أرسل للنادل', 'Send to waiter')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

/** Google review ask after a completed order; points are for the visit. */
export const ReviewPrompt: React.FC<{ store: StoreProfile; orders: Order[] }> = ({ store, orders }) => {
  const { language } = useTheme();
  const [dismissed, setDismissed] = useState<Set<string>>(() => loadDismissedReviews());
  const settings = decodePosSettings(store.palette.posJson);
  const url = validGoogleReviewUrl(settings.googleReviewUrl);
  const orderId = url ? reviewPromptOrder(orders, dismissed) : '';
  if (!url || !orderId) return null;
  const close = () => { dismissReview(orderId); setDismissed(loadDismissedReviews()); };
  return (
    <div className="rounded-2xl border-2 border-[#C9A227]/60 bg-[#FAF7F0] p-4 dark:bg-stone-950" role="status">
      <p className="flex items-center gap-2 text-sm font-black">
        <Star className="h-5 w-5 text-[#8A6508] dark:text-[#C9A227]" />
        {t(language, 'كيف كانت تجربتك؟ قيّمنا على Google ⭐', 'How was it? Rate us on Google')}
      </p>
      <p className="mt-1 text-xs leading-6 text-stone-500">
        {t(language,
          'التقييم اختياري تماماً، ونقاط ولائك مقابل زيارتك وطلبك لا مقابل تقييم إيجابي.',
          'Rating is fully optional; your points are for your visit, not a positive rating.')}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <a href={url} target="_blank" rel="noreferrer" onClick={close}
          className="rounded-xl bg-[#C9A227] px-4 py-2.5 text-sm font-black text-[#171512]">
          {t(language, 'قيّم على Google', 'Rate on Google')}
        </a>
        <button type="button" onClick={close}
          className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-bold dark:border-stone-700">
          {t(language, 'لاحقاً', 'Later')}
        </button>
      </div>
    </div>
  );
};

/** Visible privacy + terms, opened from the store footer. */
export const PrivacyTerms: React.FC = () => {
  const { language } = useTheme();
  const [open, setOpen] = useState<'privacy' | 'terms' | null>(null);
  return (
    <>
      <button type="button" onClick={() => setOpen('privacy')} className="underline-offset-4 hover:underline">
        {t(language, 'سياسة الخصوصية', 'Privacy policy')}
      </button>
      <button type="button" onClick={() => setOpen('terms')} className="underline-offset-4 hover:underline">
        {t(language, 'شروط الخدمة', 'Terms of service')}
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center" role="dialog">
          <div className="max-h-[80vh] w-full max-w-lg overflow-auto rounded-2xl bg-white p-5 text-stone-900 shadow-2xl dark:bg-stone-900 dark:text-stone-100">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black">
                {open === 'privacy' ? t(language, 'سياسة الخصوصية', 'Privacy policy') : t(language, 'شروط الخدمة', 'Terms of service')}
              </h3>
              <button type="button" onClick={() => setOpen(null)} aria-label="إغلاق"><X className="h-5 w-5" /></button>
            </div>
            <ul className="mt-3 list-disc space-y-2 ps-5 text-sm leading-7">
              {(open === 'privacy' ? PRIVACY_AR : TERMS_AR).map((line) => <li key={line}>{line}</li>)}
            </ul>
          </div>
        </div>
      )}
    </>
  );
};

/**
 * Manager growth section: review link setting, win-back WhatsApp
 * list, slow hour, loyalty/coupon audit, 14-item security
 * checklist, backup export, local error log.
 */
export const GrowthOrgSection: React.FC<{ org: Organization; store: StoreProfile }> = ({ org, store }) => {
  const { language } = useTheme();
  const { db, updateStoreProfile } = usePlatform();
  const { showToast } = useToast();
  const settings = decodePosSettings(store.palette.posJson);
  const [reviewUrl, setReviewUrl] = useState(settings.googleReviewUrl);
  const [offer, setOffer] = useState('');
  const domainReq = decodeDomainRequest(store.palette.domainJson);
  const [domainKind, setDomainKind] = useState<DomainKind>(domainReq?.kind ?? 'subdomain');
  const [domainHost, setDomainHost] = useState(domainReq?.hostname ?? store.slug);
  const saveDomain = async () => {
    const error = domainErrorAr(domainKind, domainHost);
    if (error) { showToast(error, 'error'); return; }
    setSaving(true);
    try {
      await updateStoreProfile(org.id, { palette: { ...store.palette, domainJson: encodeDomainRequest({
        kind: domainKind, hostname: domainHost.trim().toLowerCase(),
        status: domainKind === 'own' ? 'dns_pending' : 'requested',
        requestedAt: new Date().toISOString(),
      }) } });
      showToast(t(language, 'وصل طلب الدومين؛ متجرك يعمل برابطه الحالي حتى تفعيل خادم الدومينات.', 'Domain request saved.'), 'success');
    } catch (err) { showToast(err instanceof Error ? err.message : 'تعذر الحفظ.', 'error'); }
    finally { setSaving(false); }
  };
  const [saving, setSaving] = useState(false);
  const orgOrders = useMemo(() => db.orders.filter((o) => o.orgId === org.id), [db.orders, org.id]);
  const inactive = useMemo(() => inactiveCustomers(orgOrders, org.id, new Date()), [orgOrders, org.id]);
  const slow = useMemo(() => slowestHour(orgOrders, org.id), [orgOrders, org.id]);
  const findings = useMemo(() => loyaltyCouponAudit(orgOrders, org.id, settings), [orgOrders, org.id, settings]);
  const errors = loadLocalErrors();
  const money = (n: number) => formatCurrency(n, org.currency, language);

  const saveReview = async () => {
    const clean = reviewUrl.trim() ? validGoogleReviewUrl(reviewUrl) : '';
    if (reviewUrl.trim() && !clean) {
      showToast(t(language, 'الرابط ليس رابط تقييم Google صحيحاً؛ انسخه من ملف نشاطك على Google.', 'Not a valid Google review link.'), 'error');
      return;
    }
    setSaving(true);
    try {
      await updateStoreProfile(org.id, {
        palette: { ...store.palette, posJson: encodePosSettings({ ...settings, googleReviewUrl: clean }) },
      });
      showToast(clean
        ? t(language, 'حُفظ رابط التقييم؛ سيظهر طلب التقييم لعميلك بعد اكتمال طلبه.', 'Review link saved.')
        : t(language, 'أُوقف طلب التقييم.', 'Review ask turned off.'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر الحفظ.', 'error');
    } finally { setSaving(false); }
  };

  const downloadBackup = () => {
    const json = orgBackupJson({
      orgName: org.name, exportedAt: new Date().toISOString(),
      products: db.products.filter((p) => p.orgId === org.id),
      categories: db.categories.filter((c) => c.orgId === org.id),
      branches: db.branches.filter((b) => b.orgId === org.id),
      orders: orgOrders,
      customers: db.customers?.filter((c: { orgId?: string }) => c.orgId === org.id) ?? [],
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    a.download = `backup-${store.slug}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast(t(language, 'نُزّلت نسخة احتياطية من بيانات مؤسستك؛ احفظها عندك.', 'Backup downloaded.'), 'success');
  };

  const card = 'rounded-2xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-stone-900';
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold">{t(language, 'رجوع العملاء والأمان', 'Customer return & security')}</h2>
        <p className="text-xs leading-6 text-stone-500">
          {t(language, 'تقييم Google بعد الطلب، عملاء غائبون تراسلهم واتساب بنفسك، تدقيق ولاء وكوبونات، ونسخة احتياطية.',
            'Google reviews, win-back WhatsApp, loyalty audit and backup.')}
        </p>
      </div>

      <section className={card}>
        <h3 className="flex items-center gap-2 text-base font-black"><Star className="h-5 w-5 text-[#8A6508]" />
          {t(language, 'طلب تقييم Google', 'Google review request')}</h3>
        <p className="mt-1 text-sm leading-7 text-stone-500">
          {t(language, 'الصق رابط تقييم نشاطك على Google؛ يظهر لعميلك بعد اكتمال طلبه. النقاط مقابل زيارته لا مقابل تقييم إيجابي.',
            'Paste your Google review link; shown after a completed order.')}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <input className={`${inputClass} min-w-64 flex-1`} dir="ltr" value={reviewUrl}
            onChange={(e) => setReviewUrl(e.target.value)} placeholder="https://g.page/r/…/review" aria-label="رابط تقييم Google" />
          <button type="button" disabled={saving} onClick={() => void saveReview()}
            className="rounded-xl bg-[#C9A227] px-4 py-2.5 text-sm font-black text-[#171512] disabled:opacity-50">
            {t(language, 'حفظ', 'Save')}
          </button>
        </div>
      </section>

      <section className={card}>
        <h3 className="flex items-center gap-2 text-base font-black"><Globe className="h-5 w-5 text-[#8A6508]" />
          {t(language, 'دومين مؤسستك', 'Your organization domain')}</h3>
        <p className="mt-1 text-sm leading-7 text-stone-500">
          {t(language, 'الدومين لكل مؤسسة: نطاق فرعي باسم متجرك أو دومينك الخاص. اطلبه هنا وستظهر لك سجلات DNS الجاهزة؛ التفعيل النهائي بعد تجهيز خادم الدومينات وشهادات HTTPS، وحتى ذلك الحين متجرك يعمل برابطه الحالي.',
            'A domain for every organization: a subdomain or your own domain, with ready DNS records.')}
        </p>
        {domainReq && <p className="mt-2 text-sm font-black" dir="ltr">{domainReq.hostname}</p>}
        {domainReq && <p className="text-xs font-bold text-[#8A6508]">{DOMAIN_STATUS_AR[domainReq.status]}</p>}
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={t(language, 'نوع الدومين', 'Domain kind')}>
          <button type="button" aria-pressed={domainKind === 'subdomain'} onClick={() => setDomainKind('subdomain')}
            className={`rounded-full px-4 py-2 text-xs font-black ${domainKind === 'subdomain' ? 'bg-[#171512] text-white' : 'border border-stone-300 dark:border-stone-700'}`}>
            {t(language, 'نطاق فرعي باسم متجري', 'Subdomain')}</button>
          <button type="button" aria-pressed={domainKind === 'own'} onClick={() => setDomainKind('own')}
            className={`rounded-full px-4 py-2 text-xs font-black ${domainKind === 'own' ? 'bg-[#171512] text-white' : 'border border-stone-300 dark:border-stone-700'}`}>
            {t(language, 'دوميني الخاص', 'My own domain')}</button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <input className={`${inputClass} min-w-64 flex-1`} dir="ltr" value={domainHost}
            onChange={(e) => setDomainHost(e.target.value)}
            placeholder={domainKind === 'subdomain' ? store.slug : 'www.my-restaurant.com'}
            aria-label={t(language, 'الدومين', 'Domain')} />
          <button type="button" disabled={saving} onClick={() => void saveDomain()}
            className="rounded-xl bg-[#C9A227] px-4 py-2.5 text-sm font-black text-[#171512] disabled:opacity-50">
            {t(language, 'اطلب الدومين', 'Request domain')}</button>
        </div>
        {domainReq && (
          <ul className="mt-3 space-y-2 text-xs leading-6">
            {dnsRecordsFor(domainReq, store.slug).map((r) => (
              <li key={r.type + r.name} className="rounded-xl bg-stone-50 p-3 dark:bg-stone-800">
                <b dir="ltr">{r.type} {r.name} → {r.value}</b>
                <span className="block text-stone-500">{r.noteAr}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={card}>
        <h3 className="text-base font-black">{t(language, 'عملاء غائبون — راسلهم واتساب', 'Inactive customers')}</h3>
        <p className="mt-1 text-sm leading-7 text-stone-500">
          {slow
            ? t(language, `أهدأ ساعة عندك تقريباً ${slow.hour}:00 (${slow.orders} طلب مكتمل)؛ عرض وقت الركود يملؤها. عملاء لم يطلبوا منذ 14 يوماً فأكثر:`,
                `Slowest hour about ${slow.hour}:00. Customers away 14+ days:`)
            : t(language, 'عملاء لم يطلبوا منذ 14 يوماً فأكثر:', 'Customers away 14+ days:')}
        </p>
        <input className={`${inputClass} mt-3`} value={offer} onChange={(e) => setOffer(e.target.value)}
          placeholder={t(language, 'عرضك لهم (اختياري) مثال: خصم 10٪ اليوم', 'Your offer (optional)')} aria-label="عرض الرجوع" />
        {inactive.length === 0 ? (
          <p className="mt-3 text-sm text-stone-500">{t(language, 'لا عملاء غائبين بعد؛ تظهر القائمة من طلباتك الحقيقية.', 'No inactive customers yet.')}</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {inactive.slice(0, 30).map((c) => (
              <li key={c.phone} className="flex flex-wrap items-center gap-2 rounded-xl border border-stone-200 p-3 text-sm dark:border-stone-700">
                <b>{c.name}</b><span className="font-mono-num">{c.phone}</span>
                <span className="text-stone-500">{t(language, `غائب ${c.daysAway} يوم · ${c.orders} طلب · ${money(c.spent)}`, `${c.daysAway} days away`)}</span>
                <a href={winbackWhatsappUrl(c, store.name, offer)} target="_blank" rel="noreferrer"
                  className="ms-auto rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-black text-white">
                  {t(language, 'راسله واتساب', 'WhatsApp')}
                </a>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-stone-400">{t(language, 'الإرسال يدوي بيدك، وكل رسالة فيها إيقاف؛ لا رسائل تلقائية بلا خادم.', 'Manual sending; every message has opt-out.')}</p>
      </section>

      <section className={card}>
        <h3 className="flex items-center gap-2 text-base font-black"><ShieldCheck className="h-5 w-5 text-[#8A6508]" />
          {t(language, 'تدقيق الولاء والكوبونات والثغرات', 'Loyalty, coupon & security audit')}</h3>
        {findings.length === 0 ? (
          <p className="mt-2 text-sm font-bold text-emerald-700">{t(language, '✅ لا إعادة استخدام أو تجاوز نقاط في طلباتك الحالية.', 'No abuse found.')}</p>
        ) : (
          <ul className="mt-2 list-disc space-y-1 ps-5 text-sm leading-7 text-rose-700">
            {findings.map((f, i) => <li key={i}>{f.detailAr}</li>)}
          </ul>
        )}
        <ul className="mt-4 space-y-2 text-sm leading-7">
          {SECURITY_CHECKLIST.map((item) => (
            <li key={item.itemAr} className="flex gap-2">
              <span>{item.status === 'protected' ? '✅' : item.status === 'partial' ? '⚠️' : '🔴'}</span>
              <span><b>{item.itemAr}:</b> <span className="text-stone-500">{item.noteAr}</span></span>
            </li>
          ))}
        </ul>
      </section>

      <section className={card}>
        <h3 className="text-base font-black">{t(language, 'نسخة احتياطية وأخطاء الجهاز', 'Backup & device errors')}</h3>
        <button type="button" onClick={downloadBackup}
          className="mt-3 inline-flex items-center gap-2 rounded-xl bg-[#C9A227] px-4 py-2.5 text-sm font-black text-[#171512]">
          <Download className="h-4 w-4" />{t(language, 'تنزيل نسخة احتياطية JSON', 'Download JSON backup')}
        </button>
        {errors.length > 0 && (
          <ul className="mt-3 space-y-1 text-xs leading-6 text-stone-500">
            {errors.slice(0, 5).map((e, i) => <li key={i}>{e.at.slice(0, 16).replace('T', ' ')} — {e.message}</li>)}
          </ul>
        )}
        <p className="mt-2 text-xs text-stone-400">
          {t(language, 'بطاقة الولاء في محفظة الجوال (Apple/Google Wallet) مرحلة لاحقة: تحتاج شهادات وخدمة إصدار خارجية وكلفة يقررها صاحب المنصة.',
            'Wallet pass is a later phase needing external certificates.')}
        </p>
      </section>
    </div>
  );
};
