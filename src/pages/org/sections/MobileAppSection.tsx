import React, { useEffect, useState } from 'react';
import { Apple, Play, Smartphone } from 'lucide-react';
import { useTheme } from '../../../contexts/ThemeContext';
import { usePlatform } from '../../../contexts/PlatformContext';
import { useToast } from '../../../contexts/ToastContext';
import type { Organization, StoreProfile } from '../../../types/metjar';
import { t } from '../../../utils/i18n';
import {
  createServiceRequest,
  subscribeOrgServiceRequests,
  type ServiceRequest,
} from '../../../services/firestoreDataService';
import {
  mobileAppPlatformLabelAr,
  mobileAppRequestDetails,
  mobileAppRequestUrl,
  mobileAppStatusLabelAr,
  mobileAppStoreFeesAr,
  type MobileAppPlatform,
} from '../../../services/serviceRequests';

/**
 * «طلب تطبيق جوال» (محمد 2026-12-26): the organization requests its
 * storefront wrapped with Flutter and published under its own name
 * on Google Play / App Store. The request is recorded as a
 * serviceRequests/mobile_app document (rules prepared, publish needs
 * محمد's approval) and always also sent on WhatsApp, so it reaches
 * the platform owner even before the rules are published.
 */

const inputClass =
  'w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-[#C9A227] focus:ring-4 focus:ring-[#C9A227]/15 dark:border-stone-700 dark:bg-stone-950';
const labelClass = 'mb-1 block text-xs font-black text-stone-600 dark:text-stone-300';

