import React, { useState } from 'react';
import {
  LogOut,
  Menu,
  Moon,
  Sun,
  Languages,
  ExternalLink,
  X,
  LucideIcon,
  ShieldCheck,
  Link2,
} from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { usePlatform } from '../contexts/PlatformContext';
import { useToast } from '../contexts/ToastContext';
import { BrandMark } from '../components/common/BrandMark';
import { Modal } from '../components/common/Modal';
import { t } from '../utils/i18n';

export interface NavItem {
  id: string;
  labelAr: string;
  labelEn: string;
  icon: LucideIcon;
  groupAr?: string;
  groupEn?: string;
  badgeCount?: number;
}

interface DashboardLayoutProps {
  title: string;
  subtitle?: string;
  navItems: NavItem[];
  activeSection: string;
  onSelectSection: (id: string) => void;
  storeSlug?: string;
  onOpenStorefront?: (slug: string) => void;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}

export const DashboardLayout: React.FC<DashboardLayoutProps> = ({
  title,
  subtitle,
  navItems,
  activeSection,
  onSelectSection,
  storeSlug,
  onOpenStorefront,
  headerActions,
  children,
}) => {
  const { language, toggleLanguage, theme, toggleTheme } = useTheme();
  const { session, logout, linkGoogleToCurrent, linkPasswordToCurrent } = usePlatform();
  const { showToast } = useToast();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const [linkPassword, setLinkPassword] = useState('');
  const [linkingBusy, setLinkingBusy] = useState(false);

  const roleLabel =
    session?.role === 'platform_admin'
      ? t(language, 'مدير المنصة', 'Platform Admin')
      : session?.role === 'organization_manager'
        ? t(language, 'مدير المؤسسة', 'Organization Manager')
        : session?.role === 'employee'
          ? t(language, 'موظف فرع', 'Employee')
          : t(language, 'عميل', 'Customer');

  const hasGoogle = session?.providerIds.includes('google.com') ?? false;
  const hasPassword = session?.providerIds.includes('password') ?? false;

  const handleLinkGoogle = async () => {
    setLinkingBusy(true);
    try {
      await linkGoogleToCurrent();
      showToast(t(language, 'تم ربط حساب Google بحسابك بنجاح.', 'Google account linked securely.'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر ربط Google', 'error');
    } finally {
      setLinkingBusy(false);
    }
  };

  const handleLinkPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLinkingBusy(true);
    try {
      await linkPasswordToCurrent(linkPassword);
      setLinkPassword('');
      showToast(t(language, 'تم ربط كلمة المرور بحسابك بنجاح.', 'Email/Password linked securely.'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر ربط كلمة المرور', 'error');
    } finally {
      setLinkingBusy(false);
    }
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-[#171512] text-white border-e border-white/5 shadow-2xl">
      <div className="px-5 py-6 border-b border-white/10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <BrandMark size={34} />
          <div className="min-w-0">
            <div className="text-base font-bold tracking-tight truncate">
              {t(language, 'موقعي الإلكتروني', 'موقعي الإلكتروني')}
            </div>
            <div className="text-xs text-stone-300 truncate">{roleLabel}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-stone-300 hover:text-white hover:bg-white/10"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-1.5 metjar-sidebar-nav">
        {navItems.map((item, idx) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          const prevGroup = idx > 0 ? navItems[idx - 1].groupAr : undefined;
          const showGroupHeader = item.groupAr && item.groupAr !== prevGroup;

          return (
            <React.Fragment key={item.id}>
              {showGroupHeader && (
                <div className="px-3 pt-4 pb-1.5 text-[11px] font-semibold text-stone-400 tracking-wide">
                  {language === 'ar' ? item.groupAr : item.groupEn}
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  onSelectSection(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-white text-[#171512] shadow-lg shadow-black/10 ring-1 ring-[#C9A227]/50'
                    : 'text-stone-300 hover:bg-white/8 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    {language === 'ar' ? item.labelAr : item.labelEn}
                  </span>
                </span>
                {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                  <span
                    className={`text-xs tabular-nums px-1.5 py-0.5 rounded font-semibold ${
                      isActive ? 'bg-[#C9A227]/25 text-[#8A6508]' : 'bg-[#C9A227]/20 text-[#C9A227]'
                    }`}
                  >
                    {item.badgeCount}
                  </span>
                )}
              </button>
            </React.Fragment>
          );
        })}
      </nav>

      <div className="p-4 border-t border-white/10 space-y-3 bg-black/10">
        {storeSlug && onOpenStorefront && (
          <button
            type="button"
            onClick={() => onOpenStorefront(storeSlug)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#C9A227] hover:bg-[#A67F1A] text-[#171512] text-xs font-bold transition-colors whitespace-nowrap"
          >
            <ExternalLink className="w-4 h-4 shrink-0" />
            <span>{t(language, 'معاينة واجهة المتجر', 'Open Storefront')}</span>
          </button>
        )}

        {session?.role !== 'customer' && (
          <button
            type="button"
            onClick={() => setSecurityModalOpen(true)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-medium transition-colors whitespace-nowrap"
          >
            <Link2 className="w-3.5 h-3.5 shrink-0" />
            <span>{t(language, 'ربط مزودي الدخول', 'Link Auth Providers')}</span>
          </button>
        )}

        <div className="flex items-center justify-between gap-2 px-1 pt-1">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">{session?.name}</p>
            <p className="text-[11px] text-stone-400 truncate">{session?.email}</p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            title={t(language, 'تسجيل الخروج', 'Sign Out')}
            className="p-2 rounded-lg text-stone-300 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#FAF7F0] dark:bg-stone-950 text-[#171512] dark:text-stone-100 metjar-dashboard">
      <aside className="hidden lg:block w-[280px] shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-[272px] max-w-[85vw] h-full shadow-2xl">
            {renderSidebarContent()}
          </div>
          <div className="flex-1 bg-black/50" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white/85 dark:bg-stone-900/85 backdrop-blur-xl border-b border-stone-200/80 dark:border-stone-800 px-4 sm:px-7 py-4 shadow-[0_4px_24px_rgba(23,21,18,0.035)]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300"
                aria-label="Open menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold text-[#171512] dark:text-white truncate">
                  {title}
                </h1>
                {subtitle && (
                  <p className="text-xs text-stone-500 dark:text-stone-400 truncate">{subtitle}</p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {headerActions}
              <button
                type="button"
                onClick={toggleLanguage}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors whitespace-nowrap"
              >
                <Languages className="w-4 h-4" />
                <span>{language === 'ar' ? 'EN' : 'AR'}</span>
              </button>
              <button
                type="button"
                onClick={toggleTheme}
                className="p-2 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
                aria-label={t(language, 'تبديل المظهر', 'Toggle Theme')}
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-9 max-w-[1560px] w-full mx-auto metjar-page-enter">
          {children}
        </main>
      </div>

      {/* Account Provider Linking Modal */}
      <Modal
        isOpen={securityModalOpen}
        onClose={() => setSecurityModalOpen(false)}
        title={t(language, 'ربط مزودي المصادقة للحساب', 'Account Authentication Providers')}
        subtitle={session?.email}
      >
        <div className="space-y-4">
          <div className="rounded-lg border border-stone-200 dark:border-stone-800 bg-[#FAF7F0] dark:bg-stone-950 p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold">{t(language, 'تسجيل الدخول عبر Google', 'Google Provider')}</span>
              <span className={hasGoogle ? 'text-emerald-600 font-bold' : 'text-stone-400'}>
                {hasGoogle ? t(language, 'مربوط', 'Linked') : t(language, 'غير مربوط', 'Not Linked')}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-semibold">{t(language, 'البريد وكلمة المرور', 'Email / Password')}</span>
              <span className={hasPassword ? 'text-emerald-600 font-bold' : 'text-stone-400'}>
                {hasPassword ? t(language, 'مربوط', 'Linked') : t(language, 'غير مربوط', 'Not Linked')}
              </span>
            </div>
          </div>

          {!hasGoogle && (
            <button
              type="button"
              disabled={linkingBusy}
              onClick={() => void handleLinkGoogle()}
              className="w-full py-2.5 px-4 rounded-lg bg-[#171512] hover:bg-[#8A6508] text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{t(language, 'ربط حساب Google بهذا الحساب', 'Link Google Account')}</span>
            </button>
          )}

          {!hasPassword && (
            <form onSubmit={(e) => void handleLinkPassword(e)} className="space-y-3 pt-2 border-t border-stone-200 dark:border-stone-800">
              <label className="block text-xs font-medium">
                {t(language, 'إضافة كلمة مرور للدخول بالبريد (8 أحرف فأكثر)', 'Add Email/Password credential (min 8 chars)')}
              </label>
              <input
                type="password"
                minLength={8}
                required
                value={linkPassword}
                onChange={(e) => setLinkPassword(e.target.value)}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={linkingBusy}
                className="w-full py-2.5 px-4 rounded-lg bg-[#C9A227] text-[#171512] text-xs font-semibold"
              >
                {t(language, 'تفعيل الدخول بكلمة المرور', 'Link Email/Password')}
              </button>
            </form>
          )}
        </div>
      </Modal>
    </div>
  );
};
