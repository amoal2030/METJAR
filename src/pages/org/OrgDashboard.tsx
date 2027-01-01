import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  CreditCard,
  FolderTree,
  GitBranch,
  Globe,
  History,
  Home,
  LifeBuoy,
  Image as ImageIcon,
  Layers,
  ListPlus,
  Package,
  RefreshCw,
  Settings,
  Shield,
  ShoppingBag,
  ScanBarcode,
  Smartphone,
  Store,
  Tag,
  Users,
} from 'lucide-react';
import { DashboardLayout, NavItem } from '../../layouts/DashboardLayout';
import { BrandState } from '../../components/common/BrandState';
import { useTheme } from '../../contexts/ThemeContext';
import { usePlatform } from '../../contexts/PlatformContext';
import { t } from '../../utils/i18n';
import { storefrontPath } from '../../utils/storefrontRouting';
import {
  subscriptionRenewalRequestUrl,
  subscriptionState,
} from '../../services/subscription';
import { orgPlanId } from '../../services/planLimits';
import {
  BranchSyncSection,
  BranchesSection,
  OrgHomeSection,
  StoreProfileSection,
} from './sections/StoreAndBranchesSections';
import {
  BannersSection,
  CategoriesSection,
  OffersHistorySection,
  OffersSection,
  OptionsAddonsSection,
  ProductsSection,
} from './sections/CatalogAndMarketingSections';
import { SiteContentSection } from './sections/SiteContentSection';
import { MobileAppSection } from './sections/MobileAppSection';
import { AutoPrintWatcher, PosSection } from './sections/PosSection';
import { posTerms } from '../../services/groceryPos';
import { CASHIER_ONLY_SECTIONS, isCashierOnly } from '../../services/posPhase3';
import { HelpCenterSection } from '../../components/help/HelpCenter';
import { GrowthOrgSection } from '../../components/growth/GrowthPanels';
import { catalogTerms, resolveBusinessType } from '../../services/businessTypes';
import {
  CustomersSection,
  DomainsSection,
  OrdersSection,
  OrgSettingsSection,
  PaymentSettingsSection,
  PermissionsSection,
  ReportsSection,
  StaffSection,
} from './sections/OperationsAndSettingsSections';

interface OrgDashboardProps {
  onOpenStorefront: (slug: string) => void;
  /** Return to the landing page / sign-in gates without signing out. */
  onExitToLanding?: () => void;
}

