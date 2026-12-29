import React, { useEffect, useRef, useState } from 'react';
import {
  Ban,
  Building2,
  Clock,
  CreditCard,
  ExternalLink,
  GitBranch,
  Eye,
  LayoutDashboard,
  LifeBuoy,
  Inbox,
  MailPlus,
  MapPin,
  Megaphone,
  Plus,
  Power,
  Settings,
  ShieldAlert,
  ShoppingBag,
  Store,
  Users,
} from 'lucide-react';
import { DashboardLayout, NavItem } from '../../layouts/DashboardLayout';
import { useTheme } from '../../contexts/ThemeContext';
import { usePlatform } from '../../contexts/PlatformContext';
import { useToast } from '../../contexts/ToastContext';
import { StatCard } from '../../components/common/StatCard';
import { EmptyState } from '../../components/common/EmptyState';
import { Modal } from '../../components/common/Modal';
import { getFirebaseEnvStatus } from '../../services/firebaseConfigStatus';
import { formatDateTime, t } from '../../utils/i18n';
import { storefrontPath } from '../../utils/storefrontRouting';
import {
  APPLICATION_BUSINESS_TYPE_LABELS,
  SUBSCRIPTION_PLANS,
  isPlatformAdminInvitation,
  resolveOrganizationManager,
  activateTemplateRequest,
  subscribeAllServiceRequests,
  subscribeOrganizationApplications,
  updateOrganizationApplicationStatus,
  updateServiceRequestStatus,
  type ServiceRequest,
  type OrganizationApplication,
  type OrganizationApplicationStatus,
} from '../../services/firestoreDataService';
import type { Organization } from '../../types/metjar';
import { customConfigFromDetails, paidTemplateById, templateDefaultConfig, templateIdFromDetails } from '../../services/storeTemplates';
import { parseExtraBranchRequestDetails } from '../../services/serviceRequests';
import { resolveBusinessType } from '../../services/businessTypes';
import { subscriptionLabelAr, subscriptionState } from '../../services/subscription';
import { OrganizationDetail } from './OrganizationDetail';
import { PlatformAnnouncementsAdmin } from '../../components/platform/PlatformAnnouncements';
import { HelpCenterAdmin } from '../../components/help/HelpCenterAdmin';
import { safeMailtoHref, safeTelHref } from '../../utils/safeLinks';

interface PlatformAdminDashboardProps {
  onOpenStorefront: (slug: string) => void;
}