export const MobileAppSection: React.FC<{ org: Organization; store: StoreProfile }> = ({
  org,
  store,
}) => {
  const { language } = useTheme();
  const { session } = usePlatform();
  const { showToast } = useToast();

  const [platform, setPlatform] = useState<MobileAppPlatform>('both');
  const [appName, setAppName] = useState(store.name);
  const [iconUrl, setIconUrl] = useState('');
  const [description, setDescription] = useState(store.description ?? '');
  const [storeAccount, setStoreAccount] = useState('');
  const [notes, setNotes] = useState('');
  const [sending, setSending] = useState(false);
  const [requests, setRequests] = useState<ServiceRequest[]>([]);

  useEffect(() => {
    try {
      return subscribeOrgServiceRequests(
        org.id,
        (items) => setRequests(items.filter((r) => r.kind === 'mobile_app')),
        () => setRequests([])
      );
    } catch {
      setRequests([]);
      return undefined;
    }
  }, [org.id]);

  const input = {
    orgName: org.name,
    storeName: store.name,
    platform,
    appName: appName.trim(),
    iconUrl,
    description,
    storeAccount,
    notes,
  };

  const submit = async () => {
    if (!input.appName) {
      showToast(t(language, 'اكتب اسم التطبيق أولاً.', 'Enter the app name first.'), 'error');
      return;
    }
    setSending(true);
    let recorded = false;
    if (session?.userId) {
      try {
        await createServiceRequest({
          orgId: org.id,
          kind: 'mobile_app',
          amountSar: null,
          details: mobileAppRequestDetails(input),
          createdByUid: session.userId,
        });
        recorded = true;
      } catch {
        recorded = false;
      }
    }
    window.open(mobileAppRequestUrl(input), '_blank', 'noopener');
    showToast(
      recorded
        ? t(
            language,
            'سُجّل طلب التطبيق وأُرسل واتساب لصاحب مِتجار. تابع حالته هنا.',
            'App request recorded and sent to the platform owner on WhatsApp.'
          )
        : t(
            language,
            'أُرسل طلب التطبيق واتساب لصاحب مِتجار. تسجيله داخل المنصة يعمل بعد نشر قواعد مِتجار المحدّثة.',
            'App request sent on WhatsApp. In-platform recording starts after the updated rules are published.'
          ),
      'success'
    );
    setSending(false);
  };

  const platformOptions: Array<{ id: MobileAppPlatform; icon: React.ReactNode }> = [
    { id: 'android', icon: <Play className="h-5 w-5" /> },
    { id: 'ios', icon: <Apple className="h-5 w-5" /> },
    { id: 'both', icon: <Smartphone className="h-5 w-5" /> },
  ];

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-stone-900">
        <h2 className="flex items-center gap-2 text-lg font-black">
          <Smartphone className="h-5 w-5 text-[#C9A227]" />
          {t(language, 'طلب تطبيق جوال لمتجرك', 'Request a mobile app for your store')}
        </h2>
        <p className="mt-2 text-sm leading-7 text-stone-600 dark:text-stone-300">
          {t(
            language,
            'نغلّف موقع متجرك باستخدام فلاتر وننشره تطبيقاً باسمك على متاجر الجوال، فيطلب عميلك من التطبيق بنفس منتجاتك وطلباتك هنا. املأ الطلب وسيصلك صاحب مِتجار واتساب لإتمام الاتفاق والدفع.',
            'We wrap your store website with Flutter and publish it as an app under your name on the mobile stores, with the same products and orders. Fill in the request and the platform owner will contact you on WhatsApp.'
          )}
        </p>

        <div className="mt-5">
          <span className={labelClass}>{t(language, 'اختر المنصة', 'Choose platform')}</span>
          <div className="grid gap-3 sm:grid-cols-3">
            {platformOptions.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setPlatform(option.id)}
                aria-pressed={platform === option.id}
                className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-black transition ${
                  platform === option.id
                    ? 'border-[#C9A227] bg-[#C9A227]/10 text-[#171512] dark:text-stone-50'
                    : 'border-stone-300 text-stone-600 hover:border-[#C9A227] dark:border-stone-700 dark:text-stone-300'
                }`}
              >
                {option.icon}
                {mobileAppPlatformLabelAr(option.id)}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 rounded-xl bg-[#FAF7F0] p-4 text-sm leading-7 dark:bg-stone-950">
          <div className="font-black">{t(language, 'رسوم المتاجر', 'Store fees')}</div>
          {mobileAppStoreFeesAr(platform).map((fee) => (
            <div key={fee}>{fee}</div>
          ))}
          <p className="text-stone-600 dark:text-stone-400">
            {t(
              language,
              'رسوم المتاجر تُدفع لحسابات المتاجر باسم مؤسستك، ورسم خدمة التغليف والنشر يُتفق عليه واتساب مع صاحب مِتجار قبل البدء.',
              'Store fees are paid to the store accounts under your organization; the wrapping and publishing service fee is agreed on WhatsApp before starting.'
            )}
          </p>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className={labelClass}>{t(language, 'اسم التطبيق', 'App name')}</span>
            <input value={appName} onChange={(e) => setAppName(e.target.value)} className={inputClass} />
          </label>
          <label className="block">
            <span className={labelClass}>
              {t(language, 'رابط أيقونة التطبيق (إن وجد)', 'App icon URL (optional)')}
            </span>
            <input
              value={iconUrl}
              onChange={(e) => setIconUrl(e.target.value)}
              dir="ltr"
              placeholder="https://…"
              className={inputClass}
            />
          </label>
          <label className="block sm:col-span-2">
            <span className={labelClass}>{t(language, 'وصف التطبيق', 'App description')}</span>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder={t(language, 'اكتب وصفاً قصيراً يظهر في صفحة التطبيق بالمتجر', 'Short description shown on the store listing')}
              className={inputClass}
            />
          </label>
          <label className="block">
            <span className={labelClass}>
              {t(language, 'حساب المتجر إن وجد', 'Store account if you have one')}
            </span>
            <input
              value={storeAccount}
              onChange={(e) => setStoreAccount(e.target.value)}
              placeholder={t(language, 'بريد حساب Google Play أو Apple، أو اتركه فارغاً', 'Google Play or Apple account email, or leave empty')}
              className={inputClass}
            />
          </label>
          <label className="block">
            <span className={labelClass}>{t(language, 'ملاحظات', 'Notes')}</span>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
          </label>
        </div>

        <button
          type="button"
          disabled={sending}
          onClick={() => void submit()}
          className="mt-5 rounded-xl bg-[#C9A227] px-6 py-3 text-sm font-black text-[#171512] hover:bg-[#A67F1A] disabled:opacity-50"
        >
          {sending
            ? t(language, 'جارٍ إرسال الطلب...', 'Sending request...')
            : t(language, 'أرسل طلب التطبيق واتساب', 'Send app request on WhatsApp')}
        </button>
      </div>

      {requests.length > 0 && (
        <div className="rounded-2xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-stone-900">
          <h3 className="text-base font-black">{t(language, 'طلبات التطبيق وحالتها', 'Your app requests')}</h3>
          <div className="mt-3 space-y-3">
            {requests.map((req) => (
              <div key={req.id} className="rounded-xl border border-stone-200 p-4 dark:border-stone-800">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-black">{req.details.split(' · ')[0]}</span>
                  <span className="rounded-full bg-[#C9A227]/15 px-3 py-1 text-xs font-black">
                    {mobileAppStatusLabelAr(req.status)}
                  </span>
                </div>
                <div className="mt-1 break-words text-xs text-stone-500">{req.details}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
