import React, { useEffect, useState } from 'react';
import {
  Ban,
  Building2,
  CreditCard as CreditCardIcon,
  ExternalLink,
  GitBranch,
  MailPlus,
  MapPin,
  Pencil,
  Power,
  Save,
  Store,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { usePlatform } from '../../contexts/PlatformContext';
import { useToast } from '../../contexts/ToastContext';
import { formatDateTime, PERMISSION_LABELS, t } from '../../utils/i18n';
import { storefrontPath } from '../../utils/storefrontRouting';
import {
  isPlatformAdminInvitation,
  resolveOrganizationManager,
  summarizeOrganizationDetail,
} from '../../services/firestoreDataService';
import { SUBSCRIPTION_PLANS, type SubscriptionPlanId } from '../../services/firestoreDataService';
import { PLAN_LIMITS, orgPlanId } from '../../services/planLimits';
import { BUSINESS_TYPE_PROFILES, resolveBusinessType, type BusinessTypeId } from '../../services/businessTypes';
import {
  renewalWindow,
  subscriptionLabelAr,
  subscriptionState,
  trialWindow,
} from '../../services/subscription';
import type { Language, Organization, RoleInvitation } from '../../types/metjar';

interface OrganizationDetailProps {
  org: Organization;
  language: Language;
  platformAdminEmails: string[];
  onClose: () => void;
  onOpenStorefront: (slug: string) => void;
  onInviteManager: (org: Organization) => void;
  onToggleOrganization: (org: Organization) => void;
}

const inputClass =
  'w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm text-[#171512] dark:text-white';
const labelClass = 'block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1';
const goldButton =
  'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#C9A227] hover:bg-[#A67F1A] text-[#171512] text-xs font-semibold transition-colors disabled:opacity-60';
const outlineButton =
  'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors disabled:opacity-60';

function Section({
  title,
  icon: Icon,
  children,
  defaultOpen = true,
}: {
  title: string;
  icon: React.ElementType;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  return (
    <details
      open={defaultOpen}
      className="rounded-lg border border-stone-200 dark:border-stone-800 bg-[#FAF7F0]/60 dark:bg-stone-800/30"
    >
      <summary className="cursor-pointer select-none px-4 py-3 text-sm font-bold text-[#171512] dark:text-white inline-flex items-center gap-2">
        <Icon className="w-4 h-4 text-[#8A6508] dark:text-[#C9A227]" />
        {title}
      </summary>
      <div className="px-4 pb-4">{children}</div>
    </details>
  );
}

export const OrganizationDetail: React.FC<OrganizationDetailProps> = ({
  org,
  language,
  platformAdminEmails,
  onClose,
  onOpenStorefront,
  onInviteManager,
  onToggleOrganization,
}) => {
  const {
    db,
    updateOrganizationSettings,
    updateStoreProfile,
    renameAccount,
    toggleAccountActive,
    revokeInvitation,
    deleteOrganization,
  } = usePlatform();
  const { showToast } = useToast();
  const [saving, setSaving] = useState<string | null>(null);
  const [deleteStep, setDeleteStep] = useState(0);
  const [deleteName, setDeleteName] = useState('');

  const store = db.stores.find((st) => st.orgId === org.id);
  const branches = db.branches.filter((b) => b.orgId === org.id);
  const orgOrders = db.orders
    .filter((o) => o.orgId === org.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const staff = db.accounts
    .filter((a) => a.orgId === org.id && a.role !== 'platform_admin' && a.role !== 'customer')
    .sort((a, b) =>
      a.role === b.role ? a.name.localeCompare(b.name) : a.role === 'organization_manager' ? -1 : 1
    );
  const orgInvitations = db.invitations
    .filter((inv) => inv.organizationId === org.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const managerLink = resolveOrganizationManager(org, db.accounts, db.invitations, platformAdminEmails);
  const summary = summarizeOrganizationDetail({
    orgId: org.id,
    branches: db.branches,
    products: db.products,
    categories: db.categories,
    orders: db.orders,
    customers: db.customers,
    accounts: db.accounts,
    invitations: db.invitations,
    branchOverrides: db.branchOverrides,
  });
  const branchName = (branchId: string) =>
    branches.find((b) => b.id === branchId)?.name ?? branchId;

  // --- edit drafts, reset whenever another organization is opened ---
  const [orgDraft, setOrgDraft] = useState({
    name: org.name,
    businessType: resolveBusinessType(org.businessType).id,
    status: org.status,
    currency: org.currency,
    defaultDeliveryFee: String(org.defaultDeliveryFee),
    taxPercent: String(org.taxPercent),
    planId: orgPlanId(org) as SubscriptionPlanId,
    productLimit: org.productLimit != null ? String(org.productLimit) : '',
    branchLimit: org.branchLimit != null ? String(org.branchLimit) : '',
    employeeLimit: org.employeeLimit != null ? String(org.employeeLimit) : '',
  });
  const [subscriptionEndDraft, setSubscriptionEndDraft] = useState(
    org.subscriptionEndsAt ? org.subscriptionEndsAt.slice(0, 10) : ''
  );
  const [storeDraft, setStoreDraft] = useState({
    name: store?.name ?? '',
    description: store?.description ?? '',
  });
  const [managerNameDraft, setManagerNameDraft] = useState(
    managerLink.kind === 'account' ? managerLink.account.name : ''
  );
  useEffect(() => {
    setOrgDraft({
      name: org.name,
      businessType: resolveBusinessType(org.businessType).id,
      status: org.status,
      currency: org.currency,
      defaultDeliveryFee: String(org.defaultDeliveryFee),
      taxPercent: String(org.taxPercent),
      planId: orgPlanId(org) as SubscriptionPlanId,
      productLimit: org.productLimit != null ? String(org.productLimit) : '',
      branchLimit: org.branchLimit != null ? String(org.branchLimit) : '',
      employeeLimit: org.employeeLimit != null ? String(org.employeeLimit) : '',
    });
    setStoreDraft({ name: store?.name ?? '', description: store?.description ?? '' });
    setSubscriptionEndDraft(org.subscriptionEndsAt ? org.subscriptionEndsAt.slice(0, 10) : '');
    setManagerNameDraft(managerLink.kind === 'account' ? managerLink.account.name : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [org.id]);

  const runSave = async (key: string, action: () => Promise<void>, successAr: string, successEn: string) => {
    setSaving(key);
    try {
      await action();
      showToast(t(language, successAr, successEn), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t(language, 'تعذر الحفظ. حاول مجدداً.', 'Could not save.'), 'error');
    } finally {
      setSaving(null);
    }
  };

  const saveOrganization = (e: React.FormEvent) => {
    e.preventDefault();
    void runSave(
      'org',
      () =>
        updateOrganizationSettings(org.id, {
          name: orgDraft.name.trim(),
          businessType: orgDraft.businessType.trim(),
          status: orgDraft.status,
          currency: orgDraft.currency.trim().toUpperCase(),
          defaultDeliveryFee: Number(orgDraft.defaultDeliveryFee),
          taxPercent: Number(orgDraft.taxPercent),
          planId: orgDraft.planId,
          productLimit: orgDraft.productLimit.trim() === '' ? null : Number(orgDraft.productLimit),
          branchLimit: orgDraft.branchLimit.trim() === '' ? null : Number(orgDraft.branchLimit),
          employeeLimit: orgDraft.employeeLimit.trim() === '' ? null : Number(orgDraft.employeeLimit),
        }),
      `تم حفظ بيانات مؤسسة "${orgDraft.name.trim()}" في Firestore.`,
      'Organization details saved to Firestore.'
    );
  };

  const saveStore = (e: React.FormEvent) => {
    e.preventDefault();
    void runSave(
      'store',
      () =>
        updateStoreProfile(org.id, {
          name: storeDraft.name.trim(),
          description: storeDraft.description.trim(),
        }),
      'تم حفظ بيانات المتجر في Firestore (الرابط لم يتغير).',
      'Store details saved to Firestore (link unchanged).'
    );
  };

  const invitationStatusLabel = (inv: RoleInvitation) =>
    inv.status === 'pending'
      ? t(language, 'بانتظار التفعيل', 'Pending')
      : inv.status === 'accepted'
        ? t(language, 'مقبولة', 'Accepted')
        : inv.status === 'expired'
          ? t(language, 'منتهية', 'Expired')
          : t(language, 'ملغاة', 'Revoked');

  const roleLabel = (role: string) =>
    role === 'organization_manager'
      ? t(language, 'مدير مؤسسة', 'Organization manager')
      : role === 'employee'
        ? t(language, 'موظف', 'Employee')
        : role;

  const summaryItems = [
    { label: t(language, 'الفروع', 'Branches'), value: `${summary.branches} (${summary.openBranches} ${t(language, 'مفتوح', 'open')})` },
    { label: t(language, 'المنتجات', 'Products'), value: `${summary.products} (${summary.visibleProducts} ${t(language, 'ظاهر', 'visible')})` },
    { label: t(language, 'التصنيفات', 'Categories'), value: `${summary.categories} (${summary.visibleCategories} ${t(language, 'ظاهر', 'visible')})` },
    { label: t(language, 'الطلبات', 'Orders'), value: summary.orders },
    { label: t(language, 'العملاء', 'Customers'), value: summary.customers },
    {
      label: t(language, 'الحسابات المضافة', 'Staff accounts'),
      value: `${summary.staffAccounts} (${summary.managerAccounts} ${t(language, 'مدير', 'manager')} · ${summary.employeeAccounts} ${t(language, 'موظف', 'employee')})`,
    },
    { label: t(language, 'دعوات معلقة', 'Pending invitations'), value: summary.pendingInvitations },
    { label: t(language, 'الباقة', 'Plan'), value: SUBSCRIPTION_PLANS.find((pl) => pl.id === orgPlanId(org))?.[language === 'ar' ? 'nameAr' : 'nameEn'] ?? orgPlanId(org) },
    { label: t(language, 'الاشتراك', 'Subscription'), value: subscriptionLabelAr(subscriptionState(org)) },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-[#171512] dark:text-white">{org.name}</h3>
          <p className="text-xs text-stone-500 mt-0.5">
            {language === 'ar' ? resolveBusinessType(org.businessType).labelAr : resolveBusinessType(org.businessType).labelEn} · {t(language, 'العملة', 'Currency')} {org.currency} ·{' '}
            {t(language, 'أُنشئت المؤسسة', 'Organization created')}{' '}
            {formatDateTime(org.createdAt, language)}
            {store && (
              <>
                {' '}· {t(language, 'آخر تحديث للمتجر', 'Store updated')}{' '}
                {formatDateTime(store.updatedAt, language)} ·{' '}
                <span className="font-mono-num" dir="ltr">{storefrontPath(store.slug)}</span>
              </>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-bold ${
              org.status === 'active'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400'
            }`}
          >
            {org.status === 'active'
              ? t(language, 'مؤسسة مفعّلة', 'Active organization')
              : t(language, 'مؤسسة معلّقة', 'Suspended organization')}
          </span>
          <button type="button" onClick={onClose} className={outlineButton}>
            <X className="w-3.5 h-3.5" />
            {t(language, 'إغلاق التفاصيل', 'Close details')}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-center">
        {summaryItems.map((item) => (
          <div
            key={item.label}
            className="rounded-lg bg-[#FAF7F0] dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 px-3 py-3"
          >
            <div className="text-xs text-stone-500">{item.label}</div>
            <div className="text-sm font-bold tabular-nums mt-0.5">{item.value}</div>
          </div>
        ))}
      </div>

      <Section title={t(language, 'تحرير بيانات المؤسسة', 'Edit organization')} icon={Building2}>
        <form onSubmit={saveOrganization} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label className={labelClass}>{t(language, 'اسم المؤسسة', 'Organization name')}</label>
            <input required className={inputClass} value={orgDraft.name}
              onChange={(e) => setOrgDraft({ ...orgDraft, name: e.target.value })} />
          </div>
          <div>
            <label className={labelClass}>{t(language, 'نوع النشاط', 'Business type')}</label>
            <select required className={inputClass} value={orgDraft.businessType}
              onChange={(e) => setOrgDraft({ ...orgDraft, businessType: e.target.value as BusinessTypeId })}>
              {BUSINESS_TYPE_PROFILES.map((profile) => (
                <option key={profile.id} value={profile.id}>
                  {language === 'ar' ? profile.labelAr : profile.labelEn}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>{t(language, 'حالة المؤسسة', 'Status')}</label>
            <select className={inputClass} value={orgDraft.status}
              onChange={(e) => setOrgDraft({ ...orgDraft, status: e.target.value as Organization['status'] })}>
              <option value="active">{t(language, 'مفعّلة', 'Active')}</option>
              <option value="suspended">{t(language, 'معلّقة', 'Suspended')}</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>{t(language, 'العملة', 'Currency')}</label>
            <input required maxLength={8} className={inputClass} value={orgDraft.currency}
              onChange={(e) => setOrgDraft({ ...orgDraft, currency: e.target.value })} />
          </div>
          <div>
            <label className={labelClass}>{t(language, 'رسم التوصيل الافتراضي', 'Default delivery fee')}</label>
            <input required type="number" min="0" step="0.01" className={inputClass}
              value={orgDraft.defaultDeliveryFee}
              onChange={(e) => setOrgDraft({ ...orgDraft, defaultDeliveryFee: e.target.value })} />
          </div>
          <div>
            <label className={labelClass}>{t(language, 'نسبة الضريبة ٪', 'Tax percent')}</label>
            <input required type="number" min="0" max="100" step="0.01" className={inputClass}
              value={orgDraft.taxPercent}
              onChange={(e) => setOrgDraft({ ...orgDraft, taxPercent: e.target.value })} />
          </div>
          <div>
            <label className={labelClass}>{t(language, 'باقة المؤسسة (صاحب المنصة)', 'Organization plan (platform owner)')}</label>
            <select className={inputClass} value={orgDraft.planId}
              onChange={(e) => setOrgDraft({ ...orgDraft, planId: e.target.value as SubscriptionPlanId })}>
              {SUBSCRIPTION_PLANS.map((pl) => (
                <option key={pl.id} value={pl.id}>
                  {(language === 'ar' ? pl.nameAr : pl.nameEn)} — {pl.monthlyPriceSar === null ? t(language, 'سعر مخصص', 'Custom') : `${pl.monthlyPriceSar} ${t(language, 'ر.س/شهر', 'SAR/mo')}`}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-stone-500">
              {t(language, `حدود الباقة: منتجات نشطة ${PLAN_LIMITS[orgDraft.planId].products ?? 'بالاتفاق'} · فروع ${PLAN_LIMITS[orgDraft.planId].branches ?? 'بالاتفاق'} · موظفون ${PLAN_LIMITS[orgDraft.planId].employees ?? 'بالاتفاق'}`, 'Plan limits apply unless overridden below.')}
            </p>
          </div>
          <div>
            <label className={labelClass}>{t(language, 'حد منتجات مخصص (فارغ = حد الباقة)', 'Custom product limit (empty = plan)')}</label>
            <input type="number" min="0" step="1" className={inputClass} value={orgDraft.productLimit}
              onChange={(e) => setOrgDraft({ ...orgDraft, productLimit: e.target.value })} />
          </div>
          <div>
            <label className={labelClass}>{t(language, 'حد فروع مخصص (فارغ = حد الباقة)', 'Custom branch limit (empty = plan)')}</label>
            <input type="number" min="0" step="1" className={inputClass} value={orgDraft.branchLimit}
              onChange={(e) => setOrgDraft({ ...orgDraft, branchLimit: e.target.value })} />
          </div>
          <div>
            <label className={labelClass}>{t(language, 'حد موظفين مخصص (فارغ = حد الباقة)', 'Custom employee limit (empty = plan)')}</label>
            <input type="number" min="0" step="1" className={inputClass} value={orgDraft.employeeLimit}
              onChange={(e) => setOrgDraft({ ...orgDraft, employeeLimit: e.target.value })} />
          </div>
          <div className="sm:col-span-2 lg:col-span-3 text-[11px] text-amber-700 dark:text-amber-300">
            {t(language, 'حفظ الباقة والحدود يعمل بعد اكتمال نشر قواعد موقعي الإلكتروني المحدّثة الجاري بموافقتك؛ قبل اكتماله قد يرفض الحفظ برسالة عربية تسمي السبب.', 'Saving plan/limits works once the updated platform rules finish publishing; before that it may be rejected with an Arabic reason.')}
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <button type="submit" disabled={saving === 'org'} className={goldButton}>
              <Save className="w-3.5 h-3.5" />
              {saving === 'org'
                ? t(language, 'جارٍ الحفظ...', 'Saving...')
                : t(language, 'حفظ بيانات المؤسسة', 'Save organization')}
            </button>
          </div>
        </form>
      </Section>

      <Section title={t(language, 'الاشتراك والتجربة المجانية', 'Subscription & free trial')} icon={CreditCardIcon}>
        {(() => {
          const sub = subscriptionState(org);
          const fmt = (iso: string | null) =>
            iso ? formatDateTime(iso, language) : '—';
          return (
            <div className="space-y-3">
              <p className="text-sm text-stone-600 dark:text-stone-300">
                <span className="font-black">{subscriptionLabelAr(sub)}</span>
                {' · '}{t(language, 'البداية', 'Starts')} {fmt(sub.startsAt)}
                {' · '}{t(language, 'النهاية', 'Ends')} {fmt(sub.endsAt)}
                {sub.daysRemaining !== null &&
                  ` · ${t(language, 'المتبقي', 'Remaining')} ${sub.daysRemaining} ${t(language, 'يوم', 'days')}`}
              </p>
              <p className="text-xs text-stone-500">
                {t(language, 'عند انتهاء التجربة أو الاشتراك تُغلق المؤسسة وتظل تحت التعليق 30 يوماً وبياناتها محفوظة، والمتجر واللوحة مغلقان عن الاستخدام والطلبات. تفعيلك بعد الدفع يعيد فتحها، وبعد 30 يوماً لا حذف تلقائياً؛ تظهر «انتهى التعليق» لتقرر. حفظ تاريخ الاشتراك يحتاج نشر قواعد موقعي الإلكتروني المحدّثة بموافقتك.', 'On expiry the organization closes and stays suspended 30 days with data preserved. Your activation after payment reopens it; after 30 days no automatic deletion. Saving dates needs the updated rules published.')}
              </p>
              <div className="flex flex-wrap items-end gap-3">
                <button
                  type="button"
                  disabled={saving === 'subscription'}
                  className={goldButton}
                  onClick={() => {
                    const w = renewalWindow(org);
                    void runSave('subscription', () => updateOrganizationSettings(org.id, {
                      subscriptionKind: w.kind,
                      subscriptionStartsAt: w.startsAt,
                      subscriptionEndsAt: w.endsAt,
                    }), `جُدّد اشتراك «${org.name}» شهراً حتى ${w.endsAt.slice(0, 10)} وفُتحت لوحتها.`, 'Subscription renewed for one month.');
                  }}
                >
                  {t(language, 'تجديد شهر وتفعيل', 'Renew one month & activate')}
                </button>
                {sub.status === 'unrecorded' && (
                  <button
                    type="button"
                    disabled={saving === 'subscription'}
                    className={outlineButton}
                    onClick={() => {
                      const w = trialWindow();
                      void runSave('subscription', () => updateOrganizationSettings(org.id, {
                        subscriptionKind: w.kind,
                        subscriptionStartsAt: w.startsAt,
                        subscriptionEndsAt: w.endsAt,
                      }), `بدأت تجربة «${org.name}» المجانية 15 يوماً حتى ${w.endsAt.slice(0, 10)}.`, '15-day free trial started.');
                    }}
                  >
                    {t(language, 'بدء تجربة مجانية 15 يوماً', 'Start 15-day free trial')}
                  </button>
                )}
                <div>
                  <label className={labelClass}>{t(language, 'تاريخ الانتهاء يدوياً', 'End date (manual)')}</label>
                  <input type="date" className={inputClass} value={subscriptionEndDraft}
                    onChange={(e) => setSubscriptionEndDraft(e.target.value)} />
                </div>
                <button
                  type="button"
                  disabled={saving === 'subscription' || !subscriptionEndDraft}
                  className={outlineButton}
                  onClick={() => {
                    const endsAt = new Date(`${subscriptionEndDraft}T23:59:59`).toISOString();
                    void runSave('subscription', () => updateOrganizationSettings(org.id, {
                      subscriptionKind: 'paid',
                      subscriptionStartsAt: org.subscriptionStartsAt ?? new Date().toISOString(),
                      subscriptionEndsAt: endsAt,
                    }), `ضُبط انتهاء اشتراك «${org.name}» إلى ${subscriptionEndDraft}.`, 'Subscription end date saved.');
                  }}
                >
                  {t(language, 'حفظ تاريخ الانتهاء', 'Save end date')}
                </button>
              </div>
            </div>
          );
        })()}
      </Section>

      <Section title={t(language, 'المتجر', 'Store')} icon={Store}>
        {store ? (
          <form onSubmit={saveStore} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>{t(language, 'اسم المتجر', 'Store name')}</label>
                <input required className={inputClass} value={storeDraft.name}
                  onChange={(e) => setStoreDraft({ ...storeDraft, name: e.target.value })} />
              </div>
              <div>
                <label className={labelClass}>{t(language, 'رابط الواجهة (لا يُغيَّر من هنا)', 'Storefront link (not changed here)')}</label>
                <input readOnly dir="ltr" className={`${inputClass} opacity-70`} value={storefrontPath(store.slug)} />
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass}>{t(language, 'وصف المتجر', 'Store description')}</label>
                <textarea rows={2} className={inputClass} value={storeDraft.description}
                  onChange={(e) => setStoreDraft({ ...storeDraft, description: e.target.value })} />
              </div>
            </div>
            <p className="text-xs text-stone-500">
              {t(language, 'بوابة دفع المتجر:', 'Store payment gateway:')}{' '}
              {store.paymentGateway?.publishableKey
                ? `ميسر · ${store.paymentGateway.mode === 'test' ? t(language, 'وضع اختبار', 'Test mode') : t(language, 'حقيقي بانتظار الخادم', 'Live awaiting server')} · ${store.paymentGateway.enabled ? t(language, 'مفعّلة', 'Enabled') : t(language, 'متوقفة', 'Off')}`
                : t(language, 'غير مربوطة بعد', 'Not linked yet')}
            </p>
            <button type="submit" disabled={saving === 'store'} className={goldButton}>
              <Save className="w-3.5 h-3.5" />
              {saving === 'store'
                ? t(language, 'جارٍ الحفظ...', 'Saving...')
                : t(language, 'حفظ بيانات المتجر', 'Save store')}
            </button>
          </form>
        ) : (
          <p className="text-xs text-rose-600">
            {t(language, 'لا يوجد متجر مرتبط بهذه المؤسسة بعد.', 'No store linked to this organization yet.')}
          </p>
        )}
      </Section>

      <Section
        title={`${t(language, 'حساب مدير المؤسسة والموظفون المضافون', 'Manager & staff accounts')} (${summary.staffAccounts})`}
        icon={Users}
      >
        {managerLink.kind === 'account' ? (
          <div className="rounded-lg border border-[#C9A227]/50 bg-white dark:bg-stone-900 p-3 space-y-2 mb-3">
            <div className="text-xs text-stone-600 dark:text-stone-300 space-y-1">
              <div>
                <span className="font-bold text-[#171512] dark:text-white">{managerLink.account.name || '—'}</span>
                {' '}· <span className="font-mono-num" dir="ltr">{managerLink.account.email}</span>
              </div>
              <div>
                {managerLink.account.isActive
                  ? t(language, 'مدير مفعّل', 'Active manager')
                  : t(language, 'مدير موقوف', 'Disabled manager')}
                {' '}· {t(language, 'أُنشئ الحساب', 'Account created')}{' '}
                {formatDateTime(managerLink.account.createdAt, language)}
                {managerLink.account.providerIds.length > 0 &&
                  ` · ${managerLink.account.providerIds.join(', ')}`}
              </div>
            </div>
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void runSave(
                  'manager-name',
                  () => renameAccount(managerLink.account.id, managerNameDraft),
                  'تم تعديل اسم حساب مدير المؤسسة.',
                  'Manager account name updated.'
                );
              }}
            >
              <div className="flex-1 min-w-48">
                <label className={labelClass}>{t(language, 'اسم عرض المدير', 'Manager display name')}</label>
                <input required maxLength={120} className={inputClass} value={managerNameDraft}
                  onChange={(e) => setManagerNameDraft(e.target.value)} />
              </div>
              <button type="submit" disabled={saving === 'manager-name'} className={goldButton}>
                <Pencil className="w-3.5 h-3.5" />
                {t(language, 'حفظ الاسم', 'Save name')}
              </button>
              <button
                type="button"
                disabled={saving === 'manager-toggle'}
                className={outlineButton}
                onClick={() =>
                  void runSave(
                    'manager-toggle',
                    () => toggleAccountActive(managerLink.account.id),
                    managerLink.account.isActive ? 'تم إيقاف حساب المدير.' : 'تم تفعيل حساب المدير.',
                    managerLink.account.isActive ? 'Manager disabled.' : 'Manager enabled.'
                  )
                }
              >
                <Power className="w-3.5 h-3.5" />
                {managerLink.account.isActive
                  ? t(language, 'إيقاف الحساب', 'Disable account')
                  : t(language, 'تفعيل الحساب', 'Enable account')}
              </button>
            </form>
          </div>
        ) : managerLink.kind === 'invitation' ? (
          <p className="text-xs text-amber-700 dark:text-amber-400 mb-3">
            {t(language, 'مدير المؤسسة لم يفعّل حسابه بعد؛ الدعوة موجهة إلى', 'Manager not activated yet; invitation addressed to')}{' '}
            <span className="font-semibold">{managerLink.invitation.invitedName || '—'}</span>{' '}
            (<span className="font-mono-num" dir="ltr">{managerLink.invitation.invitedEmail}</span>)
            {' '}· {t(language, 'أُصدرت', 'issued')} {formatDateTime(managerLink.invitation.createdAt, language)}
            {' '}· {t(language, 'تنتهي', 'expires')} {formatDateTime(managerLink.invitation.expiresAt, language)}
          </p>
        ) : managerLink.kind === 'invalid_invitation' ? (
          <p className="text-xs font-semibold text-rose-600 dark:text-rose-400 mb-3">
            {t(
              language,
              'لا يوجد مدير مؤسسة بعد. توجد دعوة غير صالحة موجهة لحساب مدير المنصة؛ ألغها وأصدر دعوة لبريد آخر.',
              'No organization manager yet. An invalid invitation is addressed to the platform-admin account; revoke it and invite a different email.'
            )}
          </p>
        ) : (
          <p className="text-xs font-semibold text-rose-600 dark:text-rose-400 mb-3">
            {t(language, 'لا يوجد مدير مرتبط بعد؛ يلزم إصدار دعوة مدير.', 'No manager linked yet; issue a manager invitation.')}
          </p>
        )}

        {staff.length === 0 ? (
          <p className="text-xs text-stone-500">
            {t(language, 'لا توجد حسابات مضافة لهذه المؤسسة بعد (0).', 'No staff accounts added to this organization yet (0).')}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-stone-200 dark:border-stone-700 text-stone-500">
                  <th className="py-2 px-2 text-start">{t(language, 'الاسم', 'Name')}</th>
                  <th className="py-2 px-2 text-start">{t(language, 'البريد', 'Email')}</th>
                  <th className="py-2 px-2 text-start">{t(language, 'الدور', 'Role')}</th>
                  <th className="py-2 px-2 text-start">{t(language, 'الفروع المرتبطة', 'Branches')}</th>
                  <th className="py-2 px-2 text-start">{t(language, 'الصلاحيات', 'Permissions')}</th>
                  <th className="py-2 px-2 text-start">{t(language, 'الحالة', 'Status')}</th>
                  <th className="py-2 px-2 text-end">{t(language, 'إجراء', 'Action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {staff.map((account) => (
                  <tr key={account.id}>
                    <td className="py-2 px-2 font-semibold">{account.name || '—'}</td>
                    <td className="py-2 px-2 font-mono-num" dir="ltr">{account.email}</td>
                    <td className="py-2 px-2">{roleLabel(account.role)}</td>
                    <td className="py-2 px-2">
                      {account.role === 'organization_manager'
                        ? t(language, 'كل الفروع', 'All branches')
                        : account.branchIds.length > 0
                          ? account.branchIds.map(branchName).join('، ')
                          : '—'}
                    </td>
                    <td className="py-2 px-2">
                      {account.role === 'organization_manager'
                        ? t(language, 'كاملة', 'Full')
                        : account.permissions.length > 0
                          ? account.permissions.map((perm) => PERMISSION_LABELS[perm]?.[language] ?? perm).join('، ')
                          : '—'}
                    </td>
                    <td className={`py-2 px-2 font-semibold ${account.isActive ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {account.isActive ? t(language, 'مفعّل', 'Active') : t(language, 'موقوف', 'Disabled')}
                    </td>
                    <td className="py-2 px-2 text-end">
                      <button
                        type="button"
                        disabled={saving === `staff-${account.id}`}
                        className={outlineButton}
                        onClick={() =>
                          void runSave(
                            `staff-${account.id}`,
                            () => toggleAccountActive(account.id),
                            account.isActive ? 'تم إيقاف الحساب.' : 'تم تفعيل الحساب.',
                            account.isActive ? 'Account disabled.' : 'Account enabled.'
                          )
                        }
                      >
                        {account.isActive ? t(language, 'إيقاف', 'Disable') : t(language, 'تفعيل', 'Enable')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <h5 className="text-xs font-bold text-[#171512] dark:text-white mt-4 mb-1">
          {t(language, 'كل دعوات المؤسسة', 'All organization invitations')} ({orgInvitations.length})
        </h5>
        {orgInvitations.length === 0 ? (
          <p className="text-xs text-stone-500">{t(language, 'لا توجد دعوات (0).', 'No invitations (0).')}</p>
        ) : (
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {orgInvitations.map((inv) => (
              <li key={inv.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-semibold">{inv.invitedName || '—'}</span>{' '}
                  (<span className="font-mono-num" dir="ltr">{inv.invitedEmail}</span>) ·{' '}
                  {roleLabel(inv.targetRole)} · {invitationStatusLabel(inv)}
                  {inv.branchIds.length > 0 && ` · ${inv.branchIds.map(branchName).join('، ')}`}
                  <span className="block text-stone-500 mt-0.5">
                    {t(language, 'أُصدرت', 'Issued')} {formatDateTime(inv.createdAt, language)} ·{' '}
                    {t(language, 'تنتهي', 'expires')} {formatDateTime(inv.expiresAt, language)}
                    {inv.createdByName && ` · ${t(language, 'بواسطة', 'by')} ${inv.createdByName}`}
                  </span>
                  {isPlatformAdminInvitation(inv, platformAdminEmails) && (
                    <span className="block font-semibold text-rose-600 dark:text-rose-400 mt-0.5">
                      {t(
                        language,
                        'دعوة غير صالحة: موجهة لحساب مدير المنصة؛ ألغها وأصدر دعوة لبريد آخر.',
                        'Invalid invitation: addressed to the platform-admin account; revoke it and invite a different email.'
                      )}
                    </span>
                  )}
                </div>
                {inv.status === 'pending' && (
                  <button
                    type="button"
                    disabled={saving === `inv-${inv.id}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-200 dark:border-rose-800 text-rose-600 shrink-0 disabled:opacity-60"
                    onClick={() =>
                      void runSave(
                        `inv-${inv.id}`,
                        () => revokeInvitation(org.id, inv.id),
                        'تم إلغاء الدعوة.',
                        'Invitation revoked.'
                      )
                    }
                  >
                    <Ban className="w-3.5 h-3.5" />
                    {t(language, 'إلغاء الدعوة', 'Revoke')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        title={`${t(language, 'الفروع بالتفصيل', 'Branches in detail')} (${summary.branches})`}
        icon={GitBranch}
      >
        {branches.length === 0 ? (
          <p className="text-xs text-stone-500">
            {t(language, 'لا توجد فروع مسجلة لهذه المؤسسة بعد (0).', 'No branches registered for this organization yet (0).')}
          </p>
        ) : (
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {branches.map((branch) => (
              <li key={branch.id} className="py-3 flex flex-wrap items-start justify-between gap-3 text-xs">
                <div className="space-y-1">
                  <div className="font-bold text-[#171512] dark:text-stone-100">{branch.name}</div>
                  <div className="text-stone-500 inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3" />
                    {branch.address || '—'}
                    {branch.phone && <span className="font-mono-num" dir="ltr">· {branch.phone}</span>}
                  </div>
                  <div className="text-stone-500">
                    {branch.workingHours
                      ? `${t(language, 'ساعات العمل:', 'Hours:')} ${branch.workingHours}`
                      : t(language, 'ساعات العمل غير مسجلة', 'Working hours not recorded')}
                    {' '}· {branch.supportsPickup ? t(language, 'استلام', 'Pickup') : t(language, 'لا استلام', 'No pickup')}
                    {' '}· {branch.supportsDelivery ? t(language, 'توصيل', 'Delivery') : t(language, 'لا توصيل', 'No delivery')}
                    {branch.supportsDelivery &&
                      ` (${t(language, 'رسم الفرع', 'branch fee')} ${branch.deliveryFee.toFixed(2)} ${org.currency})`}
                  </div>
                  <div className="text-stone-500">
                    {t(language, 'أُنشئ الفرع', 'Branch created')} {formatDateTime(branch.createdAt, language)}
                    {' '}· {t(language, 'موظفون مرتبطون:', 'Assigned staff:')}{' '}
                    {staff.filter((a) => a.branchIds.includes(branch.id)).length}
                  </div>
                </div>
                <div className="text-end space-y-1">
                  <div
                    className={`font-bold ${
                      branch.status === 'open'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {branch.status === 'open'
                      ? t(language, 'مفتوح', 'Open')
                      : branch.status === 'closed'
                        ? t(language, 'مغلق', 'Closed')
                        : t(language, 'غير نشط', 'Inactive')}
                  </div>
                  <div className="tabular-nums">
                    {t(language, 'منتجات متاحة:', 'Available products:')}{' '}
                    <span className="font-bold">{summary.branchAvailableProducts[branch.id] ?? 0}</span>
                  </div>
                  <div className="tabular-nums">
                    {t(language, 'طلبات الفرع:', 'Branch orders:')}{' '}
                    <span className="font-bold">{summary.branchOrders[branch.id] ?? 0}</span>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {orgOrders.length > 0 && (
        <Section title={t(language, 'أحدث الطلبات', 'Latest orders')} icon={Store} defaultOpen={false}>
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {orgOrders.slice(0, 5).map((order) => (
              <li key={order.id} className="py-1.5 flex flex-wrap justify-between gap-3 text-xs">
                <span className="font-mono-num">{order.orderNumber}</span>
                <span className="text-stone-500">{order.branchName}</span>
                <span className="text-stone-500">{formatDateTime(order.createdAt, language)}</span>
                <span className="tabular-nums font-semibold">
                  {order.grandTotal.toFixed(2)} {org.currency}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-stone-100 dark:border-stone-800">
        {store && (
          <button
            type="button"
            onClick={() => onOpenStorefront(store.slug)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#171512] hover:bg-[#8A6508] text-white text-xs font-semibold transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            {t(language, 'فتح واجهة المتجر', 'Open Storefront')}
          </button>
        )}
        <button type="button" onClick={() => onInviteManager(org)} className={goldButton}>
          <MailPlus className="w-3.5 h-3.5" />
          {t(language, 'إصدار دعوة مدير مؤسسة', 'Invite organization manager')}
        </button>
        <button type="button" onClick={() => onToggleOrganization(org)} className={outlineButton}>
          <Power className="w-3.5 h-3.5" />
          {org.status === 'active'
            ? t(language, 'تعليق المؤسسة', 'Suspend Organization')
            : t(language, 'تفعيل المؤسسة', 'Activate Organization')}
        </button>
        <button type="button" onClick={() => { setDeleteStep(1); setDeleteName(''); }} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-300 text-rose-700 text-xs font-bold">
          <Trash2 className="w-3.5 h-3.5" />
          {t(language, 'حذف المؤسسة نهائياً', 'Delete organization permanently')}
        </button>
      </div>

      {deleteStep > 0 && (
        <div className="rounded-xl border-2 border-rose-300 bg-rose-50 dark:bg-rose-950/30 p-4 space-y-3">
          <h4 className="font-bold text-rose-700">{t(language, 'تحذير: حذف نهائي لا رجعة فيه', 'Warning: permanent deletion, no undo')}</h4>
          <p className="text-xs leading-relaxed text-rose-900 dark:text-rose-200">
            {t(language, 'سيُحذف متجر المؤسسة وفروعها ومنتجاتها وتصنيفاتها وطلباتها ومواعيدها وموظفوها وطلبات خدماتها ودعواتها، ويُفصل مديرها وموظفوها عنها فوراً. لن تُلمس أي مؤسسة أخرى.', 'The store, branches, products, categories, orders, appointments, staff, service requests and invitations will be deleted, and its manager/staff detached immediately. No other organization is touched.')}
          </p>
          {deleteStep === 1 ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setDeleteStep(0)} className={outlineButton}>{t(language, 'إلغاء', 'Cancel')}</button>
              <button type="button" onClick={() => setDeleteStep(2)} className="px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-bold">{t(language, 'فهمت، أكمل الحذف', 'I understand, continue')}</button>
            </div>
          ) : (
            <div className="space-y-2">
              <label className="block text-xs font-semibold">{t(language, `للتأكيد الأخير اكتب اسم المؤسسة حرفياً: ${org.name}`, `Type the organization name exactly: ${org.name}`)}</label>
              <input value={deleteName} onChange={(e) => setDeleteName(e.target.value)} className={inputClass} />
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setDeleteStep(0)} className={outlineButton}>{t(language, 'إلغاء', 'Cancel')}</button>
                <button type="button" disabled={deleteName.trim() !== org.name.trim() || saving === 'delete-org'} onClick={() => void runSave('delete-org', async () => { await deleteOrganization(org.id, deleteName); onClose(); }, 'تم حذف المؤسسة نهائياً بكل بياناتها.', 'Organization permanently deleted.')} className="px-4 py-2 rounded-lg bg-rose-700 disabled:opacity-40 text-white text-xs font-bold">
                  {saving === 'delete-org' ? t(language, 'جاري حذف المؤسسة وبياناتها...', 'Deleting...') : t(language, 'نعم، احذف المؤسسة نهائياً', 'Yes, delete permanently')}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