export const OrgDashboard: React.FC<OrgDashboardProps> = ({
  onOpenStorefront,
  onExitToLanding,
}) => {
  const { language } = useTheme();
  const { db, session, hasPermission, logout } = usePlatform();

  const org = db.organizations.find((o) => o.id === session?.orgId);
  const store = db.stores.find((s) => s.orgId === session?.orgId);

  const isOrgAdmin = session?.role === 'organization_manager';

  const newOrdersCount = useMemo(() => {
    if (!org) return 0;
    return db.orders.filter(
      (o) =>
        o.orgId === org.id &&
        o.status === 'new' &&
        (isOrgAdmin || session?.branchIds.length === 0 || session?.branchIds.includes(o.branchId))
    ).length;
  }, [db.orders, org, isOrgAdmin, session?.branchIds]);

  // All 18 sections of the Organization Panel, filtered strictly by RBAC for staff
  const navItems: NavItem[] = useMemo(() => {
    const profile = resolveBusinessType(org?.businessType);
    const terms = catalogTerms(profile);
    const items: Array<NavItem & { allowed: boolean }> = [
      { id: 'home', labelAr: 'الرئيسية', labelEn: 'Home', icon: Home, groupAr: 'البداية', groupEn: 'Start', allowed: true },
      { id: 'store_profile', labelAr: 'بيانات المتجر وشكله', labelEn: 'Store & Look', icon: Store, groupAr: 'متجرك', groupEn: 'Your Store', allowed: isOrgAdmin },
      { id: 'site_content', labelAr: 'أقسام موقعك', labelEn: 'Website Sections', icon: Globe, groupAr: 'متجرك', groupEn: 'Your Store', allowed: isOrgAdmin },
      { id: 'mobile_app', labelAr: 'طلب تطبيق جوال', labelEn: 'Mobile App', icon: Smartphone, groupAr: 'متجرك', groupEn: 'Your Store', allowed: isOrgAdmin },
      { id: 'branches', labelAr: 'الفروع', labelEn: 'Branches', icon: GitBranch, groupAr: 'متجرك', groupEn: 'Your Store', allowed: isOrgAdmin },
      { id: 'branch_sync', labelAr: 'أسعار الفروع', labelEn: 'Branch Prices', icon: RefreshCw, groupAr: 'متجرك', groupEn: 'Your Store', allowed: isOrgAdmin || hasPermission('inventory.manage') },
      { id: 'products', labelAr: terms.itemsAr, labelEn: terms.itemsEn, icon: Package, groupAr: terms.groupAr, groupEn: terms.groupEn, allowed: isOrgAdmin || hasPermission('products.manage') || hasPermission('products.view') },
      { id: 'categories', labelAr: terms.categoriesAr, labelEn: terms.categoriesEn, icon: FolderTree, groupAr: terms.groupAr, groupEn: terms.groupEn, allowed: isOrgAdmin || hasPermission('products.manage') },
      { id: 'options_addons', labelAr: 'خيارات المنتجات', labelEn: 'Product Options', icon: ListPlus, groupAr: 'منتجاتك', groupEn: 'Your Products', allowed: !profile.appointments && (isOrgAdmin || hasPermission('products.manage')) },
      { id: 'offers', labelAr: 'العروض', labelEn: 'Offers', icon: Tag, groupAr: 'التسويق', groupEn: 'Marketing', allowed: isOrgAdmin },
      { id: 'offers_history', labelAr: 'سجل العروض', labelEn: 'Offers History', icon: History, groupAr: 'التسويق', groupEn: 'Marketing', allowed: isOrgAdmin },
      { id: 'banners', labelAr: 'البنرات', labelEn: 'Banners', icon: ImageIcon, groupAr: 'التسويق', groupEn: 'Marketing', allowed: isOrgAdmin },
      { id: 'staff', labelAr: 'الموظفون', labelEn: 'Staff', icon: Users, groupAr: 'فريقك والطلبات', groupEn: 'Team & Orders', allowed: isOrgAdmin },
      { id: 'permissions', labelAr: 'الصلاحيات', labelEn: 'Permissions', icon: Shield, groupAr: 'فريقك والطلبات', groupEn: 'Team & Orders', allowed: isOrgAdmin },
      { id: 'pos', labelAr: posTerms(profile.id).titleAr, labelEn: 'POS Cashier', icon: ScanBarcode, groupAr: 'فريقك والطلبات', groupEn: 'Team & Orders', allowed: isOrgAdmin || hasPermission('pos.cashier') || (hasPermission('orders.view') && hasPermission('products.manage')) },
      { id: 'orders', labelAr: 'الطلبات', labelEn: 'Orders', icon: ShoppingBag, groupAr: 'فريقك والطلبات', groupEn: 'Team & Orders', badgeCount: newOrdersCount, allowed: isOrgAdmin || hasPermission('orders.view') },
      { id: 'customers', labelAr: 'العملاء', labelEn: 'Customers', icon: Layers, groupAr: 'فريقك والطلبات', groupEn: 'Team & Orders', allowed: isOrgAdmin },
      { id: 'growth', labelAr: 'رجوع العملاء والأمان', labelEn: 'Customer Return & Security', icon: Shield, groupAr: 'التسويق', groupEn: 'Marketing', allowed: isOrgAdmin },
      { id: 'payment', labelAr: 'الدفع', labelEn: 'Payments', icon: CreditCard, groupAr: 'الإعدادات', groupEn: 'Settings', allowed: isOrgAdmin },
      { id: 'domains', labelAr: 'رابط المتجر والنطاق', labelEn: 'Store Link & Domain', icon: Globe, groupAr: 'الإعدادات', groupEn: 'Settings', allowed: isOrgAdmin },
      // Reports are built from orders, and the rules only let an
      // employee list orders with 'orders.view' — reports.view alone
      // would render an empty report that looks like zero sales, so
      // the section is shown only when it can actually load data.
      { id: 'reports', labelAr: 'التقارير', labelEn: 'Reports', icon: BarChart3, groupAr: 'الإعدادات', groupEn: 'Settings', allowed: isOrgAdmin || (hasPermission('reports.view') && hasPermission('orders.view')) },
      { id: 'org_settings', labelAr: 'إعدادات المؤسسة', labelEn: 'Organization Settings', icon: Settings, groupAr: 'الإعدادات', groupEn: 'Settings', allowed: isOrgAdmin },
      { id: 'help_center', labelAr: 'مركز المساعدة', labelEn: 'Help Center', icon: LifeBuoy, groupAr: 'المساعدة', groupEn: 'Help', allowed: true },
    ];
    // Cashier-only employee (POS phase 3): POS (with its shift) +
    // invoices + help only — no home, products, reports or setup,
    // whatever else was ticked; the preset is the whole role.
    if (isCashierOnly(session?.role, session?.permissions ?? [])) {
      return items.filter((i) => CASHIER_ONLY_SECTIONS.includes(i.id));
    }
    return items.filter((i) => i.allowed);
  }, [isOrgAdmin, hasPermission, newOrdersCount, org?.businessType, session?.role, session?.permissions]);

  const [activeSection, setActiveSection] = useState<string>('home');
  const currentSection = navItems.some((n) => n.id === activeSection)
    ? activeSection
    : (navItems[0]?.id ?? 'home');

  if (!org || !store) {
    // Recoverable state, not a dead end: the account is signed in but its
    // organization/store documents are missing (or still loading). Offer
    // a retry, a way back to the landing page and sign-in gates, and
    // sign-out — never trap the user on a bare error message.
    return (
      <BrandState
        tone="alert"
        icon={Store}
        title={t(
          language,
          !org
            ? 'تعذر العثور على بيانات المؤسسة المرتبطة بالحساب.'
            : 'تعذر العثور على بيانات المتجر المرتبط بالمؤسسة.',
          !org
            ? 'Associated organization not found.'
            : 'Associated store not found.'
        )}
        description={t(
          language,
          'حسابك مسجل الدخول، لكن بيانات المؤسسة لم تصل بعد أو غير مرتبطة بهذا الحساب. يمكنك إعادة المحاولة، أو العودة إلى الصفحة الرئيسية وبوابات الدخول، أو تسجيل الخروج والدخول بحساب آخر.',
          'You are signed in, but your organization data has not loaded or is not linked to this account. Retry, return to the home page and sign-in gates, or sign out and use another account.'
        )}
        detail={session?.email}
      >
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded-lg bg-[#C9A227] px-5 py-2.5 text-sm font-semibold text-[#171512] hover:bg-[#A67F1A]"
        >
          {t(language, 'إعادة المحاولة', 'Retry')}
        </button>
        {onExitToLanding && (
          <button
            type="button"
            onClick={onExitToLanding}
            className="rounded-lg border border-[#E8E0CF] dark:border-stone-700 px-5 py-2.5 text-sm font-semibold text-[#171512] dark:text-stone-100 hover:border-[#C9A227]"
          >
            {t(
              language,
              'العودة إلى الصفحة الرئيسية وبوابات الدخول',
              'Back to home page and sign-in gates'
            )}
          </button>
        )}
        <button
          type="button"
          onClick={() => void logout()}
          className="rounded-lg px-5 py-2.5 text-sm font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950"
        >
          {t(language, 'تسجيل الخروج', 'Sign out')}
        </button>
      </BrandState>
    );
  }

  const sub = subscriptionState(org);
  const subEndsLabel = sub.endsAt
    ? new Date(sub.endsAt).toLocaleDateString(language === 'ar' ? 'ar-SA' : 'en-GB', {
        year: 'numeric', month: 'long', day: 'numeric',
      })
    : '';
  const renewUrl = subscriptionRenewalRequestUrl({
    orgName: org.name,
    planId: orgPlanId(org),
    state: sub,
  });

  // Expired trial/subscription (محمد correction 2026-12-26): the
  // organization CLOSES and stays suspended for 30 days, data
  // preserved, store and dashboard shut to use and orders. Owner
  // activation after payment reopens it; after 30 days no automatic
  // deletion, the owner decides.
  if (sub.locked) {
    return (
      <BrandState
        tone="alert"
        icon={CreditCard}
        title={t(language, sub.suspensionEnded ? 'انتهى التعليق' : 'مؤسستك مغلقة تحت التعليق', sub.suspensionEnded ? 'Suspension ended' : 'Your organization is closed and suspended')}
        description={t(
          language,
          sub.suspensionEnded
            ? `${sub.kind === 'trial' ? 'انتهت تجربتك المجانية' : 'انتهى اشتراكك'} في ${subEndsLabel} وانتهت مدة التعليق 30 يوماً. بياناتك محفوظة ولم تُحذف؛ جدّد وادفع ليعيد صاحب المنصة فتح مؤسستك.`
            : `${sub.kind === 'trial' ? 'انتهت تجربتك المجانية' : 'انتهى اشتراكك'} في ${subEndsLabel}. مؤسستك مغلقة وتحت التعليق، باقي ${sub.suspensionDaysRemaining} يوم من 30، وبياناتك محفوظة ولم يُحذف شيء. جدّد وادفع ليعيد صاحب المنصة فتحها.`,
          sub.suspensionEnded
            ? `Your period ended on ${subEndsLabel} and the 30-day suspension has ended. Your data is preserved; renew and pay for the platform owner to reopen your organization.`
            : `Your period ended on ${subEndsLabel}. Your organization is closed and suspended, ${sub.suspensionDaysRemaining} of 30 days left, data preserved. Renew and pay to reopen.`
        )}
        detail={org.name}
      >
        <a
          href={renewUrl}
          target="_blank"
          rel="noreferrer"
          className="rounded-lg bg-[#C9A227] px-5 py-2.5 text-sm font-black text-[#171512] hover:bg-[#A67F1A]"
        >
          {t(language, 'جدّد اشتراكك واتساب', 'Renew via WhatsApp')}
        </a>
        <button
          type="button"
          onClick={() => void logout()}
          className="rounded-lg px-5 py-2.5 text-sm font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950"
        >
          {t(language, 'تسجيل الخروج', 'Sign out')}
        </button>
      </BrandState>
    );
  }

  return (
    <DashboardLayout
      title={org.name}
      subtitle={`${store.name} · ${storefrontPath(store.slug)}`}
      navItems={navItems}
      activeSection={currentSection}
      onSelectSection={setActiveSection}
      storeSlug={store.slug}
      onOpenStorefront={onOpenStorefront}
    >
      <AutoPrintWatcher org={org} store={store} />
      {isOrgAdmin && sub.status === 'active' && (
        <div
          className={`mb-4 flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 text-sm ${
            sub.warning
              ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
              : 'border-[#E8E0CF] bg-[#FAF7F0] text-[#171512] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100'
          }`}
          role="status"
        >
          <span className="font-black">
            {sub.kind === 'trial'
              ? t(language, 'تجربة مجانية', 'Free trial')
              : t(language, 'اشتراك مفعّل', 'Active subscription')}
          </span>
          <span>
            {t(
              language,
              `باقي ${sub.daysRemaining} يوم — تنتهي مدتك في ${subEndsLabel}.`,
              `${sub.daysRemaining} days left — ends ${subEndsLabel}.`
            )}
            {sub.warning &&
              t(language, ' جدّد قبل الانتهاء حتى لا تُغلق مؤسستك وتدخل التعليق.', ' Renew before it ends to avoid pausing edits and orders.')}
          </span>
          {sub.warning && (
            <a
              href={renewUrl}
              target="_blank"
              rel="noreferrer"
              className="ms-auto rounded-lg bg-[#C9A227] px-4 py-2 text-sm font-black text-[#171512] hover:bg-[#A67F1A]"
            >
              {t(language, 'جدّد واتساب', 'Renew via WhatsApp')}
            </a>
          )}
        </div>
      )}
      {currentSection === 'home' && (
        <OrgHomeSection
          org={org}
          store={store}
          onNavigate={setActiveSection}
          onOpenStorefront={onOpenStorefront}
        />
      )}
      {currentSection === 'store_profile' && (
        <StoreProfileSection org={org} store={store} onOpenStorefront={onOpenStorefront} />
      )}
      {currentSection === 'site_content' && (
        <SiteContentSection org={org} store={store} onOpenStorefront={onOpenStorefront} />
      )}
      {currentSection === 'mobile_app' && <MobileAppSection org={org} store={store} />}
      {currentSection === 'branches' && <BranchesSection org={org} />}
      {currentSection === 'branch_sync' && <BranchSyncSection org={org} />}
      {currentSection === 'products' && <ProductsSection org={org} />}
      {currentSection === 'categories' && <CategoriesSection org={org} />}
      {currentSection === 'options_addons' && <OptionsAddonsSection org={org} />}
      {currentSection === 'offers' && <OffersSection org={org} />}
      {currentSection === 'offers_history' && <OffersHistorySection org={org} />}
      {currentSection === 'banners' && <BannersSection org={org} />}
      {currentSection === 'staff' && <StaffSection org={org} />}
      {currentSection === 'permissions' && <PermissionsSection org={org} />}
      {currentSection === 'pos' && <PosSection org={org} store={store} />}
      {currentSection === 'orders' && <OrdersSection org={org} />}
      {currentSection === 'customers' && <CustomersSection org={org} />}
      {currentSection === 'growth' && <GrowthOrgSection org={org} store={store} />}
      {currentSection === 'payment' && <PaymentSettingsSection org={org} store={store} />}
      {currentSection === 'domains' && <DomainsSection org={org} store={store} />}
      {currentSection === 'reports' && <ReportsSection org={org} />}
      {currentSection === 'org_settings' && <OrgSettingsSection org={org} />}
      {currentSection === 'help_center' && (
        <HelpCenterSection
          context={`${isOrgAdmin ? 'لوحة مدير المؤسسة' : 'لوحة الموظف'} — ${org.name}`}
          orgId={org.id}
          storeSlug={store.slug}
        />
      )}
    </DashboardLayout>
  );
};
