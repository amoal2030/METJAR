import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, LifeBuoy, MessageCircle, Search, Send } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { usePlatform } from '../../contexts/PlatformContext';
import { t } from '../../utils/i18n';
import {
  HELP_CATEGORIES,
  HELP_SUPPORT_WHATSAPP,
  helpWhatsAppUrl,
  mergeHelpArticles,
  searchHelpArticles,
  submitHelpRequest,
  subscribePublishedHelpArticles,
  validateHelpRequest,
  type HelpArticle,
  type HelpCategoryId,
  type HelpRequestInput,
} from '../../services/helpCenter';

const inputCls =
  'w-full rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm text-[#171512] outline-none transition focus:border-[#C9A227] focus:ring-2 focus:ring-[#C9A227]/25 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100';

interface HelpCenterSectionProps {
  /** Where the visitor opened help from, sent with a support request. */
  context: string;
  orgId?: string;
  storeSlug?: string;
  /** Anchor id; dashboards render it as a section without needing one. */
  id?: string;
}

/**
 * مركز المساعدة: instant search, categorized Arabic step-by-step
 * guides, WhatsApp support and an in-app support form. Built-in
 * guides always work; owner articles merge in once the prepared
 * Firestore rules are published.
 */
export const HelpCenterSection: React.FC<HelpCenterSectionProps> = ({
  context,
  orgId = '',
  storeSlug = '',
  id,
}) => {
  const { language } = useTheme();
  const { session } = usePlatform();
  const [customArticles, setCustomArticles] = useState<HelpArticle[]>([]);
  const [customError, setCustomError] = useState<string | null>(null);
  const [queryText, setQueryText] = useState('');
  const [categoryId, setCategoryId] = useState<HelpCategoryId | 'all'>('all');
  const [form, setForm] = useState<HelpRequestInput>({
    name: session?.name ?? '',
    contact: session?.email ?? '',
    categoryId: 'start',
    subject: '',
    message: '',
    context,
    orgId,
    storeSlug,
  });
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  useEffect(() => {
    try {
      return subscribePublishedHelpArticles(
        (items) => {
          setCustomArticles(items);
          setCustomError(null);
        },
        (err) => setCustomError(err.message)
      );
    } catch {
      setCustomError('تعذر تحميل مقالات المساعدة الإضافية الآن.');
      return undefined;
    }
  }, []);

  useEffect(() => {
    setForm((prev) => ({
      ...prev,
      name: prev.name || session?.name || '',
      contact: prev.contact || session?.email || '',
      context,
      orgId,
      storeSlug,
    }));
  }, [session?.name, session?.email, context, orgId, storeSlug]);

  const articles = useMemo(() => mergeHelpArticles(customArticles), [customArticles]);
  const visible = useMemo(
    () => searchHelpArticles(articles, queryText, categoryId),
    [articles, queryText, categoryId]
  );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending || sent) return;
    const invalid = validateHelpRequest(form);
    if (invalid) {
      setSendError(invalid);
      return;
    }
    setSending(true);
    setSendError(null);
    try {
      await submitHelpRequest(form, session?.userId ?? null);
      setSent(true);
    } catch (err) {
      // Honest fallback: nothing was recorded in-platform; the
      // WhatsApp button below carries the same text to the owner.
      setSendError(
        err instanceof Error
          ? err.message
          : 'تعذر تسجيل طلب المساعدة داخل المنصة الآن. أرسله واتساب حتى يصلك الدعم.'
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <section id={id} className="scroll-mt-28 space-y-6" aria-label={t(language, 'مركز المساعدة', 'Help center')}>
      <div className="rounded-3xl border border-[#E8E0CF] bg-[#171512] p-6 text-white shadow-[0_18px_45px_rgba(23,21,18,0.12)] dark:border-stone-700 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#C9A227]/50 px-3 py-1 text-xs font-black text-[#C9A227]">
              <LifeBuoy className="h-4 w-4" />
              {t(language, 'مركز المساعدة', 'Help center')}
            </div>
            <h2 className="mt-3 text-2xl font-black sm:text-3xl">
              {t(language, 'كيف نقدر نساعدك؟', 'How can we help?')}
            </h2>
            <p className="mt-2 text-sm leading-7 text-stone-300">
              {t(
                language,
                'ابحث بكلمة بسيطة، أو اختر قسماً، وستجد دليلاً قصيراً خطوة بخطوة بالعربية.',
                'Search with a simple word or pick a category for a short step-by-step guide.'
              )}
            </p>
          </div>
          <a
            href={helpWhatsAppUrl({ context })}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-xl bg-[#C9A227] px-4 py-2.5 text-sm font-black text-[#171512] transition hover:bg-[#A67F1A]"
          >
            <MessageCircle className="h-4 w-4" />
            {t(language, 'واتساب الدعم', 'WhatsApp support')}
            <span dir="ltr" className="font-mono-num">{HELP_SUPPORT_WHATSAPP}</span>
          </a>
        </div>
        <label className="relative mt-6 block">
          <Search className="pointer-events-none absolute start-4 top-1/2 h-5 w-5 -translate-y-1/2 text-stone-500" />
          <input
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            className="w-full rounded-2xl border border-white/15 bg-white px-12 py-3.5 text-base text-[#171512] outline-none transition focus:border-[#C9A227] focus:ring-4 focus:ring-[#C9A227]/25"
            placeholder={t(language, 'ابحث هنا… مثال: إضافة منتج، تجديد الاشتراك، حجز موعد', 'Search help…')}
            aria-label={t(language, 'بحث في مركز المساعدة', 'Search the help center')}
          />
        </label>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label={t(language, 'أقسام المساعدة', 'Help categories')}>
        <button
          type="button"
          onClick={() => setCategoryId('all')}
          className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-black transition ${categoryId === 'all' ? 'bg-[#171512] text-[#C9A227] dark:bg-[#C9A227] dark:text-[#171512]' : 'border border-stone-200 bg-white text-stone-700 hover:border-[#C9A227] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200'}`}
        >
          {t(language, 'كل الأقسام', 'All categories')} ({articles.length})
        </button>
        {HELP_CATEGORIES.map((category) => {
          const count = articles.filter((a) => a.categoryId === category.id).length;
          return (
            <button
              key={category.id}
              type="button"
              onClick={() => setCategoryId(category.id)}
              title={category.hintAr}
              className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-black transition ${categoryId === category.id ? 'bg-[#171512] text-[#C9A227] dark:bg-[#C9A227] dark:text-[#171512]' : 'border border-stone-200 bg-white text-stone-700 hover:border-[#C9A227] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200'}`}
            >
              {language === 'ar' ? category.labelAr : category.labelEn} ({count})
            </button>
          );
        })}
      </div>

      {customError && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs leading-6 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200" role="status">
          {t(language, 'الأدلة الأساسية ظاهرة الآن. ', 'Built-in guides are available now. ')}
          {customError}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        <div className="space-y-3">
          {visible.length === 0 ? (
            <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center dark:border-stone-800 dark:bg-stone-900">
              <LifeBuoy className="mx-auto h-10 w-10 text-[#C9A227]" />
              <h3 className="mt-3 font-black">{t(language, 'ما وجدنا دليلاً مطابقاً', 'No matching guide')}</h3>
              <p className="mt-1 text-sm leading-7 text-stone-600 dark:text-stone-400">
                {t(language, 'جرّب كلمة أقصر، أو أرسل طلب مساعدة وسيرد عليك الدعم.', 'Try a shorter word or send a support request.')}
              </p>
            </div>
          ) : (
            visible.map((item) => {
              const category = HELP_CATEGORIES.find((c) => c.id === item.categoryId);
              return (
                <details
                  key={item.id}
                  className="group rounded-2xl border border-stone-200 bg-white shadow-sm transition open:border-[#C9A227]/70 dark:border-stone-800 dark:bg-stone-900"
                >
                  <summary className="flex cursor-pointer list-none items-start justify-between gap-3 p-5 [&::-webkit-details-marker]:hidden">
                    <span>
                      <span className="text-xs font-black text-[#8A6508] dark:text-[#C9A227]">
                        {language === 'ar' ? category?.labelAr : category?.labelEn}
                        {item.source === 'owner' ? t(language, ' · مقال من صاحب المنصة', ' · Owner article') : ''}
                      </span>
                      <span className="mt-1 block text-base font-black text-[#171512] dark:text-white">{item.title}</span>
                      <span className="mt-1 block text-sm leading-7 text-stone-600 dark:text-stone-400">{item.summary}</span>
                    </span>
                    <ChevronDown className="mt-1 h-5 w-5 shrink-0 text-[#8A6508] transition group-open:rotate-180 dark:text-[#C9A227]" />
                  </summary>
                  <ol className="space-y-3 border-t border-stone-100 px-5 py-5 dark:border-stone-800">
                    {item.steps.map((step, index) => (
                      <li key={`${item.id}-${index}`} className="flex gap-3 text-sm leading-7 text-stone-700 dark:text-stone-200">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#171512] text-xs font-black text-[#C9A227]">
                          {index + 1}
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                </details>
              );
            })
          )}
        </div>

        <form
          onSubmit={(e) => void submit(e)}
          className="rounded-3xl border border-[#E8E0CF] bg-white p-6 shadow-sm dark:border-stone-800 dark:bg-stone-900"
        >
          <h3 className="text-lg font-black text-[#171512] dark:text-white">
            {t(language, 'اطلب مساعدة', 'Request help')}
          </h3>
          <p className="mt-1 text-sm leading-7 text-stone-600 dark:text-stone-400">
            {t(language, 'اشرح المشكلة ببساطة، وسنرد على وسيلة التواصل التي تكتبها.', 'Describe the problem simply and we will reply to your contact.')}
          </p>
          {sent ? (
            <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm leading-7 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200" role="status">
              <strong className="block text-base">{t(language, 'وصل طلبك إلى صاحب المنصة ✅', 'Your request reached the platform owner ✅')}</strong>
              {t(language, 'سنراجعه ونرد عليك على وسيلة التواصل التي كتبتها.', 'We will review it and reply to your contact.')}
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-xs font-black">{t(language, 'اسمك *', 'Your name *')}</span>
                <input className={inputCls} value={form.name} maxLength={120}
                  onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-black">{t(language, 'جوال أو بريد للرد عليك *', 'Phone or email *')}</span>
                <input className={inputCls} value={form.contact} maxLength={200} dir="ltr"
                  onChange={(e) => setForm({ ...form, contact: e.target.value })} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-black">{t(language, 'قسم المشكلة', 'Category')}</span>
                <select className={inputCls} value={form.categoryId}
                  onChange={(e) => setForm({ ...form, categoryId: e.target.value as HelpCategoryId })}>
                  {HELP_CATEGORIES.map((category) => (
                    <option key={category.id} value={category.id}>
                      {language === 'ar' ? category.labelAr : category.labelEn}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-black">{t(language, 'عنوان المشكلة *', 'Subject *')}</span>
                <input className={inputCls} value={form.subject} maxLength={140}
                  placeholder={t(language, 'مثال: المنتج لا يظهر في الفرع', 'e.g. Product not showing')}
                  onChange={(e) => setForm({ ...form, subject: e.target.value })} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-black">{t(language, 'اشرح المشكلة *', 'Describe the problem *')}</span>
                <textarea className={inputCls} rows={5} maxLength={2000} value={form.message}
                  placeholder={t(language, 'وش صار؟ ووش كنت تحاول تسوي؟', 'What happened?')}
                  onChange={(e) => setForm({ ...form, message: e.target.value })} />
              </label>
              {sendError && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm leading-7 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200" role="alert">
                  {sendError}
                </div>
              )}
              <button
                type="submit"
                disabled={sending}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#171512] px-4 py-3 text-sm font-black text-[#C9A227] transition hover:bg-[#24211C] disabled:opacity-60"
              >
                <Send className="h-4 w-4" />
                {sending ? t(language, 'جارٍ الإرسال...', 'Sending...') : t(language, 'إرسال طلب المساعدة', 'Send support request')}
              </button>
              <a
                href={helpWhatsAppUrl(form)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border-2 border-[#C9A227] px-4 py-3 text-sm font-black text-[#8A6508] transition hover:bg-[#FAF7F0] dark:text-[#C9A227] dark:hover:bg-stone-800"
              >
                <MessageCircle className="h-4 w-4" />
                {t(language, 'أو أرسله واتساب مباشرة', 'Or send it on WhatsApp')}
              </a>
            </div>
          )}
        </form>
      </div>
    </section>
  );
};
