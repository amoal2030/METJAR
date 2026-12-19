import React, { useEffect, useState } from 'react';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { PlatformProvider, usePlatform } from './contexts/PlatformContext';
import { LandingAndAuthPage } from './pages/LandingAndAuthPage';
import { PlatformAdminDashboard } from './pages/platform/PlatformAdminDashboard';
import { OrgDashboard } from './pages/org/OrgDashboard';
import { CustomerStorefront } from './pages/storefront/CustomerStorefront';
import {
  appHomePath,
  extractStoreSlugFromPath,
  storefrontPath,
} from './utils/storefrontRouting';

const AppRouter: React.FC = () => {
  const { session, authReady } = usePlatform();
  const [activeStoreSlug, setActiveStoreSlug] = useState<string | null>(() =>
    extractStoreSlugFromPath(window.location.pathname)
  );

  useEffect(() => {
    const onPopState = () => {
      setActiveStoreSlug(extractStoreSlugFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const openStorefront = (slug: string) => {
    // Keep the deployed base (/METJAR/ on GitHub Pages) so the URL in the
    // address bar is shareable and survives reload.
    window.history.pushState({}, '', storefrontPath(slug));
    setActiveStoreSlug(slug);
  };

  const exitStorefront = () => {
    window.history.pushState({}, '', appHomePath());
    setActiveStoreSlug(null);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FAF7F0] dark:bg-stone-950 flex flex-col items-center justify-center gap-3 p-6 text-center">
        <div className="w-8 h-8 rounded-full border-3 border-[#C9A227] border-t-transparent animate-spin" />
        <p className="text-xs font-semibold text-stone-500">جاري التحقق من جلسة المصادقة...</p>
      </div>
    );
  }

  if (activeStoreSlug) {
    return <CustomerStorefront storeSlug={activeStoreSlug} onExitStorefront={exitStorefront} />;
  }

  if (!session || session.role === 'customer') {
    return <LandingAndAuthPage onOpenStorefront={openStorefront} />;
  }

  if (session.role === 'platform_admin') {
    return <PlatformAdminDashboard onOpenStorefront={openStorefront} />;
  }

  return <OrgDashboard onOpenStorefront={openStorefront} />;
};

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <PlatformProvider>
          <AppRouter />
        </PlatformProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
