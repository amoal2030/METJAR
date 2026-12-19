import React, { useEffect, useState } from 'react';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { PlatformProvider, usePlatform } from './contexts/PlatformContext';
import { LandingAndAuthPage } from './pages/LandingAndAuthPage';
import { PlatformAdminDashboard } from './pages/platform/PlatformAdminDashboard';
import { OrgDashboard } from './pages/org/OrgDashboard';
import { CustomerStorefront } from './pages/storefront/CustomerStorefront';
import { BrandState } from './components/common/BrandState';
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
  // A signed-in organization account whose organization data is missing
  // must still be able to reach the landing page and the sign-in gates
  // instead of being trapped on an error screen.
  const [showLanding, setShowLanding] = useState(false);

  useEffect(() => {
    setShowLanding(false);
  }, [session?.userId, session?.role, session?.orgId]);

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
      <BrandState
        loading
        title="جاري التحقق من جلسة المصادقة..."
        description="لحظة واحدة، نجهّز لوحتك في منصة مِتجار."
      />
    );
  }

  if (activeStoreSlug) {
    return <CustomerStorefront storeSlug={activeStoreSlug} onExitStorefront={exitStorefront} />;
  }

  // Platform-admin precedence on refresh: this session goes straight to
  // the platform-admin dashboard and can never fall through to the
  // organization dashboard's missing-organization recovery state.
  if (session?.role === 'platform_admin') {
    return <PlatformAdminDashboard onOpenStorefront={openStorefront} />;
  }

  if (!session || session.role === 'customer' || showLanding) {
    return <LandingAndAuthPage onOpenStorefront={openStorefront} />;
  }

  return (
    <OrgDashboard
      onOpenStorefront={openStorefront}
      onExitToLanding={() => setShowLanding(true)}
    />
  );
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
