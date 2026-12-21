import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  CreditCard,
  FolderTree,
  GitBranch,
  Globe,
  History,
  Home,
  Image as ImageIcon,
  Layers,
  ListPlus,
  Package,
  RefreshCw,
  Settings,
  Shield,
  ShoppingBag,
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
    const items: Array<NavItem & { allowed: boolean }> = [
      { id: 'home', labelAr: 'الرئيسية', labelEn: 'Home', icon: Home, groupAr: 'البداية', groupEn: 'Start', allowed: true },
      { id: 'store_profile', labelAr: 'بيانات المتجر وشكله', labelEn: 'Store & Look', icon: Store, groupAr: 'متجرك', groupEn: 'Your Store', allowed: isOrgAdmin },
      { id: 'branches', labelAr: 'الفروع', labelEn: 'Branches', icon: GitBranch, groupAr: 'متجرك', groupEn: 'Your Store', allowed: isOrgAdmin },
      { id: 'branch_sync', labelAr: 'أسعار الفروع', labelEn: 'Branch Prices', icon: RefreshCw, groupAr: 'متجرك', groupEn: 'Your Store', allowed: isOrgAdmin || hasPermission('inventory.manage') },
      { id: 'products', labelAr: 'المنتجات', labelEn: 'Products', icon: Package, groupAr: 'منتجاتك', groupEn: 'Your Products', allowed: isOrgAdmin || hasPermission('products.manage') || hasPermission('products.view') },
      { id: 'categories', labelAr: 'التصنيفات', labelEn: 'Categories', icon: FolderTree, groupAr: 'منتجاتك', groupEn: 'Your Products', allowed: isOrgAdmin || hasPermission('products.manage') },
      { id: 'options_addons', labelAr: 'خيارات المنتجات', labelEn: 'Product Options', icon: ListPlus, groupAr: 'منتجاتك', groupEn: 'Your Products', allowed: isOrgAdmin || hasPermission('products.manage') },
      { id: 'offers', labelAr: 'العروض', labelEn: 'Offers', icon: Tag, groupAr: 'التسويق', groupEn: 'Marketing', allowed: isOrgAdmin },
      { id: 'offers_history', labelAr: 'سجل العروض', labelEn: 'Offers History', icon: History, groupAr: 'التسويق', groupEn: 'Marketing', allowed: isOrgAdmin },
      { id: 'banners', labelAr: 'البنرات', labelEn: 'Banners', icon: ImageIcon, groupAr: 'التسويق', groupEn: 'Marketing', allowed: isOrgAdmin },
      { id: 'staff', labelAr: 'الموظفون', labelEn: 'Staff', icon: Users, groupAr: 'فريقك والطلبات', groupEn: 'Team & Orders', allowed: isOrgAdmin },
      { id: 'permissions', labelAr: 'الصلاحيات', labelEn: 'Permissions', icon: Shield, groupAr: 'فريقك والطلبات', groupEn: 'Team & Orders', allowed: isOrgAdmin },
      { id: 'orders', labelAr: 'الطلبات', labelEn: 'Orders', icon: ShoppingBag, groupAr: 'فريقك والطلبات', groupEn: 'Team & Orders', badgeCount: newOrdersCount, allowed: isOrgAdmin || hasPermission('orders.view') },
      { id: 'customers', labelAr: 'العملاء', labelEn: 'Customers', icon: Layers, groupAr: 'فريقك والطلبات', groupEn: 'Team & Orders', allowed: isOrgAdmin },
      { id: 'payment', labelAr: 'الدفع', labelEn: 'Payments', icon: CreditCard, groupAr: 'الإعدادات', groupEn: 'Settings', allowed: isOrgAdmin },
      { id: 'domains', labelAr: 'رابط المتجر والنطاق', labelEn: 'Store Link & Domain', icon: Globe, groupAr: 'الإعدادات', groupEn: 'Settings', allowed: isOrgAdmin },
      // Reports are built from orders, and the rules only let an
      // employee list orders with 'orders.view' — reports.view alone
      // would render an empty report that looks like zero sales, so
      // the section is shown only when it can actually load data.
      { id: 'reports', labelAr: 'التقارير', labelEn: 'Reports', icon: BarChart3, groupAr: 'الإعدادات', groupEn: 'Settings', allowed: isOrgAdmin || (hasPermission('reports.view') && hasPermission('orders.view')) },
      { id: 'org_settings', labelAr: 'إعدادات المؤسسة', labelEn: 'Organization Settings', icon: Settings, groupAr: 'الإعدادات', groupEn: 'Settings', allowed: isOrgAdmin },
    ];
    return items.filter((i) => i.allowed);
  }, [isOrgAdmin, hasPermission, newOrdersCount]);

  const [activeSection, setActiveSection] = useState<string>('home');
  const currentSection = navItems.some((n) => n.id === activeSection) ? activeSection : 'home';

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
      {currentSection === 'orders' && <OrdersSection org={org} />}
      {currentSection === 'customers' && <CustomersSection org={org} />}
      {currentSection === 'payment' && <PaymentSettingsSection org={org} store={store} />}
      {currentSection === 'domains' && <DomainsSection org={org} store={store} />}
      {currentSection === 'reports' && <ReportsSection org={org} />}
      {currentSection === 'org_settings' && <OrgSettingsSection org={org} />}
    </DashboardLayout>
  );
};