export const PlatformAdminDashboard: React.FC<PlatformAdminDashboardProps> = ({
  onOpenStorefront,
}) => {
  const { language } = useTheme();
  const {
    db,
    session,
    createStoreWithOrganization,
    toggleOrganizationStatus,
    updatePlatformSettings,
    toggleAccountActive,
    inviteOrganizationManager,
    revokeInvitation,
    resetCatalogCache,
    saveBranch,
    initializeNewBranchProducts,
  } = usePlatform();
  const { showToast } = useToast();
  const fbStatus = getFirebaseEnvStatus();

  const [activeSection, setActiveSection] = useState<string>('overview');
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const [confirmToggleOrg, setConfirmToggleOrg] = useState<Organization | null>(null);
  const [inviteOrg, setInviteOrg] = useState<Organization | null>(null);
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const detailRef = useRef<HTMLDivElement | null>(null);
  const [applications, setApplications] = useState<OrganizationApplication[]>([]);
  const [applicationsError, setApplicationsError] = useState<string | null>(null);
  // True until the first snapshot (or error) arrives, so an empty
  // list is never presented as "no applications" while still loading.
  const [applicationsLoading, setApplicationsLoading] = useState(true);

  useEffect(() => {
    if (session?.role !== 'platform_admin') {
      setApplicationsLoading(false);
      return;
    }
    setApplicationsLoading(true);
    try {
      return subscribeOrganizationApplications(
        (apps) => {
          setApplications(apps);
          setApplicationsError(null);
          setApplicationsLoading(false);
        },
        () => {
          setApplicationsError('تعذر تحميل طلبات فتح المؤسسات؛ قد تحتاج قواعد Firestore للنشر.');
          setApplicationsLoading(false);
        }
      );
    } catch {
      setApplicationsError('تعذر تحميل طلبات فتح المؤسسات.');
      setApplicationsLoading(false);
      return undefined;
    }
  }, [session?.role]);

  const handleApplicationStatus = async (app: OrganizationApplication, status: OrganizationApplicationStatus) => {
    try {
      await updateOrganizationApplicationStatus(app.id, status);
      showToast(t(language, 'تم تحديث حالة الطلب.', 'Application status updated.'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t(language, 'تعذر تحديث الحالة.', 'Could not update status.'), 'error');
    }
  };

  const [approvingApplicationId, setApprovingApplicationId] = useState<string | null>(null);
  // Approving an open-organization request creates its account and
  // starts the 15-day free trial automatically (محمد 2026-12-26).
  const handleApproveApplication = async (app: OrganizationApplication) => {
    if (app.status === 'approved' || approvingApplicationId) return;
    setApprovingApplicationId(app.id);
    try {
      const { org, store, invitation } = await createStoreWithOrganization({
        orgName: app.organizationName,
        storeName: app.storeName,
        businessType: APPLICATION_BUSINESS_TYPE_LABELS[app.businessType]?.ar ?? app.businessType,
        currency: 'SAR',
        managerName: app.fullName,
        managerEmail: app.email,
        planId: app.planId,
      });
      await updateOrganizationApplicationStatus(app.id, 'approved');
      showToast(t(language,
        `اعتُمد طلب «${org.name}» وأُنشئ متجر «${store.name}» وبدأت تجربته المجانية 15 يوماً، وأُصدرت دعوة مديره إلى ${invitation.invitedEmail}.`,
        `Approved "${org.name}"; 15-day free trial started.`), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t(language, 'تعذر اعتماد الطلب وإنشاء المؤسسة.', 'Could not approve.'), 'error');
    } finally {
      setApprovingApplicationId(null);
    }
  };

  const [serviceRequests, setServiceRequests] = useState<ServiceRequest[]>([]);
  const [serviceRequestsError, setServiceRequestsError] = useState<string | null>(null);
  const [activatingRequestId, setActivatingRequestId] = useState<string | null>(null);
  useEffect(() => {
    if (session?.role !== 'platform_admin') return;
    try {
      return subscribeAllServiceRequests(
        (items) => { setServiceRequests(items); setServiceRequestsError(null); },
        (err) => setServiceRequestsError(err.message)
      );
    } catch {
      setServiceRequestsError('تعذر تحميل طلبات القوالب والخدمات المدفوعة؛ تعمل بعد اكتمال نشر قواعد موقعي الإلكتروني المحدّثة.');
      return undefined;
    }
  }, [session?.role]);

  const handleServiceRequestStatus = async (req: ServiceRequest, status: ServiceRequest['status']) => {
    try {
      await updateServiceRequestStatus(req.id, status);
      showToast(t(language, 'تم تحديث حالة الطلب.', 'Request status updated.'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error', 'error');
    }
  };

  // Activation is the only moment a paid template reaches customers:
  // confirm payment manually first (approved), then activate applies it.
  const handleActivateTemplate = async (req: ServiceRequest) => {
    const template = paidTemplateById(templateIdFromDetails(req.details));
    const store = db.stores.find((st) => st.orgId === req.orgId);
    if (!template || !store) {
      showToast(t(language, 'تعذر العثور على القالب أو متجر المؤسسة.', 'Template or store not found.'), 'error');
      return;
    }
    setActivatingRequestId(req.id);
    try {
      const customConfig = customConfigFromDetails(req.details);
      // Older requests may carry no config: fall back to the
      // ready-made shape itself, never palette-only activation.
      const configToActivate = customConfig ?? templateDefaultConfig(template) ?? undefined;
      await activateTemplateRequest(
        req,
        store,
        configToActivate?.palette ?? template.palette,
        configToActivate
      );
      showToast(t(language, `فُعّل قالب «${template.nameAr}» وصار يراه عميل المؤسسة.`, `Template "${template.nameEn}" activated for customers.`), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error', 'error');
    } finally {
      setActivatingRequestId(null);
    }
  };

  // Extra branch creation is the owner's only, after payment
  // (محمد 2026-12-26): create empty, or sync if the org asked for it
  // in the request, then mark the request activated.
  const handleCreateExtraBranch = async (req: ServiceRequest) => {
    const details = parseExtraBranchRequestDetails(req.details);
    if (!details.branchName) {
      showToast(t(language, 'طلب الفرع بلا اسم فرع واضح؛ اطلب من المؤسسة إعادة الطلب باسم الفرع.', 'Branch request has no clear branch name.'), 'error');
      return;
    }
    setActivatingRequestId(req.id);
    try {
      const org = db.organizations.find((o) => o.id === req.orgId);
      const branch = await saveBranch(req.orgId, {
        name: details.branchName,
        address: details.city,
        phone: '',
        workingHours: '09:00 - 23:00',
        status: 'open',
        supportsPickup: true,
        supportsDelivery: true,
        deliveryFee: org?.defaultDeliveryFee ?? 0,
      });
      const count = await initializeNewBranchProducts(
        req.orgId, branch.id, details.syncSourceBranchId || undefined
      );
      await updateServiceRequestStatus(req.id, 'activated');
      showToast(t(language,
        details.syncSourceBranchId
          ? `أُنشئ فرع «${branch.name}» ومُزمنت توفر وأسعار ${count} منتج من الفرع المطلوب، وصار ظاهراً للمؤسسة.`
          : `أُنشئ فرع «${branch.name}» فارغاً بلا منتجات (${count} منتج موقوف فيه)، وصار ظاهراً للمؤسسة.`,
        `Branch "${branch.name}" created.`), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر إنشاء الفرع', 'error');
    } finally {
      setActivatingRequestId(null);
    }
  };

  useEffect(() => {
    if (selectedOrgId && activeSection === 'organizations') {
      detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [selectedOrgId, activeSection]);

  // Create Store form (manager provisioned via verified invitation — no shared plaintext password)
  const [orgName, setOrgName] = useState('');
  const [storeName, setStoreName] = useState('');
  const [storeSlug, setStoreSlug] = useState('');
  const [businessType, setBusinessType] = useState('مطعم / مقهى');
  const [currency, setCurrency] = useState(db.platformSettings.defaultCurrency || 'SAR');
  const [managerName, setManagerName] = useState('');
  const [managerEmail, setManagerEmail] = useState('');

  // Platform settings draft; kept in sync with the Firestore document
  // (platformSettings/global) as its subscription delivers.
  const [settingsDraft, setSettingsDraft] = useState(db.platformSettings);
  const [savingSettings, setSavingSettings] = useState(false);
  useEffect(() => {
    setSettingsDraft((prev) =>
      JSON.stringify(prev) === JSON.stringify(db.platformSettings)
        ? prev
        : db.platformSettings
    );
  }, [db.platformSettings]);

  const navItems: NavItem[] = [
    { id: 'overview', labelAr: 'نظرة عامة', labelEn: 'Overview', icon: LayoutDashboard },
    {
      id: 'organizations',
      labelAr: 'إدارة المؤسسات والمتاجر',
      labelEn: 'Organizations & Stores',
      icon: Building2,
      badgeCount: db.organizations.length,
    },
    {
      id: 'applications',
      labelAr: 'طلبات فتح المؤسسات',
      labelEn: 'Organization Applications',
      icon: Inbox,
      badgeCount: applications.filter((a) => a.status === 'pending').length,
    },
    {
      id: 'serviceRequests',
      labelAr: 'طلبات القوالب والخدمات',
      labelEn: 'Template & Service Requests',
      icon: CreditCard,
      badgeCount: serviceRequests.filter((r) => r.status === 'pending' || r.status === 'approved').length,
    },
    {
      id: 'announcements',
      labelAr: 'إعلانات المنصة',
      labelEn: 'Platform Announcements',
      icon: Megaphone,
    },
    {
      id: 'managers',
      labelAr: 'مديرو المؤسسات',
      labelEn: 'Organization Managers',
      icon: Users,
    },
    {
      id: 'billing',
      labelAr: 'الاشتراكات والفوترة',
      labelEn: 'Subscriptions',
      icon: CreditCard,
    },
    {
      id: 'helpCenter',
      labelAr: 'مركز المساعدة',
      labelEn: 'Help Center',
      icon: LifeBuoy,
    },
    { id: 'settings', labelAr: 'إعدادات المنصة', labelEn: 'Platform Settings', icon: Settings },
  ];

  const activeOrgsCount = db.organizations.filter((o) => o.status === 'active').length;
  const suspendedOrgsCount = db.organizations.filter((o) => o.status === 'suspended').length;
  const orgManagers = db.accounts.filter((a) => a.role === 'organization_manager');
  const managerInvitations = db.invitations.filter((inv) => inv.targetRole === 'organization_manager');
  const selectedOrg = db.organizations.find((o) => o.id === selectedOrgId) ?? null;

  const openOrganizationDetails = (orgId: string) => {
    setSelectedOrgId(orgId);
    setActiveSection('organizations');
  };

  const platformAdminEmails =
    session?.role === 'platform_admin' && session.email ? [session.email] : [];
  const managerSummary = (org: Organization) => {
    const link = resolveOrganizationManager(org, db.accounts, db.invitations, platformAdminEmails);
    if (link.kind === 'account') {
      return {
        name: link.account.name || '—',
        email: link.account.email,
        label: link.account.isActive
          ? t(language, 'مدير مفعّل', 'Active manager')
          : t(language, 'مدير موقوف', 'Disabled manager'),
        tone: link.account.isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400',
      };
    }
    if (link.kind === 'invitation') {
      const inv = link.invitation;
      return {
        name: inv.invitedName || '—',
        email: inv.invitedEmail,
        label:
          inv.status === 'pending'
            ? t(language, 'دعوة بانتظار التفعيل', 'Invitation pending')
            : inv.status === 'accepted'
              ? t(language, 'دعوة مقبولة', 'Invitation accepted')
              : inv.status === 'expired'
                ? t(language, 'دعوة منتهية', 'Invitation expired')
                : t(language, 'دعوة ملغاة', 'Invitation revoked'),
        tone: inv.status === 'pending' ? 'text-amber-600 dark:text-amber-400' : 'text-stone-500',
      };
    }
    if (link.kind === 'invalid_invitation') {
      return {
        name: t(language, 'لا يوجد مدير مؤسسة بعد', 'No organization manager yet'),
        email: link.invitation.invitedEmail,
        label: t(
          language,
          'دعوة غير صالحة: موجهة لحساب مدير المنصة، ومدير المنصة لا يكون مدير مؤسسة. ألغِ الدعوة وأصدر دعوة لبريد آخر.',
          'Invalid invitation: addressed to the platform-admin account, which can never manage an organization. Revoke it and invite a different email.'
        ),
        tone: 'text-rose-600 dark:text-rose-400',
      };
    }
    return {
      name: t(language, 'لا يوجد مدير مرتبط بعد', 'No manager linked yet'),
      email: '',
      label: t(language, 'يلزم إصدار دعوة مدير', 'Manager invitation needed'),
      tone: 'text-rose-600 dark:text-rose-400',
    };
  };

  const handleToggleOrganization = async () => {
    if (!confirmToggleOrg) return;
    setSubmitting(true);
    try {
      await toggleOrganizationStatus(confirmToggleOrg.id);
      showToast(
        confirmToggleOrg.status === 'active'
          ? t(language, `تم تعليق مؤسسة "${confirmToggleOrg.name}".`, `Organization "${confirmToggleOrg.name}" suspended.`)
          : t(language, `تم تفعيل مؤسسة "${confirmToggleOrg.name}".`, `Organization "${confirmToggleOrg.name}" activated.`),
        'success'
      );
      setConfirmToggleOrg(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const openInviteManager = (org: Organization) => {
    const link = resolveOrganizationManager(org, db.accounts, db.invitations, platformAdminEmails);
    setInviteName(link.kind === 'invitation' ? link.invitation.invitedName : '');
    setInviteEmail(link.kind === 'invitation' ? link.invitation.invitedEmail : '');
    setInviteOrg(org);
  };

  const handleInviteManager = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteOrg) return;
    setSubmitting(true);
    try {
      const invitation = await inviteOrganizationManager(inviteOrg.id, {
        name: inviteName,
        email: inviteEmail,
      });
      showToast(
        t(
          language,
          `تم إصدار دعوة مدير مؤسسة "${inviteOrg.name}" للبريد ${invitation.invitedEmail}. يفعّلها المدير من مكان الدخول الواحد في موقعي الإلكتروني بالبريد نفسه، وستفتح لوحة مؤسسته تلقائياً.`,
          `Manager invitation for "${inviteOrg.name}" issued to ${invitation.invitedEmail}.`
        ),
        'success'
      );
      setInviteOrg(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateStore = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const { store, invitation } = await createStoreWithOrganization({
        orgName,
        storeName,
        storeSlug,
        businessType,
        currency,
        managerName,
        managerEmail,
      });
      showToast(
        t(
          language,
          `تم إنشاء متجر "${store.name}" وإصدار دعوة مدير مؤسسة للبريد ${invitation.invitedEmail}.`,
          `Store "${store.name}" created and manager invitation issued for ${invitation.invitedEmail}.`
        ),
        'success'
      );
      setCreateModalOpen(false);
      setOrgName('');
      setStoreName('');
      setStoreSlug('');
      setManagerName('');
      setManagerEmail('');
      setActiveSection('organizations');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر إنشاء المتجر', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      // Saved to Firestore (platformSettings/global); success is only
      // claimed after the write lands, and the landing page directory
      // gate reads the same document on every device.
      await updatePlatformSettings(settingsDraft);
      showToast(
        t(
          language,
          'تم حفظ إعدادات المنصة في Firestore، وستنعكس على الصفحة الرئيسية لكل الزوار.',
          'Platform settings saved to Firestore; the landing page reflects them for every visitor.'
        ),
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر الحفظ', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <DashboardLayout
      title={t(language, 'لوحة مدير المنصة', 'Platform Admin Console')}
      subtitle={t(
        language,
        'إدارة المؤسسات، إنشاء المتاجر المستقلة، ومراقبة حالة المنصة',
        'Manage organizations, launch isolated storefronts, and monitor platform health'
      )}
      navItems={navItems}
      activeSection={activeSection}
      onSelectSection={setActiveSection}
      headerActions={
        <button
          type="button"
          onClick={() => setCreateModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C9A227] hover:bg-[#A67F1A] text-[#171512] text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>{t(language, 'إنشاء متجر', 'Create Store')}</span>
        </button>
      }
    >
      {activeSection === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <StatCard
              label={t(language, 'عدد المؤسسات', 'Organizations')}
              value={db.organizations.length}
              sublabel={`${activeOrgsCount} ${t(language, 'نشطة', 'active')} · ${suspendedOrgsCount} ${t(language, 'موقوفة', 'suspended')}`}
              icon={Building2}
              tone="ink"
            />
            <StatCard
              label={t(language, 'عدد المتاجر', 'Storefronts')}
              value={db.stores.length}
              sublabel={t(language, 'لكل مؤسسة متجر مستقل', 'Independent storefront per org')}
              icon={Store}
              tone="gold"
            />
            <StatCard
              label={t(language, 'عدد الفروع', 'Total Branches')}
              value={db.branches.length}
              sublabel={t(language, 'عبر جميع المؤسسات', 'Across all organizations')}
              icon={GitBranch}
              tone="charcoal"
            />
            <StatCard
              label={t(language, 'عدد الطلبات', 'Total Orders')}
              value={db.orders.length}
              sublabel={t(language, 'طلبات فعلية مسجلة', 'Recorded customer orders')}
              icon={ShoppingBag}
              tone="amber"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6">
              <div className="flex items-center justify-between gap-4 mb-4">
                <h2 className="text-base font-bold text-[#171512] dark:text-white">
                  {t(language, 'حالة المؤسسات والمتاجر', 'Organizations & Stores Status')}
                </h2>
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(true)}
                  className="text-xs font-semibold text-[#8A6508] dark:text-[#C9A227] hover:underline whitespace-nowrap"
                >
                  {t(language, '+ إنشاء متجر جديد', '+ Create New Store')}
                </button>
              </div>

              {db.organizations.length === 0 ? (
                <EmptyState
                  icon={Store}
                  title={t(language, 'لا توجد مؤسسات أو متاجر حتى الآن', 'No organizations yet')}
                  description={t(
                    language,
                    'اضغط على "إنشاء متجر" لإضافة أول مؤسسة ومديرها بمساحة بيانات فارغة تماماً.',
                    'Click "Create Store" to provision the first organization and its manager with an empty workspace.'
                  )}
                  actionLabel={t(language, 'إنشاء متجر', 'Create Store')}
                  onAction={() => setCreateModalOpen(true)}
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-stone-200 dark:border-stone-800 text-xs text-stone-500 dark:text-stone-400">
                        <th className="py-2.5 px-3 text-start font-semibold">{t(language, 'المؤسسة / المتجر', 'Org / Store')}</th>
                        <th className="py-2.5 px-3 text-start font-semibold">{t(language, 'مدير المؤسسة', 'Manager')}</th>
                        <th className="py-2.5 px-3 text-start font-semibold">{t(language, 'الفروع', 'Branches')}</th>
                        <th className="py-2.5 px-3 text-start font-semibold">{t(language, 'المنتجات', 'Products')}</th>
                        <th className="py-2.5 px-3 text-start font-semibold">{t(language, 'الحالة', 'Status')}</th>
                        <th className="py-2.5 px-3 text-end font-semibold">{t(language, 'إجراء', 'Action')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                      {db.organizations.map((org) => {
                        const store = db.stores.find((s) => s.orgId === org.id);
                        const branchCount = db.branches.filter((b) => b.orgId === org.id).length;
                        const productCount = db.products.filter((p) => p.orgId === org.id).length;
                        const mgr = managerSummary(org);
                        return (
                          <tr key={org.id} className="hover:bg-stone-50 dark:hover:bg-stone-800/40">
                            <td className="py-3 px-3">
                              <div className="font-semibold text-[#171512] dark:text-white">{org.name}</div>
                              <div className="text-xs text-stone-500 font-mono-num">{store ? storefrontPath(store.slug) : '—'}</div>
                            </td>
                            <td className="py-3 px-3">
                              <div className="font-medium text-[#171512] dark:text-stone-100">{mgr.name}</div>
                              <div className="text-xs text-stone-500 font-mono-num" dir="ltr">{mgr.email}</div>
                              <div className={`text-xs font-semibold ${mgr.tone}`}>{mgr.label}</div>
                            </td>
                            <td className="py-3 px-3 tabular-nums">{branchCount}</td>
                            <td className="py-3 px-3 tabular-nums">{productCount}</td>
                            <td className="py-3 px-3">
                              <span
                                className={`text-xs font-semibold ${
                                  org.status === 'active'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                {org.status === 'active' ? t(language, 'نشط', 'Active') : t(language, 'موقوف', 'Suspended')}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-end">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => openOrganizationDetails(org.id)}
                                  className="px-2.5 py-1 rounded bg-[#C9A227] hover:bg-[#A67F1A] text-[#171512] text-xs font-semibold"
                                >
                                  {t(language, 'التفاصيل والإدارة', 'Details')}
                                </button>
                                {store && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenStorefront(store.slug)}
                                    className="px-2.5 py-1 rounded border border-stone-200 dark:border-stone-700 text-xs font-medium hover:border-[#C9A227] text-stone-700 dark:text-stone-200"
                                  >
                                    {t(language, 'المتجر', 'Store')}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setConfirmToggleOrg(org)}
                                  className="px-2.5 py-1 rounded border border-stone-200 dark:border-stone-700 text-xs font-medium hover:border-amber-500 text-stone-700 dark:text-stone-200"
                                >
                                  {org.status === 'active' ? t(language, 'تعطيل', 'Suspend') : t(language, 'تفعيل', 'Activate')}
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
              <h2 className="text-base font-bold text-[#171512] dark:text-white">
                {t(language, 'سجل تدقيق المنصة', 'Platform Audit Log')}
              </h2>
              <p className="text-xs text-stone-500 leading-relaxed">
                {t(
                  language,
                  'عمليات المؤسسات محفوظة في Firestore وتظهر على أي جهاز. عمليات المنصة العامة (مثل حفظ الإعدادات) تظهر على هذا الجهاز فقط.',
                  'Organization actions are stored in Firestore and visible from any device. Platform-level actions (such as saving settings) appear on this device only.'
                )}
              </p>
              {db.auditLogs.length === 0 ? (
                <p className="text-xs text-stone-500">{t(language, 'لا توجد عمليات مسجلة بعد.', 'No audit entries yet.')}</p>
              ) : (
                <div className="space-y-3 max-h-[340px] overflow-y-auto">
                  {db.auditLogs.slice(0, 15).map((log) => (
                    <div
                      key={log.id}
                      className="pb-3 border-b border-stone-100 dark:border-stone-800 last:border-0 text-xs"
                    >
                      <div className="font-semibold text-[#171512] dark:text-stone-200">{log.action}</div>
                      <div className="mt-0.5 text-stone-500 dark:text-stone-400">
                        {log.actorName} · {log.target}
                      </div>
                      <div className="mt-0.5 text-[11px] text-stone-400 tabular-nums">
                        {formatDateTime(log.timestamp, language)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeSection === 'organizations' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-[#171512] dark:text-white">
                {t(language, 'إدارة المؤسسات والمتاجر', 'Organizations & Storefronts')}
              </h2>
              <p className="text-xs text-stone-500 mt-0.5">
                {t(
                  language,
                  'كل مؤسسة مسجلة تظهر بمتجرها وفروعها ومنتجاتها وطلباتها وحساب مديرها. اضغط «التفاصيل والإدارة» لفتح ملف المؤسسة كاملاً.',
                  'Each registered organization shows its store, branches, products, orders and manager account. Open Details to manage it.'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCreateModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C9A227] hover:bg-[#A67F1A] text-[#171512] text-sm font-semibold transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{t(language, 'إنشاء متجر', 'Create Store')}</span>
            </button>
          </div>

          {selectedOrg && (
            <div
              ref={detailRef}
              className="rounded-xl border-2 border-[#C9A227]/60 bg-white dark:bg-stone-900 p-5 scroll-mt-4"
            >
              <OrganizationDetail
                org={selectedOrg}
                language={language}
                platformAdminEmails={platformAdminEmails}
                onClose={() => setSelectedOrgId(null)}
                onOpenStorefront={onOpenStorefront}
                onInviteManager={openInviteManager}
                onToggleOrganization={setConfirmToggleOrg}
              />
            </div>
          )}

          {db.organizations.length === 0 ? (
            <EmptyState
              icon={Building2}
              title={t(language, 'لا توجد مؤسسات مسجلة', 'No organizations registered')}
              description={t(
                language,
                'أنشئ أول متجر ليتم توليد مساحة المؤسسة ودعوة مديرها مباشرة.',
                'Create the first store to provision an isolated organization and manager invitation.'
              )}
              actionLabel={t(language, 'إنشاء متجر', 'Create Store')}
              onAction={() => setCreateModalOpen(true)}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {db.organizations.map((org) => {
                const store = db.stores.find((st) => st.orgId === org.id);
                const mgr = managerSummary(org);
                const branchesCount = db.branches.filter((b) => b.orgId === org.id).length;
                const productsCount = db.products.filter((pr) => pr.orgId === org.id).length;
                const ordersCount = db.orders.filter((o) => o.orgId === org.id).length;

                return (
                  <div
                    key={org.id}
                    className={`rounded-xl border bg-white dark:bg-stone-900 p-5 space-y-4 ${
                      selectedOrgId === org.id
                        ? 'border-[#C9A227]'
                        : 'border-stone-200 dark:border-stone-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-base font-bold text-[#171512] dark:text-white">{org.name}</h3>
                        <p className="text-xs text-stone-500 mt-0.5">
                          {store ? `${store.name} · ` : ''}
                          {language === 'ar' ? resolveBusinessType(org.businessType).labelAr : resolveBusinessType(org.businessType).labelEn} ·{' '}
                          <span className="font-mono-num" dir="ltr">
                            {store ? storefrontPath(store.slug) : '—'}
                          </span>
                        </p>
                      </div>
                      <span
                        className={`text-xs font-semibold ${
                          org.status === 'active'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {org.status === 'active' ? t(language, 'مفعّلة', 'Active') : t(language, 'معلّقة', 'Suspended')}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-3 py-3 border-y border-stone-100 dark:border-stone-800 text-center">
                      <div>
                        <div className="text-xs text-stone-500">{t(language, 'الفروع', 'Branches')}</div>
                        <div className="text-base font-bold tabular-nums">{branchesCount}</div>
                      </div>
                      <div>
                        <div className="text-xs text-stone-500">{t(language, 'المنتجات', 'Products')}</div>
                        <div className="text-base font-bold tabular-nums">{productsCount}</div>
                      </div>
                      <div>
                        <div className="text-xs text-stone-500">{t(language, 'الطلبات', 'Orders')}</div>
                        <div className="text-base font-bold tabular-nums">{ordersCount}</div>
                      </div>
                    </div>

                    <div className="text-xs text-stone-600 dark:text-stone-400 space-y-1">
                      <div>
                        {t(language, 'مدير المؤسسة:', 'Manager:')}{' '}
                        <span className="font-semibold">{mgr.name}</span>
                        {mgr.email && (
                          <>
                            {' '}
                            (<span className="font-mono-num" dir="ltr">{mgr.email}</span>)
                          </>
                        )}
                      </div>
                      <div className={`font-semibold ${mgr.tone}`}>{mgr.label}</div>
                      <div>
                        {t(language, 'تاريخ الإنشاء:', 'Created:')} {formatDateTime(org.createdAt, language)}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openOrganizationDetails(org.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#C9A227] hover:bg-[#A67F1A] text-[#171512] text-xs font-semibold transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{t(language, 'التفاصيل والإدارة', 'Details & manage')}</span>
                      </button>
                      {store && (
                        <button
                          type="button"
                          onClick={() => onOpenStorefront(store.slug)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#171512] hover:bg-[#8A6508] text-white text-xs font-semibold transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{t(language, 'زيارة المتجر', 'Open Storefront')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setConfirmToggleOrg(org)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
                      >
                        <Power className="w-3.5 h-3.5" />
                        <span>
                          {org.status === 'active'
                            ? t(language, 'تعليق المؤسسة', 'Suspend Organization')
                            : t(language, 'تفعيل المؤسسة', 'Activate Organization')}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}


      {activeSection === 'applications' && (
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
          <h2 className="text-lg font-bold text-[#171512] dark:text-white">
            {t(language, 'طلبات فتح المؤسسات', 'Organization Applications')}
          </h2>
          <p className="text-sm text-stone-600 dark:text-stone-400">
            {t(language, 'طلبات المؤسسات الجديدة. اعتماد الطلب ينشئ حساب المؤسسة ومتجرها ويبدأ تجربتها المجانية 15 يوماً تلقائياً، ثم بعدها تُغلق تحت التعليق 30 يوماً حتى الدفع وتفعيلك.', 'Approving creates the organization and starts its 15-day free trial; afterwards it closes under 30-day suspension until payment and your activation.')}
          </p>
          {applicationsError && (
            <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 p-4 text-sm text-rose-700 dark:text-rose-300">{applicationsError}</div>
          )}
          {applicationsLoading && !applicationsError ? (
            <div className="flex items-center gap-3 rounded-lg border border-stone-200 dark:border-stone-800 px-4 py-6 text-sm text-stone-600 dark:text-stone-300" role="status">
              <span className="h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-[#C9A227] border-t-transparent" aria-hidden="true" />
              <span>{t(language, 'جارٍ تحميل طلبات فتح المؤسسات...', 'Loading organization applications...')}</span>
            </div>
          ) : !applicationsError && applications.length === 0 ? (
            <EmptyState icon={Inbox}
              title={t(language, 'لا توجد طلبات بعد', 'No applications yet')}
              description={t(language, 'عندما تطلب مؤسسة جديدة فتح حسابها من صفحة الهبوط سيظهر طلبها هنا.', 'When a new organization applies from the landing page, its request will appear here.')}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-stone-200 dark:border-stone-800 text-xs text-stone-500">
                    <th className="py-2.5 px-3 text-start">{t(language, 'الاسم والمؤسسة', 'Name & organization')}</th>
                    <th className="py-2.5 px-3 text-start">{t(language, 'التواصل', 'Contact')}</th>
                    <th className="py-2.5 px-3 text-start">{t(language, 'الباقة', 'Plan')}</th>
                    <th className="py-2.5 px-3 text-start">{t(language, 'التاريخ', 'Date')}</th>
                    <th className="py-2.5 px-3 text-start">{t(language, 'الحالة', 'Status')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                  {applications.map((app) => {
                    const plan = SUBSCRIPTION_PLANS.find((pl) => pl.id === app.planId);
                    return (
                      <tr key={app.id}>
                        <td className="py-3 px-3">
                          <div className="font-semibold">{app.fullName}</div>
                          <div className="text-xs text-stone-500">{app.organizationName} · {app.storeName} · {app.city}</div>
                          <div className="text-xs text-stone-500 mt-0.5">
                            {t(language, 'نوع النشاط:', 'Business type:')}{' '}
                            {APPLICATION_BUSINESS_TYPE_LABELS[app.businessType]?.[language] ?? app.businessType}
                          </div>
                          {app.notes && <div className="text-xs text-stone-500 mt-1">{app.notes}</div>}
                        </td>
                        <td className="py-3 px-3 text-xs">
                          <a
                            href={safeMailtoHref(app.email)}
                            dir="ltr"
                            className="block text-start font-semibold text-[#8A6508] dark:text-[#C9A227] hover:underline"
                          >
                            {app.email}
                          </a>
                          <a
                            href={safeTelHref(app.phone.replace(/[\s-]/g, ''))}
                            dir="ltr"
                            className="block text-start font-semibold text-[#8A6508] dark:text-[#C9A227] hover:underline"
                          >
                            {app.phone}
                          </a>
                        </td>
                        <td className="py-3 px-3 text-xs">
                          {plan ? (language === 'ar' ? plan.nameAr : plan.nameEn) : app.planId}
                          {' · '}{plan && plan.monthlyPriceSar !== null
                            ? `${plan.monthlyPriceSar} ${t(language, 'ر.س/شهر', 'SAR/month')}`
                            : t(language, 'سعر مخصص', 'Custom price')}
                        </td>
                        <td className="py-3 px-3 text-xs text-stone-500">{app.createdAt ? formatDateTime(app.createdAt, language) : '—'}</td>
                        <td className="py-3 px-3">
                          <select value={app.status}
                            onChange={(e) => handleApplicationStatus(app, e.target.value as OrganizationApplicationStatus)}
                            className="rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 px-2 py-1.5 text-xs font-semibold">
                            <option value="pending">{t(language, 'جديد', 'Pending')}</option>
                            <option value="reviewing">{t(language, 'قيد المراجعة', 'Reviewing')}</option>
                            <option value="approved">{t(language, 'مقبول', 'Approved')}</option>
                            <option value="rejected">{t(language, 'مرفوض', 'Rejected')}</option>
                          </select>
                          {app.status !== 'approved' && (
                            <button
                              type="button"
                              disabled={approvingApplicationId === app.id}
                              onClick={() => void handleApproveApplication(app)}
                              className="mt-2 block rounded-lg bg-[#C9A227] px-3 py-1.5 text-xs font-black text-[#171512] hover:bg-[#A67F1A] disabled:opacity-50"
                            >
                              {approvingApplicationId === app.id
                                ? t(language, 'جارٍ الاعتماد والإنشاء...', 'Approving...')
                                : t(language, 'اعتماد وإنشاء وبدء التجربة', 'Approve, create & start trial')}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeSection === 'serviceRequests' && (
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
          <h2 className="text-lg font-bold text-[#171512] dark:text-white">
            {t(language, 'طلبات القوالب والخدمات المدفوعة', 'Paid template & service requests')}
          </h2>
          <p className="text-sm text-stone-600 dark:text-stone-400">
            {t(language, 'المؤسسة تختار القالب، ولا يتفعّل ولا يراه عميلها إلا بعد تأكيدك الدفع يدوياً ثم ضغط «تفعيل القالب». «اعتماد الدفع» تعني بانتظار التفعيل، و«تفعيل القالب» يطبّقه على المتجر فوراً.', 'The organization picks a template; it is not activated and customers do not see it until you confirm payment manually and press Activate. Approving means awaiting activation; activating applies it to the store immediately.')}
          </p>
          {serviceRequestsError && (
            <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 p-4 text-sm text-rose-700 dark:text-rose-300">{serviceRequestsError}</div>
          )}
          {!serviceRequestsError && serviceRequests.length === 0 ? (
            <EmptyState icon={Inbox}
              title={t(language, 'لا توجد طلبات بعد', 'No requests yet')}
              description={t(language, 'عندما تختار مؤسسة قالباً مدفوعاً من قسم بيانات متجرك وشكله سيظهر طلبها هنا.', 'When an organization picks a paid template, its request will appear here.')}
            />
          ) : (
            <div className="space-y-3">
              {serviceRequests.map((req) => {
                const org = db.organizations.find((o) => o.id === req.orgId);
                const template = paidTemplateById(templateIdFromDetails(req.details));
                const isTemplate = req.kind === 'premium_template' || req.kind === 'custom_template';
                const statusAr = req.kind === 'mobile_app' ? (req.status === 'pending' ? 'بانتظار الاتفاق والدفع' : req.status === 'approved' ? 'قيد التغليف والنشر' : req.status === 'activated' ? 'نُشر التطبيق' : 'مرفوض') : req.status === 'pending' ? 'بانتظار الدفع' : req.status === 'approved' ? 'بانتظار تفعيلك' : req.status === 'activated' ? 'مفعّل' : req.status === 'used' ? 'استُخدم' : 'مرفوض';
                const kindAr = req.kind === 'extra_branch' ? 'طلب إضافة فرع' : req.kind === 'auto_images' ? 'طلب صور تلقائية (5 ر.س)' : req.kind === 'mobile_app' ? 'طلب تطبيق جوال' : req.kind === 'pos_cashier' ? `طلب تفعيل الكاشير POS (${req.amountSar ?? 40} ر.س شهرياً)` : null;
                return (
                  <div key={req.id} className="rounded-xl border border-stone-200 dark:border-stone-800 p-4 flex flex-wrap items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-sm">
                        {template ? t(language, template.nameAr, template.nameEn) : kindAr ?? req.kind}
                        {' · '}{org?.name ?? req.orgId}
                      </div>
                      <div className="text-xs text-stone-500 mt-0.5 break-words">{req.details}</div>
                      <div className="text-xs text-stone-500">{req.createdAt ? formatDateTime(req.createdAt, language) : ''} · {t(language, 'الحالة:', 'Status:')} <span className="font-black">{statusAr}</span></div>
                    </div>
                    {req.status === 'pending' && (
                      <>
                        <button type="button" onClick={() => void handleServiceRequestStatus(req, 'approved')} className="px-4 py-2 rounded-lg bg-[#171512] text-white text-sm font-bold hover:bg-[#8A6508]">
                          {req.kind === 'mobile_app' ? t(language, 'اعتماد وبدء التغليف', 'Approve & start wrapping') : t(language, 'اعتماد الدفع', 'Confirm payment')}
                        </button>
                        <button type="button" onClick={() => void handleServiceRequestStatus(req, 'rejected')} className="px-4 py-2 rounded-lg border border-rose-300 text-rose-600 text-sm font-bold">
                          {t(language, 'رفض', 'Reject')}
                        </button>
                      </>
                    )}
                    {req.status === 'approved' && isTemplate && (
                      <button type="button" disabled={activatingRequestId === req.id} onClick={() => void handleActivateTemplate(req)} className="px-4 py-2 rounded-lg bg-[#C9A227] text-[#171512] text-sm font-black hover:bg-[#A67F1A] disabled:opacity-50">
                        {activatingRequestId === req.id ? t(language, 'جارٍ التفعيل...', 'Activating...') : t(language, 'تفعيل القالب للعميل', 'Activate template for customers')}
                      </button>
                    )}
                    {req.status === 'approved' && req.kind === 'extra_branch' && (
                      <button type="button" disabled={activatingRequestId === req.id} onClick={() => void handleCreateExtraBranch(req)} className="px-4 py-2 rounded-lg bg-[#C9A227] text-[#171512] text-sm font-black hover:bg-[#A67F1A] disabled:opacity-50">
                        {activatingRequestId === req.id ? t(language, 'جارٍ إنشاء الفرع...', 'Creating branch...') : t(language, 'إنشاء الفرع الآن بعد الدفع', 'Create branch now (paid)')}
                      </button>
                    )}
                    {req.status === 'approved' && req.kind === 'auto_images' && (
                      <button type="button" onClick={() => void handleServiceRequestStatus(req, 'activated')} className="px-4 py-2 rounded-lg bg-[#C9A227] text-[#171512] text-sm font-black hover:bg-[#A67F1A]">
                        {t(language, 'تفعيل تشغيل الصور مرة واحدة', 'Activate one photo run')}
                      </button>
                    )}
                    {req.status === 'approved' && req.kind === 'pos_cashier' && (
                      <button type="button" onClick={() => void handleServiceRequestStatus(req, 'activated')} className="px-4 py-2 rounded-lg bg-[#C9A227] text-[#171512] text-sm font-black hover:bg-[#A67F1A]">
                        {t(language, 'تفعيل الكاشير للمؤسسة بعد الدفع', 'Activate cashier for organization (paid)')}
                      </button>
                    )}
                    {req.status === 'approved' && req.kind === 'mobile_app' && (
                      <button type="button" onClick={() => void handleServiceRequestStatus(req, 'activated')} className="px-4 py-2 rounded-lg bg-[#C9A227] text-[#171512] text-sm font-black hover:bg-[#A67F1A]">
                        {t(language, 'تم نشر التطبيق', 'App published')}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeSection === 'announcements' && <PlatformAnnouncementsAdmin />}

      {activeSection === 'helpCenter' && <HelpCenterAdmin />}

      {activeSection === 'managers' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6">
            <h2 className="text-lg font-bold text-[#171512] dark:text-white mb-4">
              {t(language, 'دعوات مديري المؤسسات المرسلة', 'Organization Manager Invitations')}
            </h2>
            {managerInvitations.length === 0 ? (
              <EmptyState
                icon={Users}
                title={t(language, 'لا توجد دعوات مديري مؤسسات بعد', 'No manager invitations yet')}
                description={t(
                  language,
                  'عند استخدام "إنشاء متجر"، تُنشأ دعوة معتمدة لمدير المؤسسة ليفعّل حسابه عبر البريد المؤكد أو Google.',
                  'Creating a store issues a verified role invitation so the manager can activate via Email/Password or Google.'
                )}
                actionLabel={t(language, 'إنشاء متجر', 'Create Store')}
                onAction={() => setCreateModalOpen(true)}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-stone-200 dark:border-stone-800 text-xs text-stone-500">
                      <th className="py-2.5 px-3 text-start">{t(language, 'المدير المدعو', 'Invited Manager')}</th>
                      <th className="py-2.5 px-3 text-start">{t(language, 'البريد الإلكتروني', 'Email')}</th>
                      <th className="py-2.5 px-3 text-start">{t(language, 'المؤسسة', 'Organization')}</th>
                      <th className="py-2.5 px-3 text-start">{t(language, 'الحالة', 'Status')}</th>
                      <th className="py-2.5 px-3 text-end">{t(language, 'إجراء', 'Action')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                    {managerInvitations.map((inv) => (
                      <tr key={inv.id}>
                        <td className="py-3 px-3 font-semibold">
                          {isPlatformAdminInvitation(inv, platformAdminEmails)
                            ? t(language, '— (ليس مدير مؤسسة)', '— (not an organization manager)')
                            : inv.invitedName}
                        </td>
                        <td className="py-3 px-3 font-mono-num text-xs">{inv.invitedEmail}</td>
                        <td className="py-3 px-3">{inv.organizationName}</td>
                        <td className="py-3 px-3">
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-semibold ${
                              inv.status === 'accepted'
                                ? 'text-emerald-600'
                                : inv.status === 'pending'
                                  ? 'text-amber-600'
                                  : 'text-rose-600'
                            }`}
                          >
                            <Clock className="w-3.5 h-3.5" />
                            {isPlatformAdminInvitation(inv, platformAdminEmails)
                              ? t(
                                  language,
                                  'غير صالحة: موجهة لحساب مدير المنصة — ألغها وأصدر دعوة لبريد آخر',
                                  'Invalid: addressed to the platform-admin account — revoke and invite a different email'
                                )
                              : inv.status === 'pending'
                                ? t(language, 'بانتظار التفعيل', 'Pending')
                                : inv.status === 'accepted'
                                  ? t(language, 'مقبولة', 'Accepted')
                                  : t(language, 'ملغاة', 'Revoked')}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-end">
                          {inv.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => {
                                void revokeInvitation(inv.organizationId, inv.id)
                                  .then(() => showToast(t(language, 'تم إلغاء الدعوة.', 'Invitation revoked.'), 'info'))
                                  .catch((err) => showToast(err instanceof Error ? err.message : 'Error', 'error'));
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-200 dark:border-rose-800 text-rose-600 text-xs"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>{t(language, 'إلغاء الدعوة', 'Revoke')}</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {orgManagers.length > 0 && (
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6">
              <h2 className="text-lg font-bold text-[#171512] dark:text-white mb-4">
                {t(language, 'مديرو المؤسسات المفعلون', 'Active Organization Managers')}
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-stone-200 dark:border-stone-800 text-xs text-stone-500">
                      <th className="py-2.5 px-3 text-start">{t(language, 'المدير', 'Manager')}</th>
                      <th className="py-2.5 px-3 text-start">{t(language, 'البريد الإلكتروني', 'Email')}</th>
                      <th className="py-2.5 px-3 text-start">{t(language, 'المؤسسة', 'Organization')}</th>
                      <th className="py-2.5 px-3 text-start">{t(language, 'الحالة', 'Status')}</th>
                      <th className="py-2.5 px-3 text-end">{t(language, 'الإجراءات', 'Actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                    {orgManagers.map((acc) => {
                      const org = db.organizations.find((o) => o.id === acc.orgId);
                      return (
                        <tr key={acc.id}>
                          <td className="py-3 px-3 font-semibold">{acc.name}</td>
                          <td className="py-3 px-3 font-mono-num text-xs">{acc.email}</td>
                          <td className="py-3 px-3">{org?.name ?? '-'}</td>
                          <td className="py-3 px-3">
                            <span className={acc.isActive ? 'text-emerald-600 text-xs font-semibold' : 'text-rose-600 text-xs font-semibold'}>
                              {acc.isActive ? t(language, 'نشط', 'Active') : t(language, 'معطل', 'Disabled')}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-end">
                            <button
                              type="button"
                              onClick={() => {
                                void toggleAccountActive(acc.id).catch((err) =>
                                  showToast(err instanceof Error ? err.message : 'Error', 'error')
                                );
                              }}
                              className="px-2.5 py-1 rounded border border-stone-200 dark:border-stone-700 text-xs hover:border-amber-500"
                            >
                              {acc.isActive ? t(language, 'إيقاف', 'Disable') : t(language, 'تفعيل', 'Enable')}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {activeSection === 'billing' && (
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
          <h2 className="text-lg font-bold text-[#171512] dark:text-white">
            {t(language, 'الاشتراكات والتجربة والتعليق', 'Subscriptions, trial & suspension')}
          </h2>
          <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed max-w-2xl">
            {t(
              language,
              'كل مؤسسة جديدة تبدأ تجربة مجانية 15 يوماً. عند انتهاء التجربة أو الاشتراك تُغلق المؤسسة وتظل تحت التعليق 30 يوماً وبياناتها محفوظة، وبعدها لا حذف تلقائياً بل تظهر «انتهى التعليق» لتقرر. التجديد والتفعيل يدوي منك بعد الدفع، من تفاصيل المؤسسة.',
              'New organizations start a 15-day free trial. On expiry they close under 30-day suspension with data preserved; no automatic deletion afterwards. Renewal is manual after payment.'
            )}
          </p>
          <div className="rounded-lg bg-[#FAF7F0] dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 p-4 text-xs text-stone-600 dark:text-stone-300">
            {t(
              language,
              `إجمالي المؤسسات المسجلة حالياً: ${db.organizations.length} مؤسسة · تحت التعليق الآن: ${db.organizations.filter((o) => subscriptionState(o).locked && !subscriptionState(o).suspensionEnded).length} · انتهى تعليقها بانتظار قرارك: ${db.organizations.filter((o) => subscriptionState(o).suspensionEnded).length}.`,
              `Registered organizations: ${db.organizations.length}.`
            )}
          </div>
          {db.organizations.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-stone-200 dark:border-stone-800 text-xs text-stone-500">
                    <th className="py-2.5 px-3 text-start">{t(language, 'المؤسسة', 'Organization')}</th>
                    <th className="py-2.5 px-3 text-start">{t(language, 'حالة المؤسسة', 'Organization status')}</th>
                    <th className="py-2.5 px-3 text-start">{t(language, 'الاشتراك', 'Subscription')}</th>
                    <th className="py-2.5 px-3 text-end">{t(language, 'إجراء', 'Action')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                  {db.organizations.map((org) => (
                    <tr key={org.id}>
                      <td className="py-3 px-3 font-semibold">{org.name}</td>
                      <td className="py-3 px-3">
                        <span className={org.status === 'active' ? 'text-emerald-600 text-xs font-semibold' : 'text-rose-600 text-xs font-semibold'}>
                          {org.status === 'active' ? t(language, 'مفعّلة', 'Active') : t(language, 'معلّقة', 'Suspended')}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-xs">
                        <span className={subscriptionState(org).locked ? 'font-black text-rose-600' : subscriptionState(org).warning ? 'font-black text-amber-600' : 'text-stone-600 dark:text-stone-300'}>
                          {subscriptionLabelAr(subscriptionState(org))}
                        </span>
                        {subscriptionState(org).endsAt && (
                          <span className="block text-stone-500">
                            {t(language, 'النهاية', 'Ends')} {formatDateTime(subscriptionState(org).endsAt!, language)}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-end">
                        <button
                          type="button"
                          onClick={() => openOrganizationDetails(org.id)}
                          className="px-2.5 py-1 rounded bg-[#C9A227] hover:bg-[#A67F1A] text-[#171512] text-xs font-semibold"
                        >
                          {t(language, 'التفاصيل والإدارة', 'Details')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeSection === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={(e) => void handleSaveSettings(e)}
            className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4"
          >
            <h2 className="text-lg font-bold text-[#171512] dark:text-white">
              {t(language, 'الإعدادات العامة للمنصة', 'General Platform Settings')}
            </h2>
            <p className="text-xs text-stone-500 leading-relaxed">
              {t(
                language,
                'تُحفظ هذه الإعدادات في Firestore وتنعكس على كل الأجهزة: إظهار دليل المتاجر يتحكم فعلياً بقسم المتاجر في الصفحة الرئيسية، والعملة الافتراضية تُستخدم عند إنشاء متجر جديد. اسم المنصة وبريد الدعم محفوظان مرجعياً ولا يظهران للزوار بعد.',
                'These settings are stored in Firestore and apply on every device: the store-directory toggle really controls the stores section on the landing page, and the default currency is used for new stores. Platform name and support email are stored for reference and are not shown to visitors yet.'
              )}
            </p>

            <div>
              <label className="block text-xs font-medium mb-1.5">
                {t(language, 'اسم المنصة', 'Platform Name')}
              </label>
              <input
                type="text"
                value={settingsDraft.platformName}
                onChange={(e) => setSettingsDraft({ ...settingsDraft, platformName: e.target.value })}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5">
                {t(language, 'بريد الدعم الفني', 'Support Email')}
              </label>
              <input
                type="email"
                value={settingsDraft.supportEmail}
                onChange={(e) => setSettingsDraft({ ...settingsDraft, supportEmail: e.target.value })}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5">
                {t(language, 'العملة الافتراضية للمتاجر الجديدة', 'Default Currency')}
              </label>
              <select
                value={settingsDraft.defaultCurrency}
                onChange={(e) => setSettingsDraft({ ...settingsDraft, defaultCurrency: e.target.value })}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3.5 py-2 text-sm"
              >
                <option value="SAR">SAR - ريال سعودي</option>
                <option value="AED">AED - درهم إماراتي</option>
                <option value="KWD">KWD - دينار كويتي</option>
                <option value="USD">USD - دولار أمريكي</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5">
                {t(language, 'سعر الكاشير POS الشهري (ر.س) — خدمة إضافية', 'Monthly POS cashier fee (SAR) — paid add-on')}
              </label>
              <input
                type="number" min={0} step={1}
                value={settingsDraft.posFeeSarMonthly ?? 40}
                onChange={(e) => setSettingsDraft({ ...settingsDraft, posFeeSarMonthly: Number(e.target.value) })}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3.5 py-2 text-sm"
              />
              <p className="mt-1 text-xs text-stone-500">
                {t(language, 'يظهر في صفحة الباقات وطلب تفعيل الكاشير. المؤسسات الحالية لا تُقفل فجأة.', 'Shown on pricing and the cashier activation request. Existing organizations are not locked suddenly.')}
              </p>
            </div>

            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={settingsDraft.allowPublicStoreDirectory}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, allowPublicStoreDirectory: e.target.checked })
                }
                className="rounded border-stone-300"
              />
              <span>{t(language, 'إظهار دليل المتاجر النشطة في الصفحة الرئيسية', 'Show active stores directory on landing page')}</span>
            </label>

            <button
              type="submit"
              disabled={savingSettings}
              className="px-5 py-2.5 rounded-lg bg-[#C9A227] hover:bg-[#A67F1A] disabled:opacity-50 text-[#171512] text-sm font-semibold transition-colors"
            >
              {savingSettings
                ? t(language, 'جاري الحفظ...', 'Saving...')
                : t(language, 'حفظ الإعدادات', 'Save Settings')}
            </button>
          </form>

          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <ShieldAlert className="w-5 h-5 text-[#8A6508] dark:text-[#C9A227]" />
              <h2 className="text-lg font-bold text-[#171512] dark:text-white">
                {t(language, 'حالة Firebase والبيئة', 'Firebase & Environment Status')}
              </h2>
            </div>

            <div className="rounded-lg border border-stone-200 dark:border-stone-800 bg-[#FAF7F0] dark:bg-stone-950 p-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-stone-500">Firebase Project ID</span>
                <span className="font-mono-num font-bold">{fbStatus.projectId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">Registered Web App</span>
                <span className="font-mono-num font-bold">{fbStatus.webAppName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">Runtime Mode</span>
                <span className="font-semibold text-[#8A6508] dark:text-[#C9A227]">
                  {fbStatus.isConfigured ? 'Firebase Config Present' : 'Phase 1 Local Storage (Pending Approval)'}
                </span>
              </div>
            </div>

            {!fbStatus.isConfigured && (
              <div className="text-xs text-stone-600 dark:text-stone-400 space-y-1">
                <p className="font-semibold text-[#171512] dark:text-stone-200">
                  {t(language, 'المتغيرات المطلوبة في المرحلة الثانية:', 'Required Env Vars for Phase 2:')}
                </p>
                <p className="font-mono-num break-all">{fbStatus.missingVars.join(', ')}</p>
              </div>
            )}

            <div className="pt-4 border-t border-stone-200 dark:border-stone-800">
              <button
                type="button"
                onClick={() => {
                  resetCatalogCache();
                  showToast(t(language, 'تم تفريغ ذاكرة الكتالوج المؤقتة بنجاح.', 'Catalog cache cleared.'), 'info');
                }}
                className="px-4 py-2 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
              >
                {t(language, 'تفريغ ذاكرة الكتالوج المحلية', 'Clear Local Catalog Cache')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm suspend/activate organization */}
      <Modal
        isOpen={confirmToggleOrg !== null}
        onClose={() => setConfirmToggleOrg(null)}
        title={
          confirmToggleOrg?.status === 'active'
            ? t(language, 'تعليق المؤسسة؟', 'Suspend organization?')
            : t(language, 'تفعيل المؤسسة؟', 'Activate organization?')
        }
        subtitle={
          confirmToggleOrg
            ? confirmToggleOrg.status === 'active'
              ? t(
                  language,
                  `سيتوقف متجر "${confirmToggleOrg.name}" عن الظهور للعملاء حتى تعيد تفعيل المؤسسة. لن تُحذف أي بيانات.`,
                  `The store of "${confirmToggleOrg.name}" will stop appearing to customers until reactivated. No data is deleted.`
                )
              : t(
                  language,
                  `سيعود متجر "${confirmToggleOrg.name}" للظهور للعملاء.`,
                  `The store of "${confirmToggleOrg.name}" will appear to customers again.`
                )
            : undefined
        }
      >
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmToggleOrg(null)}
            className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-sm font-medium"
          >
            {t(language, 'إلغاء', 'Cancel')}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleToggleOrganization()}
            className="px-5 py-2 rounded-lg bg-[#C9A227] hover:bg-[#A67F1A] disabled:opacity-50 text-[#171512] text-sm font-semibold"
          >
            {confirmToggleOrg?.status === 'active'
              ? t(language, 'نعم، علّق المؤسسة', 'Yes, suspend')
              : t(language, 'نعم، فعّل المؤسسة', 'Yes, activate')}
          </button>
        </div>
      </Modal>

      {/* Invite organization manager */}
      <Modal
        isOpen={inviteOrg !== null}
        onClose={() => setInviteOrg(null)}
        title={t(language, 'إصدار دعوة مدير مؤسسة', 'Invite organization manager')}
        subtitle={
          inviteOrg
            ? t(
                language,
                `دعوة لإدارة مؤسسة "${inviteOrg.name}" فقط. يفعّلها المدير من مكان الدخول الواحد في موقعي الإلكتروني بالبريد نفسه (Google أو بريد مؤكد)، وتنتهي بعد 7 أيام.`,
                `Invitation to manage "${inviteOrg.name}" only. The manager activates it from the organization-manager portal with the same email; it expires in 7 days.`
              )
            : undefined
        }
      >
        <form onSubmit={(e) => void handleInviteManager(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">
              {t(language, 'اسم المدير *', 'Manager Name *')}
            </label>
            <input
              type="text"
              required
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">
              {t(language, 'البريد الإلكتروني المدعو *', 'Manager Email *')}
            </label>
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setInviteOrg(null)}
              className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-sm font-medium"
            >
              {t(language, 'إلغاء', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-lg bg-[#C9A227] hover:bg-[#A67F1A] disabled:opacity-50 text-[#171512] text-sm font-semibold"
            >
              {t(language, 'إصدار الدعوة', 'Issue invitation')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Create Store Modal */}
      <Modal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        title={t(language, 'إنشاء متجر جديد', 'Create New Store')}
        subtitle={t(
          language,
          'يتم ربط المتجر بمؤسسة ومدير مؤسسة، ويبدأ بمساحة بيانات فارغة ومستقلة تماماً.',
          'Binds a new store to an organization and manager with an empty, isolated workspace.'
        )}
      >
        <form onSubmit={(e) => void handleCreateStore(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">
                {t(language, 'اسم المؤسسة *', 'Organization Name *')}
              </label>
              <input
                type="text"
                required
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                placeholder={t(language, 'شركة المذاق الحديث', 'Modern Taste Co.')}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                {t(language, 'اسم المتجر *', 'Store Name *')}
              </label>
              <input
                type="text"
                required
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                placeholder={t(language, 'متجر المذاق', 'Almathaq Store')}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">
                {t(language, 'رابط المتجر الافتراضي (اختياري)', 'Store URL Slug (optional)')}
              </label>
              <input
                type="text"
                value={storeSlug}
                onChange={(e) => setStoreSlug(e.target.value)}
                placeholder="modern-taste"
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{t(language, 'العملة', 'Currency')}</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
              >
                <option value="SAR">SAR</option>
                <option value="AED">AED</option>
                <option value="KWD">KWD</option>
                <option value="USD">USD</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">
              {t(language, 'نوع النشاط', 'Business Type')}
            </label>
            <input
              type="text"
              value={businessType}
              onChange={(e) => setBusinessType(e.target.value)}
              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
            />
          </div>

          <div className="pt-3 border-t border-stone-200 dark:border-stone-800 space-y-3">
            <h3 className="text-xs font-bold text-[#8A6508] dark:text-[#C9A227]">
              {t(language, 'دعوة مدير المؤسسة عبر Firebase Auth', 'Organization Manager Invitation')}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">
                  {t(language, 'اسم المدير *', 'Manager Name *')}
                </label>
                <input
                  type="text"
                  required
                  value={managerName}
                  onChange={(e) => setManagerName(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  {t(language, 'البريد الإلكتروني المدعو *', 'Manager Email *')}
                </label>
                <input
                  type="email"
                  required
                  value={managerEmail}
                  onChange={(e) => setManagerEmail(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <p className="text-[11px] text-stone-500">
              {t(
                language,
                'يتم إنشاء دعوة موثقة لمدير المؤسسة بحيث يضبط كلمة مروره بنفسه أو يسجل الدخول بـ Google بالبريد المؤكد نفسه.',
                'Creates a verified role invitation; the manager sets their own password or signs in with Google using the exact verified email.'
              )}
            </p>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-sm font-medium"
            >
              {t(language, 'إلغاء', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-lg bg-[#C9A227] hover:bg-[#A67F1A] disabled:opacity-50 text-[#171512] text-sm font-semibold"
            >
              {t(language, 'إنشاء المتجر وإصدار الدعوة', 'Create Store & Issue Invite')}
            </button>
          </div>
        </form>
      </Modal>
    </DashboardLayout>
  );
};
