import React, { useEffect, useState } from 'react';
import {
  Check,
  ExternalLink,
  GitBranch,
  Layers,
  MapPin,
  MessageCircle,
  Package,
  Palette,
  Phone,
  Plus,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Link2,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { useTheme } from '../../../contexts/ThemeContext';
import { usePlatform } from '../../../contexts/PlatformContext';
import { useToast } from '../../../contexts/ToastContext';
import { StatCard } from '../../../components/common/StatCard';
import { EmptyState } from '../../../components/common/EmptyState';
import { Modal } from '../../../components/common/Modal';
import { Branch, Organization, StoreProfile, StoreThemePalette } from '../../../types/metjar';
import { extractPalettesFromLogo } from '../../../utils/colorExtractor';
import { cleanSlugInput, formatCurrency, formatDateTime, t } from '../../../utils/i18n';
import { compressImageFile } from '../../../utils/imageCompression';
import {
  ConfirmDeleteModal,
  PendingDelete,
} from '../../../components/common/ConfirmDeleteModal';
import { ORDER_STATUS_LABELS } from '../../../utils/i18n';
import { storefrontUrl } from '../../../utils/storefrontRouting';
import { catalogTerms, resolveBusinessType } from '../../../services/businessTypes';
import { MenuQrCard } from '../../../components/org/MenuQrCard';
import {
  SUBSCRIPTION_PLANS,
  createServiceRequest,
  subscribeOrgServiceRequests,
  type ServiceRequest,
  type SubscriptionPlanId,
} from '../../../services/firestoreDataService';
import {
  PAID_STORE_TEMPLATES,
  TEMPLATE_PRICE_LABEL_AR,
  TEMPLATE_PRICE_LABEL_EN,
  TEMPLATE_STATE_LABELS,
  TEMPLATE_CARD_STYLE_LABELS,
  TEMPLATE_FONT_LABELS,
  TEMPLATE_SECTION_ORDER_LABELS,
  customConfigFromDetails,
  customTemplateRequestDetails,
  templateRequestDetails,
  templateStateFor,
  liveTemplateIdFromConfig,
  templateLayoutOf,
  templateSaveMessageAr,
  isValidTemplateCustomConfig,
  templateDefaultConfig,
  TEMPLATE_LAYOUT_LABELS,
  HEADER_STYLE_LABELS,
  HERO_STYLE_LABELS,
  PRODUCT_CARD_LABELS,
  BUTTON_STYLE_LABELS,
  IMAGE_STYLE_LABELS,
  DESIGN_SECTION_LABELS,
  defaultDesignForLayout,
  decodeDesign,
  encodeDesign,
  normalizeDesign,
  type StoreDesign,
  type PaidStoreTemplate,
  type TemplateCardStyle,
  type TemplateCustomConfig,
  type TemplateFont,
  type TemplateSectionOrder,
} from '../../../services/storeTemplates';
import {
  branchRequestUrl,
  extraBranchFeeLabelAr,
  extraBranchRequestDetails,
  premiumTemplateRequestUrl,
} from '../../../services/serviceRequests';
import { isProductAvailableInBranch, primaryBranchId } from '../../../services/branchAvailability';
import { employeeCanSeeBranch, employeeHomeVisibility, visibleBranchesForSession } from '../../../services/employeeAccess';
import { OrgHomeAnnouncements } from '../../../components/platform/PlatformAnnouncements';


/** Honest mini storefront for a template card (محمد 2026-12-26:
 * the royal card was one empty rectangle). Header, hero and product
 * cards in the template's own shape, never a blank block. */
const TemplateMiniPreview: React.FC<{
  layout: string;
  palette: StoreThemePalette;
  storeName: string;
  language: 'ar' | 'en';
}> = ({ layout, palette, storeName, language }) => {
  const dark = layout === 'royal' || layout === 'modern' || layout === 'oasis';
  const cards = layout === 'pearl' ? [0, 1, 2, 3] : layout === 'royal' ? [0] : [0, 1, 2];
  return (
    <span data-template-mini-preview={layout} className="block overflow-hidden rounded-2xl border border-black/10 text-start shadow-inner"
      style={{ backgroundColor: layout === 'modern' ? palette.surface : palette.surface }}>
      <span className="flex items-center justify-between gap-2 px-3 py-2"
        style={{ backgroundColor: dark ? palette.primary : '#FFFFFF' }}>
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-black"
            style={{ backgroundColor: palette.accent, color: palette.primary }}>
            {(storeName || 'م').trim().slice(0, 1)}
          </span>
          <span className={`truncate text-[11px] font-black ${dark ? 'text-white' : 'text-stone-900'}`}>{storeName}</span>
        </span>
        <span className="shrink-0 rounded-full px-2 py-0.5 text-[9px] font-black"
          style={{ backgroundColor: palette.accent, color: palette.primary }}>
          {t(language, 'السلة', 'Cart')}
        </span>
      </span>
      <span className={`block px-3 ${layout === 'pearl' ? 'py-2.5' : 'py-3.5'} ${layout === 'royal' ? 'text-center' : ''} ${layout === 'oasis' ? 'mx-2 mt-2 rounded-t-[1.8rem]' : ''}`}
        style={layout === 'pearl'
          ? { backgroundColor: palette.surface }
          : { background: `linear-gradient(135deg, ${palette.primary}, ${palette.secondary})` }}>
        <span className={layout === 'royal' ? 'block border-2 border-double px-2 py-2' : 'block'}
          style={layout === 'royal' ? { borderColor: palette.accent } : undefined}>
          <span className={`block truncate text-[13px] font-black ${layout === 'pearl' ? 'text-stone-900' : 'text-white'}`}>{storeName}</span>
          <span className="mt-1 block h-1.5 w-2/3 rounded-full bg-current opacity-30" style={{ color: palette.accent, marginInline: layout === 'royal' ? 'auto' : undefined }} />
          <span className="mt-2 inline-block rounded-full px-3 py-1 text-[10px] font-black"
            style={{ backgroundColor: palette.accent, color: palette.primary }}>
            {t(language, 'اطلب الآن', 'Order now')}
          </span>
        </span>
      </span>
      <span className={`grid gap-2 p-3 ${layout === 'pearl' ? 'grid-cols-4' : layout === 'royal' ? 'grid-cols-1' : 'grid-cols-3'}`}>
        {cards.map((i) => (
          <span key={i} className={`block overflow-hidden border ${layout === 'oasis' ? 'rounded-t-[1.2rem] rounded-b-lg' : layout === 'modern' ? 'rounded-md shadow-lg' : 'rounded-lg'} ${layout === 'royal' ? 'flex items-stretch' : ''}`}
            style={{ backgroundColor: layout === 'modern' ? palette.secondary : '#FFFFFF', borderColor: `${palette.accent}55` }}>
            <span className={`flex items-center justify-center ${layout === 'royal' ? 'h-14 w-24 shrink-0' : 'h-10 w-full'}`}
              style={{ background: `radial-gradient(circle at 50% 40%, ${palette.secondary}, ${palette.primary})` }}>
              <span className="flex h-6 w-6 items-center justify-center rounded-full border text-[10px] font-black"
                style={{ borderColor: palette.accent, color: palette.accent }}>
                {(storeName || 'م').trim().slice(0, 1)}
              </span>
            </span>
            <span className="block flex-1 p-1.5">
              <span className={`block h-1.5 rounded-full ${layout === 'modern' ? 'bg-white/70' : 'bg-stone-800/60'}`} style={{ width: `${85 - i * 12}%` }} />
              <span className="mt-1.5 flex items-center justify-between">
                <span className="h-1.5 w-6 rounded-full" style={{ backgroundColor: palette.accent }} />
                <span className="rounded-full px-1.5 py-0.5 text-[8px] font-black text-white" style={{ backgroundColor: palette.primary }}>
                  {t(language, 'اطلب', 'Order')}
                </span>
              </span>
            </span>
          </span>
        ))}
      </span>
    </span>
  );
};

interface SectionCommonProps {
  org: Organization;
  store: StoreProfile;
  onNavigate: (section: string) => void;
  onOpenStorefront: (slug: string) => void;
}

export const OrgHomeSection: React.FC<SectionCommonProps> = ({
  org,
  store,
  onNavigate,
  onOpenStorefront,
}) => {
  const { language } = useTheme();
  const { db, session } = usePlatform();

  const branches = db.branches.filter((b) => b.orgId === org.id);
  const products = db.products.filter((p) => p.orgId === org.id);
  // Employee home/orders are branch-scoped even if a cached snapshot
  // from another session is still in memory (محمد 2026-12-26).
  const orders = db.orders.filter((o) => o.orgId === org.id && employeeCanSeeBranch(session?.role, session?.branchIds ?? [], o.branchId));
  const customers = db.customers.filter((c) => c.orgId === org.id);

  const totalSales = orders
    .filter((o) => o.status !== 'cancelled')
    .reduce((sum, o) => sum + o.grandTotal, 0);

  const categories = db.categories.filter((c) => c.orgId === org.id);
  const offers = db.offers.filter((o) => o.orgId === org.id && o.isActive);
  const profile = resolveBusinessType(org.businessType);
  const terms = catalogTerms(profile);
  const isHospital = profile.appointments;
  const { showToast } = useToast();

  const copyStoreLink = async () => {
    const url = storefrontUrl(store.slug, window.location.origin);
    try {
      await navigator.clipboard.writeText(url);
      showToast(t(language, 'تم نسخ رابط متجرك. شاركه مع عملائك.', 'Store link copied. Share it with your customers.'), 'success');
    } catch {
      showToast(url, 'success');
    }
  };

  // Guided setup: each step's state comes from real data, never assumed.
  const steps = [
    {
      done: Boolean(store.name.trim()),
      optional: false,
      title: t(language, 'بيانات متجرك وشكله', 'Your store details & look'),
      desc:
        !store.name.trim()
          ? t(language, 'بقي اسم المتجر: اكتبه في بيانات المتجر ثم اضغط حفظ.', 'Store name is missing: add it in store details, then save.')
          : t(language, 'الاسم والوصف والشعار والألوان التي يراها العميل. الوصف القصير اختياري ويُفضّل إضافته.', 'Name, description, logo and colors your customer sees. A short description is optional but recommended.'),
      action: t(language, 'افتح بيانات المتجر', 'Open store details'),
      target: 'store_profile',
    },
    {
      done: branches.length > 0,
      optional: false,
      title: t(language, 'فرعك', 'Your branch'),
      desc: t(language, 'العنوان ورقم التواصل وساعات العمل.', 'Address, contact number and working hours.'),
      action: t(language, 'أضف فرعاً', 'Add a branch'),
      target: 'branches',
    },
    {
      done: categories.length > 0 && products.length > 0,
      optional: false,
      title: isHospital ? t(language, 'أقسامك وأطباؤك', 'Departments & doctors') : t(language, 'تصنيفاتك ومنتجاتك', 'Categories & products'),
      desc:
        isHospital
          ? categories.length === 0
            ? t(language, 'لا أقسام بعد. أضف قسماً مثل الباطنية ثم أطباءه.', 'No departments yet. Add one, then its doctors.')
            : products.length === 0
              ? t(language, 'الأقسام جاهزة، بقي إضافة الأطباء.', 'Departments are ready; add the doctors.')
              : t(language, 'أطباؤك ظاهرون للمرضى في موقعك.', 'Your doctors are visible to patients.')
          : categories.length === 0
            ? t(language, 'لا تصنيفات بعد. أضف تصنيفاً ثم منتجاتك، أو استورد المنيو من ملف PDF.', 'No categories yet. Add one, then your products, or import the menu from a PDF.')
            : products.length === 0
              ? t(language, 'التصنيفات جاهزة، بقيت المنتجات أو استيراد المنيو من PDF.', 'Categories are ready; add products or import the menu from a PDF.')
              : t(language, 'منيوك ظاهر للعملاء.', 'Your menu is visible to customers.'),
      action: t(language, `افتح ${terms.itemsAr}`, `Open ${terms.itemsEn}`),
      target: 'products',
    },
    {
      done: offers.length > 0,
      optional: true,
      title: t(language, 'عرض يجذب عملاءك (اختياري)', 'An offer for your customers (optional)'),
      desc: t(language, 'خصم أو سعر خاص لفترة محدودة.', 'A discount or special price for a limited time.'),
      action: t(language, 'أنشئ عرضاً', 'Create an offer'),
      target: 'offers',
    },
    {
      done: categories.length > 0 && products.length > 0 && branches.length > 0,
      optional: false,
      title: t(language, 'شارك رابط متجرك', 'Share your store link'),
      desc: t(language, 'انسخ الرابط وأرسله لعملائك ليطلبوا مباشرة.', 'Copy the link and send it to customers so they can order.'),
      action: t(language, 'انسخ رابط المتجر', 'Copy store link'),
      target: 'copy_link',
    },
  ];
  const requiredSteps = steps.filter((x) => !x.optional);
  const doneCount = requiredSteps.filter((x) => x.done).length;
  const progress = Math.round((doneCount / requiredSteps.length) * 100);
  const nextStep = steps.findIndex((x) => !x.done);

  // Employee home shows ONLY what the manager's task checkboxes
  // allow (محمد 2026-12-26): no setup steps, sales, branches or
  // customers cards for an orders-only employee.
  if (session?.role === 'employee') {
    const vis = employeeHomeVisibility(session.role, session.permissions);
    const myBranches = visibleBranchesForSession(branches, session.role, session.branchIds);
    const newOrders = orders.filter((o) => o.status === 'new').length;
    const cards: Array<{ label: string; value: string | number; sub: string; target: string }> = [];
    if (vis.recentOrders) cards.push({ label: t(language, 'طلبات جديدة في فرعك', 'New orders in your branch'), value: newOrders, sub: myBranches.map((b) => b.name).join('، '), target: 'orders' });
    if (vis.salesTotal) cards.push({ label: t(language, 'إجمالي المبيعات', 'Gross Sales'), value: formatCurrency(totalSales, org.currency, language), sub: `${orders.length} ${t(language, 'طلب مسجل', 'orders')}`, target: 'reports' });
    if (vis.productsCard) cards.push({ label: t(language, terms.itemsAr, terms.itemsEn), value: products.length, sub: t(language, 'حسب صلاحيتك', 'Per your permission'), target: 'products' });
    if (vis.inventoryCard) cards.push({ label: t(language, 'أسعار الفروع والتوفر', 'Branch prices & availability'), value: myBranches.length, sub: myBranches.map((b) => b.name).join('، '), target: 'branch_sync' });
    if (vis.reportsCard) cards.push({ label: t(language, 'التقارير', 'Reports'), value: orders.length, sub: t(language, 'طلبات فروعك', 'Your branch orders'), target: 'reports' });
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-xl font-black">{t(language, `مرحباً ${session.name}`, `Welcome ${session.name}`)}</h2>
          <p className="mt-1 text-sm text-stone-500">{t(language, 'هذه صفحتك حسب مهامك التي حددها مدير المؤسسة وفرعك المكلف به فقط.', 'Your page shows only the tasks your manager assigned and your branch.')}</p>
        </div>
        <OrgHomeAnnouncements />
        {cards.length === 0 ? (
          <EmptyState icon={ShoppingBag} title={t(language, 'لا مهام مفعلة لحسابك بعد', 'No tasks enabled yet')} description={t(language, 'اطلب من مدير المؤسسة تحديد مهامك وفرعك من قسم الموظفين.', 'Ask your manager to set your tasks and branch.')} />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {cards.map((card) => (
              <button key={card.target + card.label} type="button" onClick={() => onNavigate(card.target)} className="text-start">
                <StatCard label={card.label} value={card.value} sublabel={card.sub} icon={ShoppingBag} tone="gold" />
              </button>
            ))}
          </div>
        )}
        {vis.recentOrders && (
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6">
            <div className="flex items-center justify-between gap-4 mb-4">
              <h3 className="text-base font-bold">{t(language, 'أحدث طلبات فرعك', 'Latest orders in your branch')}</h3>
              <button type="button" onClick={() => onNavigate('orders')} className="text-xs font-semibold text-[#8A6508] dark:text-[#C9A227] hover:underline">{t(language, 'عرض طلبات فرعك', 'View your branch orders')}</button>
            </div>
            {orders.length === 0 ? (
              <p className="text-sm text-stone-500">{t(language, 'لا طلبات في فرعك بعد.', 'No orders in your branch yet.')}</p>
            ) : (
              <div className="overflow-x-auto"><table className="w-full text-sm"><tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {orders.slice(0, 6).map((ord) => (
                  <tr key={ord.id}><td className="py-2.5 px-3 font-mono-num font-semibold">{ord.orderNumber}</td><td className="py-2.5 px-3">{ord.branchName}</td><td className="py-2.5 px-3">{ord.customerName}</td><td className="py-2.5 px-3 text-xs font-semibold text-[#8A6508] dark:text-[#C9A227]">{ORDER_STATUS_LABELS[ord.status][language]}</td><td className="py-2.5 px-3 text-end font-mono-num font-semibold">{formatCurrency(ord.grandTotal, org.currency, language)}</td></tr>
                ))}
              </tbody></table></div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-black">{t(language, `مرحباً بك في ${store.name}`, `Welcome to ${store.name}`)}</h2>
        <p className="mt-1 text-sm text-stone-500">
          {t(language, 'هذه صفحتك الرئيسية: أكمل الخطوات بالترتيب، وتابع طلباتك ومبيعاتك من هنا.', 'Your home page: follow the steps in order, and track orders and sales here.')}
        </p>
      </div>
      <OrgHomeAnnouncements />
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label={t(language, 'إجمالي المبيعات', 'Gross Sales')}
          value={formatCurrency(totalSales, org.currency, language)}
          sublabel={`${orders.length} ${t(language, 'طلب مسجل', 'orders')}`}
          icon={ShoppingBag}
          tone="gold"
        />
        <StatCard
          label={t(language, 'الفروع', 'Branches')}
          value={branches.length}
          sublabel={`${branches.filter((b) => b.status === 'open').length} ${t(language, 'مفتوح الآن', 'open')}`}
          icon={GitBranch}
          tone="charcoal"
        />
        <StatCard
          label={t(language, terms.itemsAr, terms.itemsEn)}
          value={products.length}
          sublabel={`${products.filter((p) => p.isVisibleInStore).length} ${t(language, isHospital ? 'ظاهر بالموقع' : 'ظاهر بالمتجر', 'visible')}`}
          icon={Package}
          tone="ink"
        />
        <StatCard
          label={t(language, 'العملاء', 'Customers')}
          value={customers.length}
          sublabel={t(language, 'مسجلون من الطلبات الفعلية', 'From real orders')}
          icon={Users}
          tone="amber"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-bold">{t(language, 'خطوات تجهيز متجرك', 'Set up your store, step by step')}</h3>
            <button
              type="button"
              onClick={() => onOpenStorefront(store.slug)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#8A6508] dark:text-[#C9A227] hover:underline"
            >
              <span>{t(language, 'شاهد متجرك', 'View your store')}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>
          <div>
            <div className="flex justify-between text-xs text-stone-500 mb-1.5">
              <span>{t(language, `أنجزت ${doneCount} من ${requiredSteps.length} خطوات أساسية`, `${doneCount} of ${requiredSteps.length} essential steps done`)}</span>
              <span className="font-bold text-[#8A6508] dark:text-[#C9A227]">{progress}%</span>
            </div>
            <div className="h-2.5 rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-[#C9A227] transition-all" style={{ width: `${progress}%` }} />
            </div>
          </div>
          <ol className="space-y-2.5">
            {steps.map((step, i) => (
              <li
                key={step.target + i}
                className={`flex items-start gap-3 p-3 rounded-xl border ${i === nextStep ? 'border-[#C9A227] bg-[#FAF7F0] dark:bg-stone-950' : 'border-stone-200 dark:border-stone-800'}`}
              >
                <span className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-xs font-black ${step.done ? 'bg-[#C9A227] text-[#171512]' : 'bg-stone-100 dark:bg-stone-800 text-stone-500'}`}>
                  {step.done ? <Check className="w-4 h-4" /> : i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold">
                    {step.title}
                    {step.done && <span className="ms-2 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">{t(language, 'تم', 'Done')}</span>}
                    {i === nextStep && <span className="ms-2 text-[11px] font-semibold text-[#8A6508] dark:text-[#C9A227]">{t(language, 'خطوتك التالية', 'Your next step')}</span>}
                  </div>
                  <p className="text-xs text-stone-500 mt-0.5 leading-relaxed">{step.desc}</p>
                  {!step.done && (
                    <button
                      type="button"
                      onClick={() => (step.target === 'copy_link' ? void copyStoreLink() : onNavigate(step.target))}
                      className={`mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold ${i === nextStep ? 'bg-[#C9A227] text-[#171512] hover:bg-[#A67F1A]' : 'border border-stone-300 dark:border-stone-700 hover:border-[#C9A227]'}`}
                    >
                      {step.target === 'copy_link' && <Link2 className="w-3.5 h-3.5" />}
                      {step.action}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div className="lg:col-span-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <h2 className="text-base font-bold">{t(language, 'أحدث الطلبات', 'Recent Orders')}</h2>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="text-xs font-semibold text-[#8A6508] dark:text-[#C9A227] hover:underline"
            >
              {t(language, 'عرض جميع الطلبات', 'View all orders')}
            </button>
          </div>

          {orders.length === 0 ? (
            <EmptyState
              icon={ShoppingBag}
              title={t(language, 'لا توجد طلبات واردة بعد', 'No orders received yet')}
              description={t(
                language,
                'ستظهر طلبات العملاء هنا تلقائياً فور إرسالها من واجهة المتجر.',
                'Customer orders will appear here immediately once placed from the storefront.'
              )}
              actionLabel={t(language, 'فتح واجهة المتجر', 'Open Storefront')}
              onAction={() => onOpenStorefront(store.slug)}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-stone-200 dark:border-stone-800 text-xs text-stone-500">
                    <th className="py-2 px-3 text-start">{t(language, 'الطلب', 'Order')}</th>
                    <th className="py-2 px-3 text-start">{t(language, 'الفرع', 'Branch')}</th>
                    <th className="py-2 px-3 text-start">{t(language, 'العميل', 'Customer')}</th>
                    <th className="py-2 px-3 text-start">{t(language, 'الحالة', 'Status')}</th>
                    <th className="py-2 px-3 text-end">{t(language, 'الإجمالي', 'Total')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                  {orders.slice(0, 6).map((ord) => (
                    <tr key={ord.id}>
                      <td className="py-2.5 px-3 font-mono-num font-semibold">{ord.orderNumber}</td>
                      <td className="py-2.5 px-3">{ord.branchName}</td>
                      <td className="py-2.5 px-3">{ord.customerName}</td>
                      <td className="py-2.5 px-3 text-xs font-semibold text-[#8A6508] dark:text-[#C9A227]">
                        {ORDER_STATUS_LABELS[ord.status][language]}
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono-num font-semibold">
                        {formatCurrency(ord.grandTotal, org.currency, language)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const IDENTITY_PRESETS: Array<{
  id: string;
  nameAr: string;
  nameEn: string;
  descAr: string;
  descEn: string;
  palette: StoreThemePalette;
}> = [
  {
    id: 'classic',
    nameAr: 'كلاسيكي أسود وذهبي',
    nameEn: 'Classic black & gold',
    descAr: 'الاختيار الافتراضي الفاخر، يناسب أغلب المطاعم والمتاجر.',
    descEn: 'The luxury default, suits most restaurants and stores.',
    palette: { primary: '#171512', secondary: '#24211C', accent: '#C9A227', surface: '#FAF7F0', acceptedFromLogo: false },
  },
  {
    id: 'emerald',
    nameAr: 'أخضر زمردي وذهبي',
    nameEn: 'Emerald & gold',
    descAr: 'هادئ وراقٍ، جميل للمقاهي والمأكولات الصحية.',
    descEn: 'Calm and refined, lovely for cafes and healthy food.',
    palette: { primary: '#0A3D2C', secondary: '#14532D', accent: '#C9A227', surface: '#F7F5EE', acceptedFromLogo: false },
  },
  {
    id: 'burgundy',
    nameAr: 'عنابي وذهبي',
    nameEn: 'Burgundy & gold',
    descAr: 'دافئ وفخم، يناسب الحلويات والمطاعم الراقية.',
    descEn: 'Warm and rich, suits desserts and fine dining.',
    palette: { primary: '#3B0F1E', secondary: '#6D1F3C', accent: '#D4A24C', surface: '#FBF6F0', acceptedFromLogo: false },
  },
  {
    id: 'navy',
    nameAr: 'كحلي وذهبي',
    nameEn: 'Navy & gold',
    descAr: 'رسمي وموثوق، يناسب المتاجر والخدمات.',
    descEn: 'Formal and trustworthy, suits stores and services.',
    palette: { primary: '#0F1E3A', secondary: '#1D3A6E', accent: '#C9A227', surface: '#F5F7FB', acceptedFromLogo: false },
  },
];

const samePalette = (a: StoreThemePalette, b: StoreThemePalette) =>
  a.primary.toLowerCase() === b.primary.toLowerCase() &&
  a.secondary.toLowerCase() === b.secondary.toLowerCase() &&
  a.accent.toLowerCase() === b.accent.toLowerCase() &&
  a.surface.toLowerCase() === b.surface.toLowerCase();

export const StoreProfileSection: React.FC<{
  org: Organization;
  store: StoreProfile;
  onOpenStorefront: (slug: string) => void;
}> = ({ org, store, onOpenStorefront }) => {
  const { language } = useTheme();
  const { db, session, updateStoreProfile } = usePlatform();
  const { showToast } = useToast();

  const [name, setName] = useState(store.name);
  const [slug, setSlug] = useState(store.slug);
  const [description, setDescription] = useState(store.description);
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(store.logoDataUrl);
  const [palette, setPalette] = useState<StoreThemePalette>(store.palette);
  const [suggestions, setSuggestions] = useState<StoreThemePalette[]>(store.suggestedPalettes);
  const [suggestionIdx, setSuggestionIdx] = useState<number>(store.activeSuggestionIndex);
  const [extracting, setExtracting] = useState(false);
  const [templateNotes, setTemplateNotes] = useState('');
  const [templateRequests, setTemplateRequests] = useState<ServiceRequest[]>([]);
  const [requestingTemplateId, setRequestingTemplateId] = useState<string | null>(null);
  const [customConfig, setCustomConfig] = useState<TemplateCustomConfig>(() =>
    isValidTemplateCustomConfig(store.templateConfig)
      ? {
          ...store.templateConfig,
          layout: templateLayoutOf(store.templateConfig),
          design: decodeDesign(store.templateConfig.palette.designJson, templateLayoutOf(store.templateConfig)),
        }
      : {
          layout: 'classic',
          palette: store.palette,
          font: 'plex',
          sectionOrder: 'offers-first',
          cardStyle: 'rounded',
          design: decodeDesign(store.palette.designJson, 'classic'),
        }
  );
  const design: StoreDesign = normalizeDesign(customConfig.design, customConfig.layout);
  // Shape edits: on the free standard look they save directly; on a
  // paid look they become the customization request draft.
  const editDesign = (patch: Partial<StoreDesign>) => {
    setCustomConfig((prev) => ({
      ...prev,
      design: normalizeDesign({ ...normalizeDesign(prev.design, prev.layout), ...patch }, prev.layout),
    }));
    if (look !== 'standard') setLook('custom');
    markDirty();
  };
  const moveSection = (index: number, dir: -1 | 1) => {
    const sections = [...design.sections];
    const target = index + dir;
    if (target < 0 || target >= sections.length) return;
    [sections[index], sections[target]] = [sections[target], sections[index]];
    editDesign({ sections });
  };
  const [savingDraft, setSavingDraft] = useState(false);
  // One clean template flow (محمد 2026-12-26): look = what the live
  // preview shows. 'standard' free/immediate on save, a paid template
  // id, or 'custom' draft — paid/custom never reach customers until
  // payment + platform-owner activation.
  const liveTemplateId = isValidTemplateCustomConfig(store.templateConfig)
    ? liveTemplateIdFromConfig(store.templateConfig)
    : null;
  const standardLive = liveTemplateId === null;
  const [look, setLook] = useState<string>(() =>
    isValidTemplateCustomConfig(store.templateConfig)
      ? (liveTemplateIdFromConfig(store.templateConfig) ?? 'standard')
      : 'standard'
  );
  // Customization edits ON TOP of the chosen ready-made template.
  const [baseTemplateId, setBaseTemplateId] = useState<string>('custom-design');
  const [customOpen, setCustomOpen] = useState(false);
  const draftLoadedRef = React.useRef(false);
  useEffect(() => {
    if (draftLoadedRef.current) return;
    const latest = templateRequests.find((r) => r.kind === 'custom_template');
    const parsed = latest ? customConfigFromDetails(latest.details) : null;
    if (parsed) {
      setCustomConfig(parsed);
      draftLoadedRef.current = true;
    }
  }, [templateRequests]);
  const saveCustomDraft = async () => {
    if (!session?.userId) {
      showToast(t(language, 'سجّل الدخول أولاً.', 'Sign in first.'), 'error');
      return false;
    }
    setSavingDraft(true);
    try {
      await createServiceRequest({
        orgId: org.id,
        kind: 'custom_template',
        amountSar: null,
        details: customTemplateRequestDetails(customConfig, templateNotes, baseTemplateId),
        createdByUid: session.userId,
      });
      draftLoadedRef.current = true;
      showToast(t(language, templateSaveMessageAr('custom', 'awaiting_payment'), 'Request saved: awaiting payment. Your store keeps its current look until payment and owner activation.'), 'success');
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error', 'error');
      return false;
    } finally {
      setSavingDraft(false);
    }
  };
  useEffect(() => {
    try {
      return subscribeOrgServiceRequests(org.id, setTemplateRequests, () => setTemplateRequests([]));
    } catch {
      setTemplateRequests([]);
      return undefined;
    }
  }, [org.id]);
  const requestPaidTemplate = async (template: PaidStoreTemplate) => {
    if (!session?.userId) {
      showToast(t(language, 'سجّل الدخول أولاً.', 'Sign in first.'), 'error');
      return false;
    }
    setRequestingTemplateId(template.id);
    try {
      await createServiceRequest({
        orgId: org.id,
        kind: template.kind,
        amountSar: null,
        details: templateRequestDetails(template, templateNotes),
        createdByUid: session.userId,
      });
      showToast(t(language, templateSaveMessageAr(template.id, 'awaiting_payment'), 'Request saved: awaiting payment. Your store keeps its current look until payment and owner activation.'), 'success');
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error', 'error');
      return false;
    } finally {
      setRequestingTemplateId(null);
    }
  };
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);

  const sampleProduct = db.products.find((p) => p.orgId === store.orgId && p.isVisibleInStore);
  const selectedPaid = PAID_STORE_TEMPLATES.find((tpl) => tpl.id === look) ?? null;
  const previewPalette: StoreThemePalette =
    look === 'custom' ? customConfig.palette : selectedPaid?.palette ?? palette;
  const previewDesign = design;
  const previewLayout = look === 'standard'
    ? 'classic'
    : look === 'custom'
      ? customConfig.layout
      : selectedPaid?.layout ?? customConfig.layout;
  // The slug is cleaned before saving (Latin letters/digits/dashes
  // only); preview and warnings use the cleaned value, and copying
  // always copies the SAVED link, never unsaved input text.
  const cleanedSlug = cleanSlugInput(slug);
  const slugWillBeCleaned = cleanedSlug !== slug.trim();
  const slugTooShort = cleanedSlug.length < 2;
  const liveUrl = storefrontUrl(
    slugTooShort ? store.slug : cleanedSlug,
    window.location.origin
  );
  const savedUrl = storefrontUrl(store.slug, window.location.origin);
  const slugChanged = !slugTooShort && cleanedSlug !== store.slug;

  const markDirty = () => { setSaved(false); setDirty(true); };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setExtracting(true);
    try {
      // Palette extraction reads the original; what gets saved is a
      // compressed copy that fits the 500k-char Firestore image cap.
      const [compressed, proposals] = await Promise.all([
        compressImageFile(file, 'logo'),
        extractPalettesFromLogo(
          await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(new Error('تعذر قراءة ملف الشعار.'));
            reader.readAsDataURL(file);
          })
        ).catch(() => [] as StoreThemePalette[]),
      ]);
      setLogoDataUrl(compressed);
      markDirty();
      if (proposals.length > 0) {
        setSuggestions(proposals);
        setSuggestionIdx(0);
      }
      showToast(
        t(language, 'تم رفع شعارك وضغطه للحفظ. اختر ألواناً جاهزة أو «ألوان من شعاري» ثم احفظ.', 'Logo uploaded and compressed for saving. Pick a ready theme or "Colors from my logo", then save.'),
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error', 'error');
    } finally {
      setExtracting(false);
    }
  };

  const save = async (paletteToSave: StoreThemePalette) => {
    setSaving(true);
    try {
      // A paid pick saved from the main button is only a request:
      // register it if new, never apply it to the customer store.
      let paidState: ReturnType<typeof templateStateFor> | null = null;
      if (look !== 'standard') {
        const id = look === 'custom' ? baseTemplateId : look;
        paidState = templateStateFor(templateRequests, id, liveTemplateId);
        if (paidState === 'available' || paidState === 'rejected') {
          const ok = look === 'custom'
            ? await saveCustomDraft()
            : selectedPaid ? await requestPaidTemplate(selectedPaid) : false;
          if (!ok) return;
          paidState = 'awaiting_payment';
        }
      }
      await updateStoreProfile(store.orgId, {
        name: name.trim(),
        slug: slug.trim(),
        description,
        logoDataUrl,
        // Free standard design saves directly in the palette map
        // (rules-allowed); a paid design never touches the live
        // palette — it waits in the request for owner activation.
        // Website sections live in the palette map too; a look/color
        // save must never wipe the owner's about/services/team.
        palette: look === 'standard'
          ? {
              ...paletteToSave,
              designJson: encodeDesign(design, 'classic'),
              ...(store.palette.siteJson ? { siteJson: store.palette.siteJson } : {}),
              ...(store.palette.posJson ? { posJson: store.palette.posJson } : {}),
            }
          : {
              ...paletteToSave,
              ...(store.palette.siteJson ? { siteJson: store.palette.siteJson } : {}),
              ...(store.palette.posJson ? { posJson: store.palette.posJson } : {}),
            },
        suggestedPalettes: suggestions,
        activeSuggestionIndex: suggestionIdx,
      });
      if (!slugTooShort) setSlug(cleanedSlug);
      setSaved(true);
      setDirty(false);
      showToast(
        look === 'standard'
          ? t(language, templateSaveMessageAr('standard', null), 'Saved — your customers see it now.')
          : t(language, templateSaveMessageAr(look, paidState), 'Saved. A paid template is only a request until payment and owner activation; your store keeps its current look.'),
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t(language, 'تعذر الحفظ، حاول مرة أخرى.', 'Could not save, please try again.'),
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    void save(palette);
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(savedUrl);
      showToast(
        slugChanged || slugWillBeCleaned
          ? t(language, 'تم نسخ رابط متجرك المحفوظ حالياً. تعديلك على الرابط لم يُحفظ بعد.', 'Copied your currently saved store link. Your link edit is not saved yet.')
          : t(language, 'تم نسخ رابط متجرك.', 'Store link copied.'),
        'success'
      );
    } catch {
      showToast(savedUrl, 'success');
    }
  };

  const fieldHelp = 'mt-1 text-[11px] leading-relaxed text-stone-500';
  const inputCls =
    'w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2.5 text-sm focus:border-[#C9A227] focus:outline-none';

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <form
        onSubmit={handleSave}
        className="xl:col-span-6 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-6"
      >
        <div>
          <h2 className="text-lg font-black">{t(language, 'بيانات متجرك وشكله', 'Your store details & look')}</h2>
          <p className="mt-1 text-sm text-stone-500">
            {t(language, 'كل ما تكتبه هنا يراه عميلك في صفحة متجرك. غيّر، شاهد المعاينة، ثم اضغط «حفظ».', 'Everything here is what your customer sees. Edit, watch the preview, then press Save.')}
          </p>
        </div>

        {/* Simple template picker (محمد 2026-12-26): pick a look,
            free now or premium paid; one button per state. */}
        <section aria-label={t(language, 'شكل متجرك', 'Your store look')} className="space-y-4">
          <div>
            <h3 className="text-xl font-black">{t(language, 'اختر شكل متجرك', 'Pick your store look')}</h3>
            <p className="mt-1 text-sm text-stone-500">
              {t(language, standardLive ? 'العادي مجاناً وهو الذي يعمل الآن. الممتاز بفلوس، ويعمل بعد الدفع وتفعيل صاحب المنصة.' : 'الممتاز المفعّل هو الذي يعمل الآن. العادي مجاناً، والممتاز الآخر بفلوس ويعمل بعد الدفع والتفعيل.', standardLive ? 'Standard is free and live now. Premium is paid, live after payment and owner activation.' : 'The activated premium template is live now. Standard is free; other premium templates are paid.')}
            </p>
          </div>

          <p className="text-sm font-black text-emerald-700 dark:text-emerald-400">{t(language, standardLive ? 'مجاني — يعمل الآن' : 'مجاني', standardLive ? 'Free — live now' : 'Free')}</p>
          <div className={`rounded-3xl border-2 p-4 ${look === 'standard' ? 'border-[#C9A227] ring-2 ring-[#C9A227]/30' : 'border-stone-200 dark:border-stone-800'}`}>
            <button type="button" aria-pressed={look === 'standard'}
              onClick={() => { setLook('standard'); markDirty(); }}
              className="block w-full text-start">
<TemplateMiniPreview layout="classic" palette={palette} storeName={name || store.name} language={language} />
              <span className="mt-3 flex items-center gap-2">
                <span className="flex-1 text-base font-black">{t(language, 'العادي', 'Standard')}</span>
                <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-black text-emerald-700 dark:text-emerald-400">{t(language, 'مجاني', 'Free')}</span>
                {look === 'standard' && <Check className="h-5 w-5 text-[#8A6508] dark:text-[#C9A227]" />}
              </span>
            </button>
            <p className="mt-3 text-xs font-bold text-stone-500">{t(language, 'لون العادي:', 'Standard color:')}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {IDENTITY_PRESETS.map((preset) => {
                const selected = look === 'standard' && samePalette(palette, preset.palette);
                return (
                  <button key={preset.id} type="button" aria-pressed={selected} aria-label={t(language, preset.nameAr, preset.nameEn)}
                    title={t(language, preset.nameAr, preset.nameEn)}
                    onClick={() => { setPalette(preset.palette); setLook('standard'); markDirty(); }}
                    className={`flex items-center gap-2 rounded-full border-2 py-1.5 pe-3 ps-1.5 text-xs font-black ${selected ? 'border-[#C9A227]' : 'border-stone-200 dark:border-stone-800'}`}>
                    <span className="h-6 w-6 rounded-full border border-white/40" style={{ background: `linear-gradient(135deg, ${preset.palette.primary} 55%, ${preset.palette.accent} 55%)` }} />
                    {t(language, preset.nameAr, preset.nameEn)}
                  </button>
                );
              })}
              {suggestions.length > 0 && (
                <button type="button" aria-pressed={look === 'standard' && palette.acceptedFromLogo}
                  onClick={() => { const next = suggestions[suggestionIdx] ?? suggestions[0]; setPalette({ ...next, acceptedFromLogo: true }); setLook('standard'); markDirty(); }}
                  className={`flex items-center gap-2 rounded-full border-2 py-1.5 pe-3 ps-1.5 text-xs font-black ${look === 'standard' && palette.acceptedFromLogo ? 'border-[#C9A227]' : 'border-stone-200 dark:border-stone-800'}`}>
                  <span className="h-6 w-6 rounded-full border border-white/40" style={{ backgroundColor: suggestions[suggestionIdx]?.primary ?? '#171512' }} />
                  {t(language, 'ألوان شعاري', 'My logo colors')}
                </button>
              )}
            </div>
          </div>

          <p className="text-sm font-black text-[#8A6508] dark:text-[#C9A227]">{t(language, 'ممتاز — بفلوس', 'Premium — paid')}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {PAID_STORE_TEMPLATES.map((template) => {
              const state = templateStateFor(templateRequests, template.id, liveTemplateId);
              const selected = look === template.id || (template.id === 'custom-design' && look === 'custom');
              const pal = template.palette ?? customConfig.palette;
              return (
                <button key={template.id} type="button" aria-pressed={selected}
                  onClick={() => {
                    const def = templateDefaultConfig(template);
                    if (def) setCustomConfig(def);
                    setBaseTemplateId(template.id);
                    setCustomOpen(true);
                    if (template.id === 'custom-design') setLook('custom');
                    else setLook(template.id);
                  }}
                  className={`overflow-hidden rounded-3xl border-2 text-start transition ${selected ? 'border-[#C9A227] ring-2 ring-[#C9A227]/30' : 'border-stone-200 dark:border-stone-800 hover:border-[#C9A227]/60'}`}>
                  <span className="block p-3 pb-0"><TemplateMiniPreview layout={template.layout} palette={pal} storeName={name || store.name} language={language} /></span>
                  <span className="block bg-white dark:bg-stone-900 p-4">
                    <span className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 text-base font-black">{t(language, template.nameAr, template.nameEn)}</span>
                      <span className="shrink-0 rounded-full bg-[#C9A227]/20 px-3 py-1 text-xs font-black text-[#8A6508] dark:text-[#C9A227]">{t(language, 'بفلوس', 'Paid')}</span>
                      {selected && <Check className="h-5 w-5 shrink-0 text-[#8A6508] dark:text-[#C9A227]" />}
                    </span>
                    <span className="mt-1 block text-sm text-stone-500">{t(language, template.descAr, template.descEn)}</span>
                    {state !== 'available' && (
                      <span className="mt-2 block text-sm font-black text-amber-700 dark:text-amber-400">
                        {t(language, TEMPLATE_STATE_LABELS[state].ar, TEMPLATE_STATE_LABELS[state].en)}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          <details open={customOpen} onToggle={(e) => setCustomOpen((e.target as HTMLDetailsElement).open)}
            className="rounded-3xl border border-stone-200 dark:border-stone-800 p-4">
            <summary className="cursor-pointer text-base font-black">
              {t(language, 'خصّصه بنفسك: اختر الأشكال وعدّل وأضف', 'Customize it yourself: pick shapes, edit, add')}
              <span className="ms-2 text-xs font-bold text-stone-500">{t(language, 'اختياري', 'Optional')}</span>
            </summary>
            <p className="mt-2 text-sm text-stone-500">
              {t(language, look === 'standard'
                ? 'غيّر الشكل وشاهد المعاينة فوراً، ثم اضغط «حفظ» فيراه عميلك. العادي مجاناً.'
                : 'غيّر الشكل وشاهد المعاينة فوراً. الممتاز لا يراه العميل إلا بعد الدفع وتفعيل صاحب المنصة.',
                look === 'standard'
                  ? 'Change the shape, watch the preview, press Save and customers see it. Standard is free.'
                  : 'Change the shape with an instant preview. Premium reaches customers only after payment and owner activation.')}
            </p>

            {([
              { titleAr: '١) اختر الأشكال', titleEn: '1) Pick the shapes', groups: [
                { labelAr: 'شكل الترويسة', labelEn: 'Header', value: design.headerStyle, labels: HEADER_STYLE_LABELS, apply: (v: string) => editDesign({ headerStyle: v as StoreDesign['headerStyle'] }) },
                { labelAr: 'شكل الواجهة الكبيرة', labelEn: 'Hero', value: design.heroStyle, labels: HERO_STYLE_LABELS, apply: (v: string) => editDesign({ heroStyle: v as StoreDesign['heroStyle'] }) },
                { labelAr: 'شكل بطاقة المنتج', labelEn: 'Product card', value: design.productCard, labels: PRODUCT_CARD_LABELS, apply: (v: string) => editDesign({ productCard: v as StoreDesign['productCard'] }) },
                { labelAr: 'شكل الأزرار', labelEn: 'Buttons', value: design.buttonStyle, labels: BUTTON_STYLE_LABELS, apply: (v: string) => editDesign({ buttonStyle: v as StoreDesign['buttonStyle'] }) },
                { labelAr: 'شكل صورة المنتج', labelEn: 'Product image', value: design.imageStyle, labels: IMAGE_STYLE_LABELS, apply: (v: string) => editDesign({ imageStyle: v as StoreDesign['imageStyle'] }) },
              ] },
            ] as const).map((block) => (
              <div key={block.titleAr} className="mt-4">
                <p className="text-sm font-black">{t(language, block.titleAr, block.titleEn)}</p>
                {block.groups.map((group) => (
                  <div key={group.labelAr} className="mt-3">
                    <p className="mb-1.5 text-xs font-bold text-stone-500">{t(language, group.labelAr, group.labelEn)}</p>
                    <div className="flex flex-wrap gap-2">
                      {Object.entries(group.labels).map(([value, label]) => (
                        <button key={value} type="button" aria-pressed={group.value === value}
                          onClick={() => group.apply(value)}
                          className={`rounded-full border-2 px-3.5 py-2 text-xs font-black ${group.value === value ? 'border-[#C9A227] bg-[#C9A227]/15' : 'border-stone-200 dark:border-stone-800'}`}>
                          {t(language, label.ar, label.en)}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ))}

            <p className="mt-5 text-sm font-black">{t(language, '٢) عدّل', '2) Edit')}</p>
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3">
              {([
                ['primary', t(language, 'اللون الداكن', 'Dark color')],
                ['secondary', t(language, 'لون ثانٍ', 'Second color')],
                ['accent', t(language, 'لون الأزرار', 'Button color')],
                ['surface', t(language, 'خلفية الصفحة', 'Page background')],
              ] as const).map(([key, label]) => (
                <div key={key} className="rounded-xl border border-stone-200 dark:border-stone-800 p-2.5">
                  <label className="mb-1.5 block text-[11px] text-stone-500">{label}</label>
                  <input type="color" aria-label={label} value={customConfig.palette[key]}
                    onChange={(e) => {
                      const next = { ...customConfig.palette, [key]: e.target.value, acceptedFromLogo: false };
                      setCustomConfig({ ...customConfig, palette: next });
                      if (look === 'standard') setPalette(next);
                      else setLook('custom');
                      markDirty();
                    }}
                    className="h-10 w-10 cursor-pointer rounded border-0 bg-transparent" />
                </div>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-sm font-bold" htmlFor="custom-font">{t(language, 'الخط', 'Font')}</label>
                <select id="custom-font" value={customConfig.font} onChange={(e) => { setCustomConfig({ ...customConfig, font: e.target.value as TemplateFont }); if (look !== 'standard') setLook('custom'); markDirty(); }} className={inputCls}>
                  {(Object.keys(TEMPLATE_FONT_LABELS) as TemplateFont[]).map((f) => (
                    <option key={f} value={f}>{t(language, TEMPLATE_FONT_LABELS[f].ar, TEMPLATE_FONT_LABELS[f].en)}</option>
                  ))}
                </select>
              </div>
              {([
                { id: 'font-size', labelAr: 'حجم الخط', labelEn: 'Font size', value: design.fontSize,
                  options: [['small', 'صغير', 'Small'], ['normal', 'عادي', 'Normal'], ['large', 'كبير', 'Large']] as const,
                  apply: (v: string) => editDesign({ fontSize: v as StoreDesign['fontSize'] }) },
                { id: 'spacing', labelAr: 'المسافات', labelEn: 'Spacing', value: design.spacing,
                  options: [['tight', 'ضيقة', 'Tight'], ['normal', 'عادية', 'Normal'], ['roomy', 'واسعة', 'Roomy']] as const,
                  apply: (v: string) => editDesign({ spacing: v as StoreDesign['spacing'] }) },
                { id: 'logo-pos', labelAr: 'موضع الشعار', labelEn: 'Logo position', value: design.logoPosition,
                  options: [['start', 'في البداية', 'Start'], ['center', 'في الوسط', 'Center'], ['end', 'في النهاية', 'End']] as const,
                  apply: (v: string) => editDesign({ logoPosition: v as StoreDesign['logoPosition'] }) },
                { id: 'card-style', labelAr: 'زوايا البطاقات', labelEn: 'Card corners', value: customConfig.cardStyle,
                  options: (Object.keys(TEMPLATE_CARD_STYLE_LABELS) as TemplateCardStyle[]).map((c) => [c, TEMPLATE_CARD_STYLE_LABELS[c].ar, TEMPLATE_CARD_STYLE_LABELS[c].en] as const),
                  apply: (v: string) => { setCustomConfig({ ...customConfig, cardStyle: v as TemplateCardStyle }); if (look !== 'standard') setLook('custom'); markDirty(); } },
              ]).map((field) => (
                <div key={field.id}>
                  <label className="mb-1 block text-sm font-bold" htmlFor={`custom-${field.id}`}>{t(language, field.labelAr, field.labelEn)}</label>
                  <select id={`custom-${field.id}`} value={field.value} onChange={(e) => field.apply(e.target.value)} className={inputCls}>
                    {field.options.map(([value, ar, en]) => (
                      <option key={value} value={value}>{t(language, ar, en)}</option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-sm font-bold" htmlFor="hero-title">{t(language, 'عنوان الواجهة الكبيرة', 'Hero title')}</label>
                <input id="hero-title" type="text" maxLength={80} value={design.heroTitle}
                  placeholder={t(language, 'اتركه فارغاً لاسم متجرك', 'Leave empty for your store name')}
                  onChange={(e) => editDesign({ heroTitle: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-bold" htmlFor="hero-button">{t(language, 'نص زر الواجهة', 'Hero button text')}</label>
                <input id="hero-button" type="text" maxLength={30} value={design.heroButtonText}
                  placeholder={t(language, 'اطلب الآن', 'Order now')}
                  onChange={(e) => editDesign({ heroButtonText: e.target.value })} className={inputCls} />
              </div>
            </div>

            <p className="mt-5 text-sm font-black">{t(language, '٣) أضف ورتّب الأقسام', '3) Add & order sections')}</p>
            <p className="mt-1 text-xs text-stone-500">{t(language, 'الأسهم للترتيب، والعين للإظهار أو الإخفاء. فعّل «بانر أضيفه أنا» أو «قسم نص حر» لإضافتهما.', 'Arrows reorder, the eye shows/hides. Turn on “My banner” or “Free text” to add them.')}</p>
            <ul className="mt-2 space-y-2">
              {design.sections.map((section, index) => (
                <li key={section.id} className="flex items-center gap-2 rounded-xl border border-stone-200 dark:border-stone-800 px-3 py-2">
                  <span className={`flex-1 text-sm font-black ${section.visible ? '' : 'text-stone-400 line-through'}`}>
                    {t(language, DESIGN_SECTION_LABELS[section.id].ar, DESIGN_SECTION_LABELS[section.id].en)}
                  </span>
                  <button type="button" aria-label={t(language, 'حرّك لأعلى', 'Move up')} disabled={index === 0}
                    onClick={() => moveSection(index, -1)} className="rounded-lg border border-stone-200 px-2.5 py-1.5 text-sm font-black disabled:opacity-30 dark:border-stone-800">↑</button>
                  <button type="button" aria-label={t(language, 'حرّك لأسفل', 'Move down')} disabled={index === design.sections.length - 1}
                    onClick={() => moveSection(index, 1)} className="rounded-lg border border-stone-200 px-2.5 py-1.5 text-sm font-black disabled:opacity-30 dark:border-stone-800">↓</button>
                  <button type="button" aria-pressed={section.visible}
                    onClick={() => editDesign({ sections: design.sections.map((x) => x.id === section.id ? { ...x, visible: !x.visible } : x) })}
                    className={`rounded-full px-3 py-1.5 text-xs font-black ${section.visible ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400' : 'bg-stone-500/15 text-stone-500'}`}>
                    {section.visible ? t(language, 'يظهر', 'Shown') : t(language, 'مخفي', 'Hidden')}
                  </button>
                </li>
              ))}
            </ul>
            {design.sections.find((x) => x.id === 'banner')?.visible && (
              <div className="mt-3 grid grid-cols-1 gap-3 rounded-2xl border border-[#C9A227]/40 p-3">
                <p className="text-sm font-black">{t(language, 'بانرك الذي أضفته', 'Your added banner')}</p>
                <input type="text" maxLength={80} value={design.bannerTitle} placeholder={t(language, 'عنوان البانر', 'Banner title')}
                  onChange={(e) => editDesign({ bannerTitle: e.target.value })} className={inputCls} />
                <textarea rows={2} maxLength={160} value={design.bannerText} placeholder={t(language, 'نص البانر', 'Banner text')}
                  onChange={(e) => editDesign({ bannerText: e.target.value })} className={inputCls} />
                <input type="url" dir="ltr" maxLength={300} value={design.bannerImageUrl} placeholder={t(language, 'رابط صورة البانر (اختياري)', 'Banner image link (optional)')}
                  onChange={(e) => editDesign({ bannerImageUrl: e.target.value })} className={`${inputCls} text-start`} />
              </div>
            )}
            {design.sections.find((x) => x.id === 'text')?.visible && (
              <div className="mt-3 grid grid-cols-1 gap-3 rounded-2xl border border-[#C9A227]/40 p-3">
                <p className="text-sm font-black">{t(language, 'قسمك النصي الحر', 'Your free-text section')}</p>
                <input type="text" maxLength={80} value={design.textTitle} placeholder={t(language, 'عنوان القسم، مثال: قصتنا', 'Section title, e.g. Our story')}
                  onChange={(e) => editDesign({ textTitle: e.target.value })} className={inputCls} />
                <textarea rows={3} maxLength={300} value={design.textBody} placeholder={t(language, 'اكتب ما تريد أن يقرأه عميلك', 'Write what customers should read')}
                  onChange={(e) => editDesign({ textBody: e.target.value })} className={inputCls} />
              </div>
            )}
          </details>

          {(() => {
            const state = look === 'standard' ? null
              : templateStateFor(templateRequests, look === 'custom' ? baseTemplateId : look, liveTemplateId);
            const waUrl = premiumTemplateRequestUrl({
              orgName: org.name, storeName: store.name,
              kind: look === 'custom' ? 'custom' : 'premium',
              notes: look === 'custom' ? 'تخصيص خاص' : selectedPaid?.nameAr ?? '',
            });
            const busy = savingDraft || (selectedPaid !== null && requestingTemplateId === selectedPaid.id);
            return (
              <div className="rounded-3xl border-2 border-[#C9A227]/50 bg-[#FAF7F0] dark:bg-stone-950 p-5 text-center">
                {look === 'standard' ? (
                  <>
                    <p className="text-lg font-black text-emerald-700 dark:text-emerald-400">{t(language, standardLive ? 'يعمل الآن' : 'مجاني', standardLive ? 'Live now' : 'Free')}</p>
                    <p className="mt-1 text-sm text-stone-500">{t(language, standardLive ? 'اضغط «حفظ» أسفل الصفحة، ويراه عميلك.' : 'الشكل الممتاز المفعّل يعمل الآن في متجرك.', standardLive ? 'Press Save below and customers see it.' : 'The activated premium look is live in your store now.')}</p>
                  </>
                ) : state === 'active' ? (
                  <p className="text-lg font-black text-emerald-700 dark:text-emerald-400">{t(language, 'يعمل الآن في متجرك', 'Live in your store now')}</p>
                ) : (
                  <>
                    <p className="text-lg font-black">
                      {state && t(language, TEMPLATE_STATE_LABELS[state].ar, TEMPLATE_STATE_LABELS[state].en)}
                    </p>
                    <p className="mt-1 text-sm text-stone-500">
                      {t(language, TEMPLATE_PRICE_LABEL_AR, TEMPLATE_PRICE_LABEL_EN)}
                      {' · '}{t(language, 'يعمل بعد الدفع وتفعيل صاحب المنصة.', 'Live after payment and owner activation.')}
                    </p>
                    {state === 'available' || state === 'rejected' ? (
                      <button type="button" disabled={busy}
                        onClick={() => {
                          const win = window.open('', '_blank');
                          void (look === 'custom' ? saveCustomDraft() : selectedPaid ? requestPaidTemplate(selectedPaid) : Promise.resolve(false))
                            .then((ok) => { if (ok && win) win.location.href = waUrl; else win?.close(); });
                        }}
                        className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#171512] px-6 py-4 text-base font-black text-white hover:bg-[#8A6508] disabled:opacity-50 sm:w-auto">
                        <MessageCircle className="h-5 w-5" />
                        {busy ? t(language, 'لحظة...', 'One moment...') : t(language, 'اطلب وادفع واتساب', 'Request & pay on WhatsApp')}
                      </button>
                    ) : (
                      <a href={waUrl} target="_blank" rel="noreferrer"
                        className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#171512] px-6 py-4 text-base font-black text-white hover:bg-[#8A6508] sm:w-auto">
                        <MessageCircle className="h-5 w-5" />
                        {state === 'awaiting_payment'
                          ? t(language, 'أكمل الدفع واتساب', 'Complete payment on WhatsApp')
                          : t(language, 'اسأل عن التفعيل واتساب', 'Ask about activation on WhatsApp')}
                      </a>
                    )}
                  </>
                )}
              </div>
            );
          })()}
        </section>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-bold mb-1" htmlFor="store-name">{t(language, 'اسم المتجر', 'Store name')}</label>
            <input id="store-name" type="text" required value={name} onChange={(e) => { setName(e.target.value); markDirty(); }} className={inputCls} />
            <p className={fieldHelp}>{t(language, 'الاسم الكبير الذي يظهر أعلى صفحة متجرك.', 'The big name at the top of your store page.')}</p>
          </div>
          <div>
            <label className="block text-sm font-bold mb-1" htmlFor="store-slug">{t(language, 'رابط متجرك', 'Your store link')}</label>
            <input id="store-slug" type="text" required dir="ltr" value={slug} onChange={(e) => { setSlug(e.target.value); markDirty(); }} className={`${inputCls} font-mono-num text-start`} />
            <p className={fieldHelp}>
              {t(language, 'الكلمة الإنجليزية في نهاية رابط متجرك:', 'The English word at the end of your store link:')}{' '}
              <span dir="ltr" className="font-semibold text-[#8A6508] dark:text-[#C9A227] break-all">{liveUrl}</span>
              {slugWillBeCleaned && !slugTooShort && (
                <span className="block mt-1 font-semibold text-amber-700 dark:text-amber-400">
                  {t(
                    language,
                    `تنبيه: سيُنظَّف الرابط قبل الحفظ (أحرف إنجليزية وأرقام وشرطات فقط) ليصبح: ${cleanedSlug}`,
                    `Note: the link will be cleaned before saving (Latin letters, digits and dashes only) to: ${cleanedSlug}`
                  )}
                </span>
              )}
              {slugTooShort && (
                <span className="block mt-1 font-semibold text-amber-700 dark:text-amber-400">
                  {t(
                    language,
                    'تنبيه: الرابط قصير جداً أو بلا أحرف إنجليزية؛ عند الحفظ سيُولَّد رابط تلقائي بدلاً منه. اكتب كلمة إنجليزية من حرفين على الأقل.',
                    'Note: this link is too short or has no Latin letters; saving will generate an automatic link instead. Type an English word of at least two letters.'
                  )}
                </span>
              )}
              {slugChanged && (
                <span className="block mt-1 font-semibold text-amber-700 dark:text-amber-400">
                  {t(language, 'تنبيه: تغيير الرابط يعني أن الرابط القديم لن يعمل بعد الحفظ.', 'Note: changing it means the old link will stop working after saving.')}
                </span>
              )}
            </p>
          </div>
        </div>

        <div>
          <label className="block text-sm font-bold mb-1" htmlFor="store-desc">{t(language, 'وصف قصير لمتجرك', 'Short description')}</label>
          <textarea
            id="store-desc"
            rows={2}
            value={description}
            onChange={(e) => { setDescription(e.target.value); markDirty(); }}
            placeholder={t(language, 'مثال: بروستد مقرمش ووجبات عائلية تصل ساخنة إلى بابك', 'Example: Crispy broasted chicken and family meals, delivered hot')}
            className={inputCls}
          />
          <p className={fieldHelp}>{t(language, 'جملة واحدة ترحّب بعميلك تحت اسم المتجر.', 'One welcoming sentence under your store name.')}</p>
        </div>

        <div className="p-4 rounded-2xl border border-stone-200 dark:border-stone-800 bg-[#FAF7F0] dark:bg-stone-950">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {logoDataUrl ? (
                <img src={logoDataUrl} alt={name} referrerPolicy="no-referrer" className="w-14 h-14 rounded-full object-contain bg-white border border-[#E8E0CF] p-1" />
              ) : (
                <div className="w-14 h-14 rounded-full bg-white dark:bg-stone-900 border border-dashed border-stone-300 dark:border-stone-700 flex items-center justify-center text-stone-400">
                  <Upload className="w-5 h-5" />
                </div>
              )}
              <div>
                <div className="text-sm font-bold">{t(language, 'شعار متجرك', 'Your logo')}</div>
                <div className="text-xs text-stone-500">
                  {t(language, 'يظهر بجانب اسم متجرك. صورة مربعة واضحة هي الأفضل.', 'Shown beside your store name. A clear square image works best.')}
                </div>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#171512] hover:bg-[#8A6508] text-white text-sm font-bold cursor-pointer transition-colors">
              <Upload className="w-4 h-4" />
              <span>{extracting ? t(language, 'لحظة...', 'One moment...') : logoDataUrl ? t(language, 'غيّر الشعار', 'Change logo') : t(language, 'ارفع الشعار', 'Upload logo')}</span>
              <input type="file" accept="image/*" onChange={(e) => void handleLogoUpload(e)} className="hidden" />
            </label>
          </div>
        </div>


        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-3 rounded-xl bg-[#C9A227] hover:bg-[#A67F1A] disabled:opacity-50 text-[#171512] text-sm font-black"
          >
            {saving ? t(language, 'جاري الحفظ...', 'Saving...') : t(language, 'حفظ', 'Save')}
          </button>
          {saved && !dirty && (
            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-700 dark:text-emerald-400">
              <Check className="w-4 h-4" /> {t(language, look === 'standard' ? 'تم الحفظ، ويراه عميلك الآن' : 'تم الحفظ — والممتاز بانتظار الدفع والتفعيل', look === 'standard' ? 'Saved — your customers see it now' : 'Saved — premium awaits payment and activation')}
            </span>
          )}
          {dirty && (
            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-700 dark:text-amber-400">
              {t(language, look === 'standard' ? 'تغييرات غير محفوظة — اضغط «حفظ» ليراها عميلك' : 'اختيارك معاينة فقط — اضغط «حفظ» لتسجيل الطلب، ولا يراه العميل إلا بعد الدفع والتفعيل', look === 'standard' ? 'Unsaved changes — press Save so customers see them' : 'Preview only — press Save to register the request; customers see it after payment and activation')}
            </span>
          )}
          <span className="flex-1" />
          <button type="button" onClick={() => void copyLink()} className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 text-sm font-bold hover:border-[#C9A227]">
            <Link2 className="w-4 h-4" /> {t(language, 'انسخ رابط متجرك', 'Copy store link')}
          </button>
          <button type="button" onClick={() => onOpenStorefront(store.slug)} className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#171512] text-white text-sm font-bold hover:bg-[#8A6508]">
            <ExternalLink className="w-4 h-4" /> {t(language, 'افتح متجرك كما يراه العميل', 'Open your store as customers see it')}
          </button>
        </div>
      </form>

      {/* Mini preview mirroring the real customer storefront */}
      <div className="xl:col-span-6 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-3 xl:sticky xl:top-6">
        <h3 className="text-base font-black">{t(language, 'معاينة متجرك', 'Your store preview')}</h3>
        <p className="text-xs text-stone-500">{t(language, 'تتغير فوراً مع اختيارك.', 'Updates instantly with your choice.')}</p>
        {look !== 'standard' && (
          <p className="rounded-xl bg-amber-500/15 px-3 py-2 text-xs font-black text-amber-800 dark:text-amber-300">
            {t(language, 'معاينة فقط — يراها العميل بعد الدفع والتفعيل.', 'Preview only — customers see it after payment and activation.')}
          </p>
        )}
        <div className="rounded-2xl overflow-hidden border border-[#E8E0CF] shadow-sm" style={{ backgroundColor: previewPalette.surface }}>
          {/* White header like the storefront */}
          <div data-preview-header={previewDesign.headerStyle} className={`px-4 py-3 flex items-center justify-between gap-2 border-b ${previewDesign.headerStyle === 'light' ? 'bg-white border-[#E8E0CF]' : 'border-transparent'}`}
            style={previewDesign.headerStyle === 'dark' ? { backgroundColor: previewPalette.primary }
              : previewDesign.headerStyle === 'accent' ? { backgroundColor: previewPalette.accent }
              : previewDesign.headerStyle === 'minimal' ? { backgroundColor: previewPalette.surface } : undefined}>
            <div className={`flex items-center gap-2.5 min-w-0 ${previewDesign.logoPosition === 'center' ? 'order-2 mx-auto' : previewDesign.logoPosition === 'end' ? 'order-3' : 'order-1'}`}>
              {logoDataUrl ? (
                <img src={logoDataUrl} alt={name} referrerPolicy="no-referrer" className="w-10 h-10 rounded-full object-contain bg-white border border-[#E8E0CF] p-0.5 shrink-0" />
              ) : (
                <span className="w-10 h-10 rounded-full flex items-center justify-center font-black shrink-0" style={{ backgroundColor: previewPalette.primary, color: previewPalette.accent }}>
                  {name.trim().slice(0, 1) || 'م'}
                </span>
              )}
              <span className="min-w-0">
                <span className={`block font-black text-sm truncate ${previewDesign.headerStyle === 'dark' ? 'text-white' : 'text-[#171512]'}`}>{name || t(language, 'اسم متجرك', 'Your store')}</span>
                <span className="block text-[10px]" style={{ color: previewPalette.accent }}>{t(language, 'الرئيسية · الوجبات المميزة · المنيو', 'Home · Featured · Menu')}</span>
              </span>
            </div>
            <span className={`px-3 py-1.5 text-[11px] font-black shrink-0 ${previewDesign.buttonStyle === 'sharp' ? 'rounded-none' : previewDesign.buttonStyle === 'pill' ? 'rounded-full px-5' : 'rounded-xl'} ${previewDesign.logoPosition === 'end' ? 'order-1' : 'order-3'}`} style={{ backgroundColor: previewPalette.accent, color: '#171512' }}>
              {t(language, 'السلة', 'Cart')}
            </span>
          </div>
          {/* Hero preview in the chosen shape, like the storefront */}
          {previewDesign.heroStyle !== 'none' && (
          <div data-preview-hero={previewDesign.heroStyle} className={`px-5 ${previewDesign.heroStyle === 'compact' ? 'py-4 text-[#171512]' : 'py-6 text-white'} ${previewDesign.heroStyle === 'frame' ? 'text-center border-b-4 border-double' : ''} ${previewDesign.heroStyle === 'arch' ? 'rounded-t-[4rem] mx-3 mt-3' : ''}`}
            style={previewDesign.heroStyle === 'compact' ? { backgroundColor: previewPalette.surface } : { background: `linear-gradient(135deg, ${previewPalette.primary}, ${previewPalette.secondary})`, borderColor: previewPalette.accent }}>
            <div className="text-[10px] font-bold tracking-wide" style={{ color: previewPalette.accent }}>{t(language, 'أهلاً بك في', 'Welcome to')}</div>
            <div className="mt-1 text-xl font-black leading-snug">{previewDesign.heroTitle.trim() || name || t(language, 'اسم متجرك', 'Your store')}</div>
            <p className="mt-1.5 text-xs leading-relaxed opacity-90">
              {description || t(language, 'وصفك القصير سيظهر هنا ليرحّب بعميلك.', 'Your short description will welcome customers here.')}
            </p>
            <span className={`inline-block mt-3 px-4 py-2 text-xs font-black ${previewDesign.buttonStyle === 'sharp' ? 'rounded-none' : previewDesign.buttonStyle === 'pill' ? 'rounded-full px-6' : 'rounded-xl'}`} style={{ backgroundColor: previewPalette.accent, color: '#171512' }}>
              {previewDesign.heroButtonText.trim() || t(language, 'اطلب الآن', 'Order now')}
            </span>
          </div>
          )}
          {/* Product card like the storefront */}
          <div className="p-4">
            <div className="text-center text-xs font-black mb-3" style={{ color: previewPalette.accent }}>
              {t(language, 'الوجبات المميزة', 'Featured meals')}
            </div>
            <div data-preview-card={previewDesign.productCard} className={`overflow-hidden mx-auto border ${previewDesign.productCard === 'wide' || previewDesign.productCard === 'list' ? 'flex max-w-full' : 'max-w-[240px]'} ${previewLayout === 'royal' ? 'rounded-2xl bg-[#14121C] text-white border-transparent' : previewLayout === 'modern' ? 'rounded-none bg-[#111827] text-white border-white/10 shadow-xl' : previewLayout === 'oasis' ? 'rounded-t-[3rem] rounded-b-2xl bg-white border-[#E8E0CF]' : 'rounded-2xl bg-white border-[#E8E0CF]'}`}>
              {sampleProduct?.imageDataUrl ? (
                <img src={sampleProduct.imageDataUrl} alt={sampleProduct.name} referrerPolicy="no-referrer" className={`${previewDesign.imageStyle === 'sharp' ? 'rounded-none' : previewDesign.imageStyle === 'arch' ? 'rounded-t-[3rem]' : previewDesign.imageStyle === 'circle' ? 'rounded-full aspect-square' : 'rounded-xl'} ${previewDesign.productCard === 'grid' ? 'h-24 w-full' : 'h-full min-h-24 w-2/5 shrink-0'} object-cover`} />
              ) : (
                <div className={`${previewDesign.imageStyle === 'arch' ? 'rounded-t-[3rem]' : previewDesign.imageStyle === 'circle' ? 'rounded-full' : ''} ${previewDesign.productCard === 'grid' ? 'h-24 w-full' : 'min-h-24 w-2/5 shrink-0'} flex items-center justify-center`} style={{ background: `radial-gradient(circle at 50% 40%, ${previewPalette.secondary}, ${previewPalette.primary})` }}>
                  <span className="w-12 h-12 rounded-full border-2 flex items-center justify-center font-black text-lg" style={{ borderColor: previewPalette.accent, color: previewPalette.accent }}>
                    {(sampleProduct?.name ?? name).trim().slice(0, 1) || 'م'}
                  </span>
                </div>
              )}
              <div className={`p-3 ${previewLayout === 'royal' || previewLayout === 'modern' ? 'text-white' : 'text-[#171512]'}`}>
                <div className="text-sm font-black truncate">{sampleProduct?.name ?? t(language, 'منتجك المميز', 'Your featured product')}</div>
                <div className="mt-1 flex items-center justify-between">
                  <span className="text-sm font-black" style={{ color: previewPalette.accent }}>
                    {sampleProduct ? formatCurrency(sampleProduct.basePrice, org.currency, language) : '—'}
                  </span>
                  <span className={`px-3 py-1 text-[11px] font-black text-white ${previewDesign.buttonStyle === 'sharp' ? 'rounded-none' : previewDesign.buttonStyle === 'pill' ? 'rounded-full px-5' : 'rounded-xl'}`} style={{ backgroundColor: previewPalette.primary }}>
                    {t(language, 'اطلب الآن', 'Order now')}
                  </span>
                </div>
              </div>
            </div>
            <div data-preview-sections className="mx-auto mt-4 max-w-[320px] space-y-1.5">
              {previewDesign.sections.filter((x) => x.visible).map((section) => (
                <div key={section.id} className="rounded-lg border border-[#E8E0CF] bg-white/70 px-3 py-1.5 text-center text-[11px] font-black text-[#6B6252]">
                  {section.id === 'banner' && previewDesign.bannerTitle
                    ? previewDesign.bannerTitle
                    : section.id === 'text' && previewDesign.textTitle
                      ? previewDesign.textTitle
                      : t(language, DESIGN_SECTION_LABELS[section.id].ar, DESIGN_SECTION_LABELS[section.id].en)}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const BranchesSection: React.FC<{ org: Organization }> = ({ org }) => {
  const { language } = useTheme();
  const { db, session, saveBranch, deleteBranch } = usePlatform();
  const { showToast } = useToast();
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);

  const branches = db.branches.filter((b) => b.orgId === org.id);
  const orgStore = db.stores.find((s) => s.orgId === org.id);
  const storeName = orgStore?.name;
  const isFirstBranch = branches.length === 0;
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Branch | null>(null);
  // Paid extra-branch request (محمد 2026-12-26): the organization
  // only REQUESTS. Creation is by the platform owner from his
  // dashboard after payment — no self-approval checkbox here.
  const [requestOpen, setRequestOpen] = useState(false);
  const [reqBranchName, setReqBranchName] = useState('');
  const [reqCity, setReqCity] = useState('');
  const [reqPlanId] = useState<SubscriptionPlanId>(org.planId ?? 'starter');
  const [reqSyncSourceId, setReqSyncSourceId] = useState('');
  const [sendingRequest, setSendingRequest] = useState(false);
  const [savingBranch, setSavingBranch] = useState(false);

  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [workingHours, setWorkingHours] = useState('09:00 - 23:00');
  const [status, setStatus] = useState<Branch['status']>('open');
  const [supportsPickup, setSupportsPickup] = useState(true);
  const [supportsDelivery, setSupportsDelivery] = useState(true);
  const [deliveryFee, setDeliveryFee] = useState(String(org.defaultDeliveryFee || 0));

  const openNew = (prefillName = '') => {
    setEditing(null);
    setName(prefillName);
    setAddress('');
    setPhone('');
    setWorkingHours('09:00 - 23:00');
    setStatus('open');
    setSupportsPickup(true);
    setSupportsDelivery(true);
    setDeliveryFee(String(org.defaultDeliveryFee || 0));
    setModalOpen(true);
  };

  const openEdit = (br: Branch) => {
    setEditing(br);
    setName(br.name);
    setAddress(br.address);
    setPhone(br.phone);
    setWorkingHours(br.workingHours);
    setStatus(br.status);
    setSupportsPickup(br.supportsPickup);
    setSupportsDelivery(br.supportsDelivery);
    setDeliveryFee(String(br.deliveryFee));
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Extra branches are paid: direct creation only for the first
    // branch, or after the owner approved the paid request.
    if (!editing && !isFirstBranch) {
      showToast(
        t(language, 'الفرع الإضافي لا يُنشأ من حساب المؤسسة: أرسل طلب إضافة فرع، وبعد الدفع ينشئه صاحب المنصة من لوحته.', 'Extra branches are not created from the organization account: send a branch request; after payment the platform owner creates it from his dashboard.'),
        'error'
      );
      return;
    }
    setSavingBranch(true);
    try {
      const saved = await saveBranch(org.id, {
        id: editing?.id,
        name,
        address,
        phone,
        workingHours,
        status,
        supportsPickup,
        supportsDelivery,
        deliveryFee: Number(deliveryFee) || 0,
      });
      if (!editing && isFirstBranch) {
        // First branch keeps products as they are (no source branch
        // to sync from; emptying it would break store setup).
        showToast(t(language, 'تم إنشاء فرعك الأول، ومنتجاتك متاحة فيه كما هي.', 'First branch created; your products are available in it as set.'), 'success');
      } else {
        showToast(t(language, 'تم حفظ بيانات الفرع.', 'Branch saved.'), 'success');
      }
      setModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر الحفظ', 'error');
    } finally {
      setSavingBranch(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div><h2 className="text-lg font-black">{t(language, 'فروعك', 'Your branches')}</h2><p className="text-sm text-stone-500 mt-0.5">{t(language, 'كل فرع يستقبل الطلبات بعنوانه وساعات عمله.', 'Each branch receives orders with its own address and hours.')}</p></div>
          <p className="text-xs text-stone-500">
            {t(language, 'أضف فروع المؤسسة وحدد ساعات العمل وخيارات الاستلام والتوصيل لكل فرع.', 'Add organization branches with hours and pickup/delivery rules.')}
          </p>
        </div>
        {isFirstBranch ? (
          <button
            type="button"
            onClick={() => openNew()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C9A227] hover:bg-[#A67F1A] text-[#171512] text-sm font-semibold"
          >
            <Plus className="w-4 h-4" />
            <span>{t(language, 'إضافة فرعك الأول', 'Add your first branch')}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setRequestOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C9A227] hover:bg-[#A67F1A] text-[#171512] text-sm font-semibold"
          >
            <Plus className="w-4 h-4" />
            <span>{t(language, 'طلب إضافة فرع', 'Request an extra branch')}</span>
          </button>
        )}
      </div>

      {!isFirstBranch && (
        <p className="text-xs text-stone-500 leading-relaxed">
          {t(language, 'فرعك الأول ضمن باقتك. كل فرع إضافي بطلب مدفوع حسب باقتك (49/49/39 ر.س شهرياً أو بالاتفاق للمؤسسات)، ينشئه صاحب المنصة بعد الدفع، ويبدأ فارغاً بلا منتجات إلا إن اخترت مزامنته من فرع قائم في الطلب.', 'Your first branch is included. Each extra branch is a paid request by plan (49/49/39 SAR monthly, or by agreement for Enterprise), created by the platform owner after payment, starting empty unless you choose sync in the request.')}
        </p>
      )}

      {orgStore && (
        <MenuQrCard
          language={language}
          storeName={orgStore.name}
          storeSlug={orgStore.slug}
          branches={branches}
          showToast={showToast}
        />
      )}

      {branches.length === 0 ? (
        <EmptyState
          icon={GitBranch}
          title={t(language, 'لا توجد فروع مضافة بعد', 'No branches added yet')}
          description={t(language, 'أضف فرعك الأول ليتمكن العملاء من اختياره وإرسال الطلبات.', 'Add your first branch so customers can select it and place orders.')}
          actionLabel={t(language, 'إضافة فرعك الأول', 'Add your first branch')}
          onAction={() => openNew()}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {branches.map((br) => (
            <div key={br.id} className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-base font-bold">{br.name}</h3>
                <span
                  className={`text-xs font-semibold ${
                    br.status === 'open'
                      ? 'text-emerald-600'
                      : br.status === 'closed'
                        ? 'text-amber-600'
                        : 'text-rose-600'
                  }`}
                >
                  {br.status === 'open'
                    ? t(language, 'مفتوح', 'Open')
                    : br.status === 'closed'
                      ? t(language, 'مغلق مؤقتاً', 'Closed')
                      : t(language, 'معطل', 'Inactive')}
                </span>
              </div>
              <div className="text-xs text-stone-600 dark:text-stone-400 space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span>{br.address || '-'}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 shrink-0" />
                  <span className="font-mono-num">{br.phone || '-'}</span>
                </div>
                <div>{t(language, 'ساعات العمل:', 'Hours:')} {br.workingHours}</div>
                <div>
                  {br.supportsPickup ? t(language, 'استلام من الفرع', 'Pickup') : ''}{' '}
                  {br.supportsPickup && br.supportsDelivery ? '·' : ''}{' '}
                  {br.supportsDelivery
                    ? `${t(language, 'توصيل', 'Delivery')} (${formatCurrency(br.deliveryFee, org.currency, language)})`
                    : ''}
                </div>
              </div>
              <div className="pt-2 flex items-center gap-2 border-t border-stone-100 dark:border-stone-800">
                <button
                  type="button"
                  onClick={() => openEdit(br)}
                  className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold hover:border-[#C9A227]"
                >
                  {t(language, 'تعديل', 'Edit')}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPendingDelete({
                      title: br.name,
                      description: t(
                        language,
                        'سيُحذف الفرع نهائياً مع أسعاره وتوفر منتجاته الخاصة به، ولن يستقبل طلبات بعد الآن. الطلبات السابقة لا تتأثر.',
                        'The branch will be permanently deleted with its branch prices and availability, and will stop receiving orders. Past orders are unaffected.'
                      ),
                      run: () => deleteBranch(org.id, br.id),
                      onDone: () =>
                        showToast(t(language, 'تم حذف الفرع.', 'Branch deleted.'), 'info'),
                    })
                  }
                  className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                  aria-label="Delete branch"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? t(language, 'تعديل بيانات الفرع', 'Edit Branch') : t(language, 'إضافة فرع جديد', 'Add Branch')}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">{t(language, 'اسم الفرع *', 'Branch Name *')}</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">{t(language, 'العنوان', 'Address')}</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">{t(language, 'رقم التواصل', 'Contact Phone')}</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{t(language, 'ساعات العمل', 'Working Hours')}</label>
              <input
                type="text"
                value={workingHours}
                onChange={(e) => setWorkingHours(e.target.value)}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">{t(language, 'حالة الفرع', 'Status')}</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as Branch['status'])}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
              >
                <option value="open">{t(language, 'مفتوح ويستقبل الطلبات', 'Open')}</option>
                <option value="closed">{t(language, 'مغلق مؤقتاً', 'Temporarily Closed')}</option>
                <option value="inactive">{t(language, 'غير نشط', 'Inactive')}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{t(language, 'رسوم التوصيل', 'Delivery Fee')}</label>
              <input
                type="number"
                min="0"
                step="0.5"
                value={deliveryFee}
                onChange={(e) => setDeliveryFee(e.target.value)}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm font-mono-num"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-4 pt-1">
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={supportsPickup}
                onChange={(e) => setSupportsPickup(e.target.checked)}
              />
              <span>{t(language, 'يدعم الاستلام من الفرع', 'Supports Pickup')}</span>
            </label>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={supportsDelivery}
                onChange={(e) => setSupportsDelivery(e.target.checked)}
              />
              <span>{t(language, 'يدعم التوصيل', 'Supports Delivery')}</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-sm"
            >
              {t(language, 'إلغاء', 'Cancel')}
            </button>
            <button type="submit" disabled={savingBranch} className="px-5 py-2 rounded-lg bg-[#C9A227] text-[#171512] text-sm font-semibold disabled:opacity-50">
              {savingBranch ? t(language, 'جاري الحفظ...', 'Saving...') : t(language, 'حفظ الفرع', 'Save Branch')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Paid extra-branch request: WhatsApp to the owner, manual
          activation after payment (no in-system payment yet). */}
      <Modal
        isOpen={requestOpen}
        onClose={() => setRequestOpen(false)}
        title={t(language, 'طلب إضافة فرع', 'Request an extra branch')}
        subtitle={t(language, 'اطلب وادفع واتساب، وصاحب المنصة ينشئ الفرع بعد الدفع. يبدأ فارغاً إلا إن اخترت نسخ منتجات فرع آخر.', 'Request and pay on WhatsApp; the owner creates the branch after payment. It starts empty unless you copy another branch.')}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1" htmlFor="req-branch-name">{t(language, 'اسم الفرع الجديد *', 'New branch name *')}</label>
            <input
              id="req-branch-name"
              type="text"
              value={reqBranchName}
              onChange={(e) => setReqBranchName(e.target.value)}
              placeholder={t(language, 'مثال: فرع حي النرجس', 'Example: Al Narjis branch')}
              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <div>
              <label className="block text-xs font-medium mb-1" htmlFor="req-city">{t(language, 'المدينة', 'City')}</label>
              <input
                id="req-city"
                type="text"
                value={reqCity}
                onChange={(e) => setReqCity(e.target.value)}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="rounded-xl border border-[#C9A227]/60 bg-[#FAF7F0] dark:bg-stone-950 p-3.5 text-sm leading-relaxed">
            {t(
              language,
              `سعر الفرع الإضافي: ${extraBranchFeeLabelAr(reqPlanId)}. فروعك الآن: ${branches.length}.`,
              `Extra branch price: ${extraBranchFeeLabelAr(reqPlanId)}. Branches now: ${branches.length}.`
            )}
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" htmlFor="req-sync">{t(language, 'منتجات الفرع الجديد؟', 'New branch products?')}</label>
            <select id="req-sync" value={reqSyncSourceId} onChange={(e) => setReqSyncSourceId(e.target.value)} className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm">
              <option value="">{t(language, 'فارغ، بلا منتجات', 'Empty, no products')}</option>
              {branches.map((br) => (
                <option key={br.id} value={br.id}>{t(language, `انسخ منتجات فرع ${br.name}`, `Copy products of ${br.name}`)}</option>
              ))}
            </select>
          </div>
          <button
            type="button"
            disabled={sendingRequest || !reqBranchName.trim()}
            onClick={() => {
              if (!session?.userId) { showToast(t(language, 'سجّل الدخول أولاً.', 'Sign in first.'), 'error'); return; }
              const win = window.open('', '_blank');
              setSendingRequest(true);
              void createServiceRequest({
                orgId: org.id,
                kind: 'extra_branch',
                amountSar: SUBSCRIPTION_PLANS.find((pl) => pl.id === reqPlanId)?.extraBranchFeeSar ?? null,
                details: extraBranchRequestDetails({
                  branchName: reqBranchName.trim(),
                  city: reqCity.trim(),
                  syncSourceBranchId: reqSyncSourceId,
                  syncSourceBranchName: branches.find((b) => b.id === reqSyncSourceId)?.name ?? '',
                }),
                createdByUid: session.userId,
              }).then(() => {
                showToast(t(language, 'سُجّل طلبك: بانتظار الدفع.', 'Saved: awaiting payment.'), 'success');
                setRequestOpen(false);
                if (win) win.location.href = branchRequestUrl({
                  orgName: org.name, storeName, planId: reqPlanId,
                  branchName: reqBranchName.trim(), city: reqCity.trim() || undefined,
                  currentBranches: branches.length,
                });
              }).catch((err) => { win?.close(); showToast(err instanceof Error ? err.message : 'تعذر تسجيل الطلب', 'error'); })
                .finally(() => setSendingRequest(false));
            }}
            className="inline-flex w-full items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#C9A227] text-[#171512] text-sm font-black disabled:opacity-40"
          >
            <Plus className="w-4 h-4" />
            {sendingRequest ? t(language, 'لحظة...', 'One moment...') : t(language, 'اطلب وادفع واتساب', 'Request & pay on WhatsApp')}
          </button>
        </div>
      </Modal>

      <ConfirmDeleteModal
        pending={pendingDelete}
        onClose={() => setPendingDelete(null)}
        onError={(msg) => showToast(msg, 'error')}
      />
    </div>
  );
};

export const BranchSyncSection: React.FC<{ org: Organization }> = ({ org }) => {
  const { language } = useTheme();
  const {
    db,
    session,
    syncAllProductsToBranch,
    syncAllProductsToAllBranches,
    upsertBranchOverride,
  } = usePlatform();
  const { showToast } = useToast();

  const branches = db.branches.filter((b) => {
    if (b.orgId !== org.id) return false;
    if (session?.role === 'employee' && session.branchIds.length > 0) {
      return session.branchIds.includes(b.id);
    }
    return true;
  });
  const products = db.products.filter((p) => p.orgId === org.id);
  const [selectedBranchId, setSelectedBranchId] = useState<string>(branches[0]?.id ?? '');
  // Branch price edits are drafts until blur/Enter, so typing never
  // writes to Firestore on every keystroke.
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});

  const currentBranchId = branches.some((b) => b.id === selectedBranchId)
    ? selectedBranchId
    : branches[0]?.id ?? '';

  if (branches.length === 0 || products.length === 0) {
    return (
      <EmptyState
        icon={Layers}
        title={t(language, 'أضف الفروع والمنتجات أولاً للمزامنة', 'Add branches and products first')}
        description={t(
          language,
          'تتيح لك مزامنة الفروع التحكم بتوفر كل منتج وسعره الخاص في كل فرع بشكل مستقل.',
          'Branch sync lets you control product availability and custom pricing independently per branch.'
        )}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold">{t(language, 'مزامنة الفروع والتسعير المخصص', 'Branch Sync & Custom Pricing')}</h2>
          <p className="text-xs text-stone-500">
            {t(
              language,
              'الفرع الأول هو الأساسي، وكل فرع إضافي يبدأ فارغاً: لا يظهر فيه منتج إلا بمزامنة أو تفعيل صريح منك هنا.',
              'The first branch is primary; every extra branch starts empty without your explicit sync or enable here.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void syncAllProductsToBranch(org.id, currentBranchId)
                .then((count) =>
                  showToast(
                    t(language, `تمت مزامنة ${count} منتج مع الفرع المحدد.`, `Synced ${count} products to selected branch.`),
                    'success'
                  )
                )
                .catch((err) => showToast(err instanceof Error ? err.message : 'Error', 'error'));
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold hover:border-[#C9A227]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{t(language, 'مزامنة الفرع المحدد', 'Sync Selected Branch')}</span>
          </button>

          {session?.role === 'organization_manager' && (
            <button
              type="button"
              onClick={() => {
                void syncAllProductsToAllBranches(org.id)
                  .then((count) =>
                    showToast(
                      t(language, `تمت مزامنة ${count} سجل عبر جميع الفروع.`, `Synced ${count} product-branch entries.`),
                      'success'
                    )
                  )
                  .catch((err) => showToast(err instanceof Error ? err.message : 'Error', 'error'));
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#C9A227] text-[#171512] text-xs font-semibold"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{t(language, 'مزامنة جميع المنتجات لكل الفروع', 'Sync All to All Branches')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Branch Selector Tabs */}
      <div className="flex flex-wrap gap-2">
        {branches.map((br) => (
          <button
            key={br.id}
            type="button"
            onClick={() => setSelectedBranchId(br.id)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold border transition-colors ${
              currentBranchId === br.id
                ? 'bg-[#171512] text-white border-[#171512]'
                : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-800 hover:border-[#C9A227]'
            }`}
          >
            {br.name}
          </button>
        ))}
      </div>

      {/* Products Matrix for Selected Branch */}
      <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-stone-200 dark:border-stone-800 text-xs text-stone-500">
              <th className="py-3 px-4 text-start">{t(language, 'المنتج', 'Product')}</th>
              <th className="py-3 px-4 text-start">{t(language, 'السعر الأساسي', 'Base Price')}</th>
              <th className="py-3 px-4 text-start">{t(language, 'سعر خاص بالفرع', 'Branch Custom Price')}</th>
              <th className="py-3 px-4 text-start">{t(language, 'التوفر بهذا الفرع', 'Branch Availability')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
            {products.map((prod) => {
              const override = db.branchOverrides.find(
                (o) => o.orgId === org.id && o.branchId === currentBranchId && o.productId === prod.id
              );
              const isAvail = isProductAvailableInBranch({
                product: prod, branchId: currentBranchId,
                branches: db.branches.filter((b) => b.orgId === org.id),
                overrides: db.branchOverrides,
              });
              const savedPriceValue = override?.customPrice !== null && override?.customPrice !== undefined ? String(override.customPrice) : '';
              const draftKey = `${currentBranchId}:${prod.id}`;
              const customPriceValue = priceDrafts[draftKey] ?? savedPriceValue;
              const commitPriceDraft = () => {
                const draft = priceDrafts[draftKey];
                if (draft === undefined || draft === savedPriceValue) {
                  if (draft !== undefined) {
                    setPriceDrafts((prev) => {
                      const next = { ...prev };
                      delete next[draftKey];
                      return next;
                    });
                  }
                  return;
                }
                const parsed = draft.trim() === '' ? null : Number(draft);
                if (parsed !== null && (!Number.isFinite(parsed) || parsed < 0)) {
                  showToast(t(language, 'سعر الفرع يجب أن يكون رقماً غير سالب.', 'Branch price must be a non-negative number.'), 'error');
                  setPriceDrafts((prev) => {
                    const next = { ...prev };
                    delete next[draftKey];
                    return next;
                  });
                  return;
                }
                void upsertBranchOverride(org.id, currentBranchId, prod.id, {
                  isAvailable: isAvail,
                  customPrice: parsed,
                })
                  .then(() => {
                    setPriceDrafts((prev) => {
                      const next = { ...prev };
                      delete next[draftKey];
                      return next;
                    });
                  })
                  .catch((err) => {
                    // Revert the draft to the last saved value on failure.
                    setPriceDrafts((prev) => {
                      const next = { ...prev };
                      delete next[draftKey];
                      return next;
                    });
                    showToast(err instanceof Error ? err.message : 'Error', 'error');
                  });
              };

              return (
                <tr key={prod.id}>
                  <td className="py-3 px-4 font-semibold">{prod.name}</td>
                  <td className="py-3 px-4 font-mono-num">
                    {formatCurrency(prod.basePrice, org.currency, language)}
                  </td>
                  <td className="py-3 px-4">
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      placeholder={t(language, 'الافتراضي', 'Default')}
                      value={customPriceValue}
                      onChange={(e) =>
                        setPriceDrafts((prev) => ({ ...prev, [draftKey]: e.target.value }))
                      }
                      onBlur={commitPriceDraft}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          (e.target as HTMLInputElement).blur();
                        }
                      }}
                      className="w-32 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2.5 py-1.5 text-xs font-mono-num"
                    />
                  </td>
                  <td className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => {
                        void upsertBranchOverride(org.id, currentBranchId, prod.id, {
                          isAvailable: !isAvail,
                          customPrice: override?.customPrice ?? null,
                        }).catch((err) =>
                          showToast(err instanceof Error ? err.message : 'Error', 'error')
                        );
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        isAvail
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                          : 'bg-rose-500/15 text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {isAvail ? t(language, 'متاح بالفرع', 'Available') : t(language, 'موقوف بالفرع', 'Unavailable')}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
