import React, { useEffect, useState } from 'react';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { PlatformProvider, usePlatform } from './contexts/PlatformContext';
import { LandingAndAuthPage } from './pages/LandingAndAuthPage';
import { PlatformAdminDashboard } from './pages/platform/PlatformAdminDashboard';
import { OrgDashboard } from './pages/org/OrgDashboard';
import { CustomerStorefront } from './pages/storefront/CustomerStorefront';

function extractStoreSlugFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/store\/([^/]+)\/?$/);
  return match ? decodeURIComponent(match[1]) : null;
}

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
    const nextUrl = `/store/${encodeURIComponent(slug)}`;
    window.history.pushState({}, '', nextUrl);
    setActiveStoreSlug(slug);
  };

  const exitStorefront = () => {
    window.history.pushState({}, '', '/');
    setActiveStoreSlug(null);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4F7FC] dark:bg-slate-950 flex flex-col items-center justify-center gap-3 p-6 text-center">
        <div className="w-8 h-8 rounded-full border-3 border-[#1764FF] border-t-transparent animate-spin" />
        <p className="text-xs font-semibold text-slate-500">جاري التحقق من جلسة المصادقة...</p>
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
