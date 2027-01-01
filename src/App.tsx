import React, { useEffect, useState } from 'react';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { PlatformProvider, usePlatform } from './contexts/PlatformContext';
import { LandingAndAuthPage } from './pages/LandingAndAuthPage';
import { PlatformAdminDashboard } from './pages/platform/PlatformAdminDashboard';
import { OrgDashboard } from './pages/org/OrgDashboard';
import { CustomerStorefront } from './pages/storefront/CustomerStorefront';
import { BrandState } from './components/common/BrandState';
import { recordLocalError } from './services/growthFeatures';
import { applyFavicon, applySeo, PRIVATE_SEO, PUBLIC_SEO, storefrontSeo } from './services/seo';
import {
  appHomePath,
  extractStoreSlugFromPath,
  storefrontPath,
} from './utils/storefrontRouting';

const AppRouter: React.FC<{
  activeStoreSlug: string | null;
  setActiveStoreSlug: (slug: string | null) => void;
}> = ({ activeStoreSlug, setActiveStoreSlug }) => {
  const { session, authReady } = usePlatform();
  // A signed-in organization account whose organization data is missing
  // must still be able to reach the landing page and the sign-in gates
  // instead of being trapped on an error screen.
  const [showLanding, setShowLanding] = useState(false);

  useEffect(() => {
    setShowLanding(false);
  }, [session?.userId, session?.role, session?.orgId]);

  useEffect(() => {
    if (activeStoreSlug) {
      applySeo(storefrontSeo(activeStoreSlug));
      // The storefront owns the tab icon here: the organization's logo.
      return;
    }
    // Outside a storefront the tab icon is the platform mark again,
    // even if the storefront cleanup was somehow skipped.
    applyFavicon(null);
    const privateDashboard =
      session?.role === 'platform_admin' ||
      ((session?.role === 'organization_manager' || session?.role === 'employee') && !showLanding);
    applySeo(privateDashboard ? PRIVATE_SEO : PUBLIC_SEO);
  }, [activeStoreSlug, session?.role, showLanding]);

  // A session check that never settles (e.g. Firestore unreachable) must
  // not spin forever: after a grace period, say so and offer a retry.
  const [authTimedOut, setAuthTimedOut] = useState(false);
  useEffect(() => {
    if (authReady) {
      setAuthTimedOut(false);
      return;
    }
    const timer = window.setTimeout(() => setAuthTimedOut(true), 12000);
    return () => window.clearTimeout(timer);
  }, [authReady]);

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

  // Public storefront first: a guest must see the store even if the
  // auth check is slow, stalled (blocked IndexedDB persistence in a
  // private window), or failed. Store data subscriptions and slug
  // resolution do not depend on a session; if a session arrives later
  // it simply enriches the same page (cart account, order tracking).
  if (activeStoreSlug) {
    return <CustomerStorefront storeSlug={activeStoreSlug} onExitStorefront={exitStorefront} />;
  }

  if (!authReady) {
    if (authTimedOut) {
      return (
        <BrandState
          tone="alert"
          title="تأخر التحقق من جلسة المصادقة"
          description="لم يكتمل التحقق من جلستك خلال المهلة المتوقعة. تحقق من اتصالك ثم أعد المحاولة."
        >
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="w-full rounded-lg bg-[#C9A227] px-4 py-2.5 text-sm font-bold text-[#171512] transition hover:bg-[#A67F1A]"
          >
            إعادة المحاولة
          </button>
        </BrandState>
      );
    }
    return (
      <BrandState
        loading
        title="جاري التحقق من جلسة المصادقة..."
        description="لحظة واحدة، نجهّز لوحتك في موقعي الإلكتروني."
      />
    );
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

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { failed: boolean; message: string | null }
> {
  state = { failed: false, message: null as string | null };
  static getDerivedStateFromError(error: unknown) {
    // Surface the actual error (message only, no user data) in small
    // print so a screenshot from an affected browser identifies the
    // cause instead of a generic failure.
    return {
      failed: true,
      message: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    };
  }
  componentDidCatch(error: unknown) {
    console.error('[METJAR] Render failure:', error);
    recordLocalError(error instanceof Error ? `${error.name}: ${error.message}` : String(error));
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <BrandState
        tone="alert"
        title="حدث خطأ غير متوقع"
        description="تعذر عرض الصفحة. أعد التحميل، وإن تكرر الخطأ جرّب متصفحاً آخر أو عطّل حجب التخزين لهذا الموقع."
      >
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="w-full rounded-lg bg-[#C9A227] px-4 py-2.5 text-sm font-bold text-[#171512] transition hover:bg-[#A67F1A]"
        >
          إعادة التحميل
        </button>
        {this.state.message && (
          <p dir="ltr" className="break-words text-center font-mono text-[11px] leading-relaxed text-[#6B6252]">
            {this.state.message}
          </p>
        )}
      </BrandState>
    );
  }
}

export default function App() {
  const [activeStoreSlug, setActiveStoreSlug] = useState<string | null>(() =>
    extractStoreSlugFromPath(window.location.pathname)
  );
  return (
    <AppErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <PlatformProvider storefrontSlug={activeStoreSlug}>
            <AppRouter
              activeStoreSlug={activeStoreSlug}
              setActiveStoreSlug={setActiveStoreSlug}
            />
          </PlatformProvider>
        </ToastProvider>
      </ThemeProvider>
    </AppErrorBoundary>
  );
}
