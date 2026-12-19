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
}

export const OrgDashboard: React.FC<OrgDashboardProps> = ({ onOpenStorefront }) => {
  const { language } = useTheme();
  const { db, session, hasPermission } = usePlatform();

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
      { id: 'home', labelAr: 'الرئيسية', labelEn: 'Home', icon: Home, groupAr: 'نظرة عامة', groupEn: 'Overview', allowed: true },
      { id: 'store_profile', labelAr: 'بيانات المتجر', labelEn: 'Store Details', icon: Store, groupAr: 'المتجر والفروع', groupEn: 'Store & Branches', allowed: isOrgAdmin },
      { id: 'branches', labelAr: 'الفروع', labelEn: 'Branches', icon: GitBranch, groupAr: 'المتجر والفروع', groupEn: 'Store & Branches', allowed: isOrgAdmin },
      { id: 'branch_sync', labelAr: 'مزامنة الفروع', labelEn: 'Branch Sync', icon: RefreshCw, groupAr: 'المتجر والفروع', groupEn: 'Store & Branches', allowed: isOrgAdmin || hasPermission('inventory.manage') },
      { id: 'products', labelAr: 'المنتجات', labelEn: 'Products', icon: Package, groupAr: 'الكتالوج', groupEn: 'Catalog', allowed: isOrgAdmin || hasPermission('products.manage') || hasPermission('products.view') },
      { id: 'categories', labelAr: 'التصنيفات', labelEn: 'Categories', icon: FolderTree, groupAr: 'الكتالوج', groupEn: 'Catalog', allowed: isOrgAdmin || hasPermission('products.manage') },
      { id: 'options_addons', labelAr: 'خيارات وإضافات المنتجات', labelEn: 'Options & Addons', icon: ListPlus, groupAr: 'الكتالوج', groupEn: 'Catalog', allowed: isOrgAdmin || hasPermission('products.manage') },
      { id: 'offers', labelAr: 'العروض والخصومات', labelEn: 'Offers & Discounts', icon: Tag, groupAr: 'التسويق', groupEn: 'Marketing', allowed: isOrgAdmin },
      { id: 'offers_history', labelAr: 'سجل العروض', labelEn: 'Offers History', icon: History, groupAr: 'التسويق', groupEn: 'Marketing', allowed: isOrgAdmin },
      { id: 'banners', labelAr: 'الإعلانات والبنرات', labelEn: 'Banners & Ads', icon: ImageIcon, groupAr: 'التسويق', groupEn: 'Marketing', allowed: isOrgAdmin },
      { id: 'staff', labelAr: 'الموظفون', labelEn: 'Staff', icon: Users, groupAr: 'الفريق والعمليات', groupEn: 'Team & Operations', allowed: isOrgAdmin },
      { id: 'permissions', labelAr: 'الصلاحيات', labelEn: 'Permissions', icon: Shield, groupAr: 'الفريق والعمليات', groupEn: 'Team & Operations', allowed: isOrgAdmin },
      { id: 'orders', labelAr: 'الطلبات', labelEn: 'Orders', icon: ShoppingBag, groupAr: 'الفريق والعمليات', groupEn: 'Team & Operations', badgeCount: newOrdersCount, allowed: isOrgAdmin || hasPermission('orders.view') },
      { id: 'customers', labelAr: 'العملاء', labelEn: 'Customers', icon: Layers, groupAr: 'الفريق والعمليات', groupEn: 'Team & Operations', allowed: isOrgAdmin },
      { id: 'payment', labelAr: 'إعدادات الدفع', labelEn: 'Payment Settings', icon: CreditCard, groupAr: 'الإعدادات والتقارير', groupEn: 'Settings & Reports', allowed: isOrgAdmin },
      { id: 'domains', labelAr: 'النطاقات الخاصة', labelEn: 'Custom Domains', icon: Globe, groupAr: 'الإعدادات والتقارير', groupEn: 'Settings & Reports', allowed: isOrgAdmin },
      { id: 'reports', labelAr: 'التقارير', labelEn: 'Reports', icon: BarChart3, groupAr: 'الإعدادات والتقارير', groupEn: 'Settings & Reports', allowed: isOrgAdmin || hasPermission('reports.view') },
      { id: 'org_settings', labelAr: 'إعدادات المؤسسة', labelEn: 'Organization Settings', icon: Settings, groupAr: 'الإعدادات والتقارير', groupEn: 'Settings & Reports', allowed: isOrgAdmin },
    ];
    return items.filter((i) => i.allowed);
  }, [isOrgAdmin, hasPermission, newOrdersCount]);

  const [activeSection, setActiveSection] = useState<string>('home');
  const currentSection = navItems.some((n) => n.id === activeSection) ? activeSection : 'home';

  if (!org || !store) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 text-center">
        <p className="text-sm text-rose-600">{t(language, 'تعذر العثور على بيانات المؤسسة المرتبطة بالحساب.', 'Associated organization not found.')}</p>
      </div>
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
