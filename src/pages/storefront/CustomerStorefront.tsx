import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  History,
  Languages,
  LogOut,
  MapPin,
  Minus,
  Moon,
  Package,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sun,
  Tag,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { usePlatform } from '../../contexts/PlatformContext';
import { useToast } from '../../contexts/ToastContext';
import { Modal } from '../../components/common/Modal';
import { EmptyState } from '../../components/common/EmptyState';
import { BrandState } from '../../components/common/BrandState';
import { Banner, Order, Product } from '../../types/metjar';
import {
  addonGroupBounds,
  computeProductBranchPricing,
  isOfferCurrentlyValid,
  optionGroupBounds,
} from '../../services/pricingEngine';
import { ORDER_STATUS_LABELS, formatCurrency, formatDateTime, t } from '../../utils/i18n';
import { generateId } from '../../services/storageService';
import {
  ResolvedStorefront,
  fetchStorefrontBySlug,
} from '../../services/firestoreDataService';

interface CartLineItem {
  id: string;
  productId: string;
  productName: string;
  quantity: number;
  selectedOptionChoices: Record<string, string[]>;
  selectedAddonIds: Record<string, string[]>;
  unitEstimatedPrice: number;
  summaryText: string;
}

interface CustomerStorefrontProps {
  storeSlug: string;
  onExitStorefront: () => void;
}

export const CustomerStorefront: React.FC<CustomerStorefrontProps> = ({
  storeSlug,
  onExitStorefront,
}) => {
  const { language, toggleLanguage, theme, toggleTheme, isRtl } = useTheme();
  const { db, session, firebaseReady, signInCustomerGoogle, logout, placeCustomerOrder } = usePlatform();
  const { showToast } = useToast();

  const dbStore = db.stores.find((s) => s.slug === storeSlug);
  const dbOrg = dbStore ? db.organizations.find((o) => o.id === dbStore.orgId) : undefined;

  // Direct/shared link: resolve through the storeSlugs index when the
  // directory subscriptions have not (or cannot) supply this store, so
  // the slug link opens on its own instead of depending on listing every
  // active organization first.
  const [resolved, setResolved] = useState<ResolvedStorefront | null>(null);
  const [resolvingSlug, setResolvingSlug] = useState(false);
  useEffect(() => {
    if (!firebaseReady || (dbStore && dbOrg)) return;
    let cancelled = false;
    setResolvingSlug(true);
    fetchStorefrontBySlug(storeSlug)
      .then((result) => {
        if (!cancelled) setResolved(result);
      })
      .catch(() => {
        if (!cancelled) setResolved(null);
      })
      .finally(() => {
        if (!cancelled) setResolvingSlug(false);
      });
    return () => {
      cancelled = true;
    };
  }, [firebaseReady, storeSlug, dbStore, dbOrg]);

  const store = dbStore ?? resolved?.store;
  const org = dbOrg ?? resolved?.org;

  const branches = useMemo(() => {
    if (!org) return [];
    const fromDb = db.branches.filter((b) => b.orgId === org.id && b.status === 'open');
    if (fromDb.length > 0) return fromDb;
    return (resolved?.branches ?? []).filter((b) => b.status === 'open');
  }, [db.branches, org, resolved]);

  const [selectedBranchId, setSelectedBranchId] = useState<string>(branches[0]?.id ?? '');
  const activeBranch = branches.find((b) => b.id === selectedBranchId) ?? branches[0];

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeProductModal, setActiveProductModal] = useState<Product | null>(null);

  // Product modal selection state
  const [modalQty, setModalQty] = useState(1);
  const [modalOptions, setModalOptions] = useState<Record<string, string[]>>({});
  const [modalAddons, setModalAddons] = useState<Record<string, string[]>>({});

  // Cart & Checkout
  const [cart, setCart] = useState<CartLineItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [fulfillmentType, setFulfillmentType] = useState<'pickup' | 'delivery'>('pickup');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateId('idem'));

  // Order Tracking
  const [trackingOpen, setTrackingOpen] = useState(false);
  const [trackingQuery, setTrackingQuery] = useState('');
  const [lastPlacedOrder, setLastPlacedOrder] = useState<Order | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  useEffect(() => {
    if (session?.name && !customerName) {
      setCustomerName(session.name);
    }
  }, [session?.name, customerName]);

  const handleCustomerGoogleLogin = async () => {
    setAuthBusy(true);
    try {
      const res = await signInCustomerGoogle();
      if (res.session) {
        if (!customerName) setCustomerName(res.session.name);
        showToast(
          t(language, `مرحباً ${res.session.name}، يمكنك الآن إتمام طلبك ومتابعة طلباتك.`, `Welcome ${res.session.name}, you can now place and track orders.`),
          'success'
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t(language, 'تعذر تسجيل الدخول عبر Google.', 'Google sign-in failed.'), 'error');
    } finally {
      setAuthBusy(false);
    }
  };

  if (resolvingSlug && (!store || !org)) {
    return (
      <BrandState
        loading
        title={t(language, 'جاري فتح المتجر...', 'Opening store...')}
        description={t(
          language,
          'لحظة واحدة، نجهّز واجهة المتجر في منصة مِتجار.',
          'One moment while we prepare this storefront on METJAR.'
        )}
      />
    );
  }

  if (!store || !org || org.status !== 'active') {
    return (
      <BrandState
        tone="alert"
        icon={ShoppingBag}
        title={t(language, 'المتجر غير متاح حالياً', 'Storefront Unavailable')}
        description={t(
          language,
          'تأكد من صحة رابط المتجر أو حالة تفعيل المؤسسة، أو أعد المحاولة بعد لحظات.',
          'Please check the store URL or organization status, or retry in a moment.'
        )}
      >
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded-lg bg-[#C9A227] px-5 py-2.5 text-sm font-semibold text-[#171512] hover:bg-[#A67F1A]"
        >
          {t(language, 'إعادة المحاولة', 'Retry')}
        </button>
        <button
          type="button"
          onClick={onExitStorefront}
          className="rounded-lg border border-[#E8E0CF] dark:border-stone-700 px-5 py-2.5 text-sm font-semibold text-[#171512] dark:text-stone-100 hover:border-[#C9A227]"
        >
          {t(language, 'العودة إلى منصة مِتجار', 'Back to METJAR')}
        </button>
      </BrandState>
    );
  }

  const palette = store.palette;
  const dbCategories = db.categories.filter((c) => c.orgId === org.id && c.isVisible);
  const categories = (dbCategories.length > 0
    ? dbCategories
    : (resolved?.categories ?? []).filter((c) => c.isVisible)
  ).sort((a, b) => a.sortOrder - b.sortOrder);

  // Same resolved-fallback pattern as products: when the directory
  // subscriptions have not supplied this org's catalog slices, use the
  // slug-resolved snapshot so a shared link shows options/add-ons,
  // branch pricing and offers too.
  const dbOptionGroups = db.optionGroups.filter((g) => g.orgId === org.id);
  const optionGroups = dbOptionGroups.length > 0 ? dbOptionGroups : resolved?.optionGroups ?? [];
  const dbAddonGroups = db.addonGroups.filter((g) => g.orgId === org.id);
  const addonGroups = dbAddonGroups.length > 0 ? dbAddonGroups : resolved?.addonGroups ?? [];
  const dbBranchOverrides = db.branchOverrides.filter((o) => o.orgId === org.id);
  const branchOverrides =
    dbBranchOverrides.length > 0 ? dbBranchOverrides : resolved?.branchOverrides ?? [];
  const dbOffers = db.offers.filter((o) => o.orgId === org.id);
  const offers = dbOffers.length > 0 ? dbOffers : resolved?.offers ?? [];

  const activeBanners = db.banners.filter((b) => {
    if (b.orgId !== org.id || !b.isActive) return false;
    const now = new Date();
    if (b.startDate && new Date(b.startDate) > now) return false;
    if (b.endDate) {
      const end = new Date(b.endDate);
      if (b.endDate.length === 10) end.setHours(23, 59, 59, 999);
      if (now > end) return false;
    }
    return true;
  });

  const activeOffers = offers.filter((o) => isOfferCurrentlyValid(o, activeBranch?.id));

  // Products filtered strictly by selected branch availability!
  const dbProducts = db.products.filter((p) => p.orgId === org.id && p.isVisibleInStore);
  const visibleBranchProducts = (dbProducts.length > 0
    ? dbProducts
    : (resolved?.products ?? []).filter((p) => p.isVisibleInStore)
  )
    .map((product) => {
      const pricing = activeBranch
        ? computeProductBranchPricing({
            product,
            branchId: activeBranch.id,
            overrides: branchOverrides,
            offers,
          })
        : {
            effectiveBasePrice: product.basePrice,
            discountedPrice: product.basePrice,
            discountPerUnit: 0,
            appliedOffer: null,
            isAvailableInBranch: product.isAvailable,
          };
      return { product, pricing };
    })
    .filter(({ product, pricing }) => {
      // Rule §12: Never show products unavailable in the selected branch as available
      if (!pricing.isAvailableInBranch) return false;
      if (selectedCategoryId !== 'all' && product.categoryId !== selectedCategoryId) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          product.name.toLowerCase().includes(q) || product.description.toLowerCase().includes(q)
        );
      }
      return true;
    });

  const openProductDetail = (product: Product) => {
    setActiveProductModal(product);
    setModalQty(1);
    const initialOptions: Record<string, string[]> = {};
    for (const gid of product.optionGroupIds) {
      const grp = optionGroups.find((g) => g.id === gid);
      if (grp) {
        const { minSelect } = optionGroupBounds(grp);
        if (minSelect > 0) {
          initialOptions[gid] = grp.choices.slice(0, minSelect).map((c) => c.id);
        }
      }
    }
    setModalOptions(initialOptions);
    setModalAddons({});
  };

  const handleBannerClick = (banner: Banner) => {
    if (banner.targetType === 'category' && banner.targetId) {
      setSelectedCategoryId(banner.targetId);
    } else if (banner.targetType === 'branch' && banner.targetId) {
      if (branches.some((b) => b.id === banner.targetId)) {
        setSelectedBranchId(banner.targetId);
        setCart([]);
      }
    } else if (banner.targetType === 'product' && banner.targetId) {
      const found = visibleBranchProducts.find((item) => item.product.id === banner.targetId);
      if (found) openProductDetail(found.product);
    }
  };

  const handleAddToCart = () => {
    if (!activeProductModal || !activeBranch) return;
    const prod = activeProductModal;

    const linkedOptionGroups = optionGroups.filter((g) => prod.optionGroupIds.includes(g.id));
    const linkedAddonGroups = addonGroups.filter((g) => prod.addonGroupIds.includes(g.id));

    // A linked group missing from the loaded catalog must not be
    // silently skipped: the order engine would reject it anyway.
    if (
      linkedOptionGroups.length !== new Set(prod.optionGroupIds).size ||
      linkedAddonGroups.length !== new Set(prod.addonGroupIds).size
    ) {
      showToast(
        t(language, 'بعض خيارات هذا المنتج غير متاحة حالياً، أعد تحميل الصفحة.', 'Some options for this product are unavailable right now; please reload.'),
        'error'
      );
      return;
    }

    for (const grp of linkedOptionGroups) {
      const { minSelect, maxSelect } = optionGroupBounds(grp);
      const count = (modalOptions[grp.id] ?? []).length;
      if (count < minSelect || (maxSelect > 0 && count > maxSelect)) {
        showToast(
          t(
            language,
            `اختر من "${grp.name}" بين ${minSelect} و ${maxSelect > 0 ? maxSelect : '∞'}.`,
            `Select between ${minSelect} and ${maxSelect > 0 ? maxSelect : '∞'} from "${grp.name}".`
          ),
          'error'
        );
        return;
      }
    }
    for (const grp of linkedAddonGroups) {
      const { minSelect, maxSelect } = addonGroupBounds(grp);
      const count = (modalAddons[grp.id] ?? []).length;
      if (count < minSelect || (maxSelect > 0 && count > maxSelect)) {
        showToast(
          t(
            language,
            `اختر من "${grp.name}" بين ${minSelect} و ${maxSelect > 0 ? maxSelect : '∞'}.`,
            `Select between ${minSelect} and ${maxSelect > 0 ? maxSelect : '∞'} from "${grp.name}".`
          ),
          'error'
        );
        return;
      }
    }

    // Extras total is only an input to the pricing engine; the unit
    // price itself comes from computeProductBranchPricing so the cart
    // and the verified order apply the offer's discount scope the
    // same way (no duplicated manual price math here).
    let extrasTotal = 0;
    const summaryParts: string[] = [];
    for (const grp of linkedOptionGroups) {
      for (const choiceId of modalOptions[grp.id] ?? []) {
        const ch = grp.choices.find((c) => c.id === choiceId);
        if (ch) {
          extrasTotal += ch.priceDelta;
          summaryParts.push(`${grp.name}: ${ch.label}`);
        }
      }
    }
    for (const grp of linkedAddonGroups) {
      for (const itemId of modalAddons[grp.id] ?? []) {
        const it = grp.items.find((i) => i.id === itemId);
        if (it) {
          extrasTotal += it.price;
          summaryParts.push(`+ ${it.label}`);
        }
      }
    }

    const pricing = computeProductBranchPricing({
      product: prod,
      branchId: activeBranch.id,
      overrides: branchOverrides,
      offers,
      extrasTotal,
    });

    setCart((prev) => [
      ...prev,
      {
        id: generateId('ci'),
        productId: prod.id,
        productName: prod.name,
        quantity: modalQty,
        selectedOptionChoices: modalOptions,
        selectedAddonIds: modalAddons,
        unitEstimatedPrice: pricing.discountedPrice,
        summaryText: summaryParts.join(' · '),
      },
    ]);
    setActiveProductModal(null);
    setCartOpen(true);
    showToast(t(language, 'تمت إضافة المنتج للسلة.', 'Added to cart.'), 'success');
  };

  const cartSubtotalEstimate = cart.reduce(
    (sum, item) => sum + item.unitEstimatedPrice * item.quantity,
    0
  );
  const deliveryEstimate =
    activeBranch && fulfillmentType === 'delivery' && activeBranch.supportsDelivery
      ? activeBranch.deliveryFee
      : 0;

  const handleCheckout = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBranch) {
      showToast(t(language, 'لا يوجد فرع مفتوح حالياً.', 'No open branch available.'), 'error');
      return;
    }
    try {
      const order = placeCustomerOrder({
        orgId: org.id,
        storeSlug: store.slug,
        branchId: activeBranch.id,
        fulfillmentType,
        customerName,
        customerPhone,
        customerAddress,
        notes: orderNotes,
        paymentMethod: 'cash_on_delivery',
        idempotencyKey,
        cartItems: cart.map((c) => ({
          productId: c.productId,
          quantity: c.quantity,
          selectedOptionChoices: c.selectedOptionChoices,
          selectedAddonIds: c.selectedAddonIds,
        })),
      });
      setLastPlacedOrder(order);
      setCart([]);
      setCartOpen(false);
      setTrackingQuery(order.orderNumber);
      setTrackingOpen(true);
      setIdempotencyKey(generateId('idem'));
      showToast(
        t(language, `تم استلام طلبك رقم ${order.orderNumber} بنجاح.`, `Order ${order.orderNumber} placed.`),
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error', 'error');
    }
  };

  const myOrders = useMemo(() => {
    if (!session) return [];
    return db.orders.filter((o) => o.orgId === org.id && o.customerUid === session.userId);
  }, [db.orders, org.id, session]);

  const trackedOrder = useMemo(() => {
    const q = trackingQuery.trim().toLowerCase();
    if (!q) return lastPlacedOrder;
    return (
      db.orders.find(
        (o) =>
          o.orgId === org.id &&
          o.customerUid === session?.userId &&
          (o.orderNumber.toLowerCase() === q || o.customerPhone.toLowerCase() === q)
      ) ?? null
    );
  }, [db.orders, org.id, trackingQuery, lastPlacedOrder, session?.userId]);

  const BackIcon = isRtl ? ArrowRight : ArrowLeft;

  return (
    <div
      className="min-h-screen text-[#171512] dark:text-stone-100"
      style={{ backgroundColor: theme === 'dark' ? '#0C0A09' : palette.surface }}
    >
      {/* Top 3-Zone Storefront Header */}
      <header
        className="sticky top-0 z-30 text-white border-b border-white/10"
        style={{ backgroundColor: palette.primary }}
      >
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onExitStorefront}
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors shrink-0"
              title={t(language, 'العودة إلى منصة مِتجار', 'Back to METJAR')}
            >
              <BackIcon className="w-4 h-4" />
            </button>
            {store.logoDataUrl ? (
              <img
                src={store.logoDataUrl}
                alt={store.name}
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-lg object-contain bg-white p-0.5 shrink-0"
              />
            ) : (
              <div
                className="w-10 h-10 rounded-lg flex items-center justify-center font-bold text-base shrink-0"
                style={{ backgroundColor: palette.secondary }}
              >
                {store.name.slice(0, 1)}
              </div>
            )}
            <span className="text-base sm:text-lg font-bold truncate">{store.name}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTrackingOpen(true)}
              className="px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold whitespace-nowrap"
            >
              {t(language, 'تتبع الطلب', 'Track Order')}
            </button>
            <button
              type="button"
              onClick={toggleLanguage}
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20"
              aria-label="Language"
            >
              <Languages className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20"
              aria-label="Theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold whitespace-nowrap"
              style={{ backgroundColor: palette.accent, color: '#171512' }}
            >
              <ShoppingBag className="w-4 h-4" />
              <span className="tabular-nums">{cart.reduce((s, c) => s + c.quantity, 0)}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1280px] mx-auto px-4 sm:px-6 py-6 space-y-8">
        {/* Branch Selector & Search Bar */}
        <section className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-500">
              <MapPin className="w-4 h-4" style={{ color: palette.secondary }} />
              <span>{t(language, 'الفرع المختار:', 'Selected Branch:')}</span>
            </div>
            {branches.length === 0 ? (
              <span className="text-xs font-semibold text-amber-600">
                {t(language, 'لا توجد فروع مفتوحة حالياً', 'No open branches right now')}
              </span>
            ) : (
              <select
                value={activeBranch?.id ?? ''}
                onChange={(e) => {
                  setSelectedBranchId(e.target.value);
                  setCart([]);
                }}
                className="rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-xs sm:text-sm font-semibold"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} — {b.workingHours}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-stone-400 absolute top-1/2 -translate-y-1/2 start-3" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t(language, 'ابحث عن منتج...', 'Search products...')}
              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-[#FAF7F0] dark:bg-stone-950 ps-9 pe-3 py-2 text-sm"
            />
          </div>
        </section>

        {/* Active Banners */}
        {activeBanners.length > 0 && (
          <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {activeBanners.map((banner) => (
              <button
                key={banner.id}
                type="button"
                onClick={() => handleBannerClick(banner)}
                className="group relative rounded-2xl overflow-hidden border border-stone-200 dark:border-stone-800 text-start min-h-[160px] flex items-end"
                style={{ backgroundColor: palette.secondary }}
              >
                {banner.imageDataUrl && (
                  <img
                    src={banner.imageDataUrl}
                    alt={banner.title}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                )}
                <div className="relative z-10 w-full p-5 bg-gradient-to-t from-black/80 via-black/40 to-transparent text-white">
                  <h2 className="text-lg font-bold">{banner.title}</h2>
                  {banner.description && (
                    <p className="text-xs text-stone-200 mt-1">{banner.description}</p>
                  )}
                </div>
              </button>
            ))}
          </section>
        )}

        {/* Active Offers Strip */}
        {activeOffers.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-base font-bold flex items-center gap-2">
              <Tag className="w-4 h-4" style={{ color: palette.secondary }} />
              <span>{t(language, 'العروض المتاحة في هذا الفرع', 'Active Offers')}</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {activeOffers.map((offer) => (
                <div
                  key={offer.id}
                  className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4"
                >
                  <div className="font-bold text-sm">{offer.title}</div>
                  {offer.description && <p className="text-xs text-stone-500 mt-1">{offer.description}</p>}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Categories Filter */}
        {categories.length > 0 && (
          <section className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedCategoryId('all')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                selectedCategoryId === 'all'
                  ? 'text-white'
                  : 'bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800'
              }`}
              style={selectedCategoryId === 'all' ? { backgroundColor: palette.primary } : undefined}
            >
              {t(language, 'الكل', 'All')}
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategoryId(cat.id)}
                className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  selectedCategoryId === cat.id
                    ? 'text-white'
                    : 'bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800'
                }`}
                style={selectedCategoryId === cat.id ? { backgroundColor: palette.primary } : undefined}
              >
                {cat.name}
              </button>
            ))}
          </section>
        )}

        {/* Products Grid */}
        <section>
          {visibleBranchProducts.length === 0 ? (
            <EmptyState
              icon={Package}
              title={t(language, 'لا توجد منتجات متاحة للعرض حالياً', 'No available products in this branch')}
              description={t(
                language,
                'يبدأ كل متجر فارغاً حتى يضيف مدير المؤسسة المنتجات ويفعلها للفرع المختار.',
                'Products appear here once added by the organization manager and enabled for this branch.'
              )}
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {visibleBranchProducts.map(({ product, pricing }) => (
                <div
                  key={product.id}
                  onClick={() => openProductDetail(product)}
                  className="cursor-pointer rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 overflow-hidden hover:-translate-y-0.5 transition-transform flex flex-col"
                >
                  {product.imageDataUrl ? (
                    <img
                      src={product.imageDataUrl}
                      alt={product.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-52 object-cover bg-stone-100"
                    />
                  ) : (
                    <div className="w-full h-52 bg-stone-100 dark:bg-stone-800 flex items-center justify-center text-stone-400">
                      <Package className="w-10 h-10" />
                    </div>
                  )}
                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      {pricing.appliedOffer && (
                        <div className="text-[11px] font-semibold mb-1" style={{ color: palette.secondary }}>
                          {pricing.appliedOffer.title}
                        </div>
                      )}
                      <h3 className="text-base font-bold">{product.name}</h3>
                      {product.description && (
                        <p className="mt-1 text-xs text-stone-500 line-clamp-2">{product.description}</p>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-stone-100 dark:border-stone-800">
                      <div className="font-mono-num">
                        <span className="text-base font-bold" style={{ color: palette.primary }}>
                          {formatCurrency(pricing.discountedPrice, org.currency, language)}
                        </span>
                        {pricing.discountPerUnit > 0 && (
                          <span className="ms-2 text-xs text-stone-400 line-through">
                            {formatCurrency(pricing.effectiveBasePrice, org.currency, language)}
                          </span>
                        )}
                      </div>
                      <span
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white"
                        style={{ backgroundColor: palette.secondary }}
                      >
                        {t(language, 'اطلب الآن', 'Select')}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Product Detail & Options Modal */}
      <Modal
        isOpen={Boolean(activeProductModal)}
        onClose={() => setActiveProductModal(null)}
        title={activeProductModal?.name ?? ''}
        subtitle={activeProductModal?.description}
      >
        {activeProductModal && activeBranch && (
          <div className="space-y-5">
            {activeProductModal.imageDataUrl && (
              <img
                src={activeProductModal.imageDataUrl}
                alt={activeProductModal.name}
                referrerPolicy="no-referrer"
                className="w-full h-52 object-cover rounded-xl"
              />
            )}

            {/* Linked Option Groups: radio for single-choice
                (maxSelect === 1), checkboxes otherwise. */}
            {optionGroups
              .filter((g) => activeProductModal.optionGroupIds.includes(g.id))
              .map((grp) => {
                const { minSelect, maxSelect } = optionGroupBounds(grp);
                const chosen = modalOptions[grp.id] ?? [];
                const isSingleChoice = maxSelect === 1;
                return (
                  <div key={grp.id} className="space-y-2">
                    <div className="text-xs font-bold">
                      {grp.name} {minSelect > 0 ? '*' : ''}{' '}
                      <span className="font-normal text-stone-500">
                        ({t(language, `اختر ${minSelect}–${maxSelect > 0 ? maxSelect : '∞'}`, `Select ${minSelect}–${maxSelect > 0 ? maxSelect : '∞'}`)})
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {grp.choices.map((ch) => {
                        const checked = chosen.includes(ch.id);
                        return (
                          <label
                            key={ch.id}
                            className={`flex items-center justify-between p-2.5 rounded-lg border text-xs cursor-pointer ${
                              checked
                                ? 'border-[#C9A227] bg-[#C9A227]/5 font-semibold'
                                : 'border-stone-200 dark:border-stone-700'
                            }`}
                          >
                            <span className="flex items-center gap-2">
                              <input
                                type={isSingleChoice ? 'radio' : 'checkbox'}
                                name={`opt-${grp.id}`}
                                checked={checked}
                                onChange={() => {
                                  if (isSingleChoice) {
                                    setModalOptions({ ...modalOptions, [grp.id]: [ch.id] });
                                  } else if (checked) {
                                    setModalOptions({
                                      ...modalOptions,
                                      [grp.id]: chosen.filter((id) => id !== ch.id),
                                    });
                                  } else if (maxSelect > 0 && chosen.length >= maxSelect) {
                                    showToast(
                                      t(language, `تم الوصول للحد الأقصى (${maxSelect}) في "${grp.name}".`, `Maximum of ${maxSelect} reached in "${grp.name}".`),
                                      'info'
                                    );
                                  } else {
                                    setModalOptions({
                                      ...modalOptions,
                                      [grp.id]: [...chosen, ch.id],
                                    });
                                  }
                                }}
                              />
                              <span>{ch.label}</span>
                            </span>
                            <span className="font-mono-num text-stone-500">
                              {ch.priceDelta >= 0 ? '+' : ''}
                              {formatCurrency(ch.priceDelta, org.currency, language)}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

            {/* Linked Addon Groups */}
            {addonGroups
              .filter((g) => activeProductModal.addonGroupIds.includes(g.id))
              .map((grp) => {
                const { minSelect, maxSelect } = addonGroupBounds(grp);
                const chosen = modalAddons[grp.id] ?? [];
                return (
                  <div key={grp.id} className="space-y-2">
                    <div className="text-xs font-bold">
                      {grp.name} {minSelect > 0 ? '*' : ''}{' '}
                      <span className="font-normal text-stone-500">
                        ({t(language, `اختر ${minSelect}–${maxSelect > 0 ? maxSelect : '∞'}`, `Select ${minSelect}–${maxSelect > 0 ? maxSelect : '∞'}`)})
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {grp.items.map((it) => {
                        const checked = chosen.includes(it.id);
                        return (
                          <label
                            key={it.id}
                            className={`flex items-center justify-between p-2.5 rounded-lg border text-xs cursor-pointer ${
                              checked
                                ? 'border-[#C9A227] bg-[#C9A227]/10 font-semibold'
                                : 'border-stone-200 dark:border-stone-700'
                            }`}
                          >
                            <span className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {
                                  if (checked) {
                                    setModalAddons({
                                      ...modalAddons,
                                      [grp.id]: chosen.filter((id) => id !== it.id),
                                    });
                                  } else if (maxSelect > 0 && chosen.length >= maxSelect) {
                                    showToast(
                                      t(language, `تم الوصول للحد الأقصى (${maxSelect}) في "${grp.name}".`, `Maximum of ${maxSelect} reached in "${grp.name}".`),
                                      'info'
                                    );
                                  } else {
                                    setModalAddons({
                                      ...modalAddons,
                                      [grp.id]: [...chosen, it.id],
                                    });
                                  }
                                }}
                              />
                              <span>{it.label}</span>
                            </span>
                            <span className="font-mono-num text-stone-500">
                              +{formatCurrency(it.price, org.currency, language)}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

            <div className="flex items-center justify-between pt-3 border-t border-stone-200 dark:border-stone-800">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setModalQty(Math.max(1, modalQty - 1))}
                  className="p-2 rounded-lg border border-stone-200 dark:border-stone-700"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-8 text-center font-mono-num font-bold">{modalQty}</span>
                <button
                  type="button"
                  onClick={() => setModalQty(modalQty + 1)}
                  className="p-2 rounded-lg border border-stone-200 dark:border-stone-700"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={handleAddToCart}
                className="px-6 py-2.5 rounded-lg text-white text-sm font-semibold"
                style={{ backgroundColor: palette.primary }}
              >
                {t(language, 'إضافة إلى السلة', 'Add to Cart')}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Cart & Checkout Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50">
          <div className="w-full max-w-md bg-white dark:bg-stone-900 h-full flex flex-col shadow-2xl">
            <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between">
              <h2 className="text-base font-bold">{t(language, 'سلة المشتريات وإتمام الطلب', 'Cart & Checkout')}</h2>
              <button type="button" onClick={() => setCartOpen(false)} className="p-1.5 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {cart.length === 0 ? (
                <EmptyState
                  icon={ShoppingBag}
                  title={t(language, 'السلة فارغة', 'Cart is empty')}
                  description={t(language, 'أضف منتجات من المتجر للبدء.', 'Add products from the store to check out.')}
                />
              ) : (
                <>
                  <div className="space-y-3">
                    {cart.map((item) => (
                      <div key={item.id} className="rounded-xl border border-stone-200 dark:border-stone-800 p-3 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-bold text-sm">{item.quantity}× {item.productName}</div>
                          {item.summaryText && <div className="text-[11px] text-stone-500 mt-0.5">{item.summaryText}</div>}
                          <div className="text-xs font-mono-num font-semibold mt-1 text-[#8A6508] dark:text-[#C9A227]">
                            {formatCurrency(item.unitEstimatedPrice * item.quantity, org.currency, language)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCart(cart.filter((c) => c.id !== item.id))}
                          className="p-1 text-rose-500"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="pt-3 border-t border-stone-200 dark:border-stone-800">
                    {!session ? (
                      <div className="rounded-xl border border-[#C9A227]/30 bg-[#C9A227]/5 p-4 space-y-3">
                        <div className="flex items-start gap-2.5 text-xs">
                          <ShieldCheck className="w-4 h-4 text-[#8A6508] dark:text-[#C9A227] shrink-0 mt-0.5" />
                          <div>
                            <div className="font-bold text-[#171512] dark:text-white">
                              {t(language, 'سجّل الدخول بحساب Google لإتمام الطلب', 'Sign in with Google to Complete Order')}
                            </div>
                            <p className="text-stone-600 dark:text-stone-400 mt-1">
                              {t(
                                language,
                                'تصفح المتجر متاح للجميع، وإتمام الطلب ومتابعته يتطلب تسجيل الدخول بحساب Google فقط.',
                                'Browsing is open to guests. Placing and tracking orders requires Google Sign-In only.'
                              )}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={authBusy || !firebaseReady}
                          onClick={() => void handleCustomerGoogleLogin()}
                          className="w-full py-2.5 px-4 rounded-lg bg-[#C9A227] hover:bg-[#A67F1A] disabled:opacity-50 text-[#171512] text-xs font-semibold flex items-center justify-center gap-2"
                        >
                          <ShieldCheck className="w-4 h-4" />
                          <span>{t(language, 'تسجيل الدخول باستخدام Google', 'Continue with Google')}</span>
                        </button>
                        {!firebaseReady && (
                          <p className="text-[11px] text-amber-700 dark:text-amber-300">
                            {t(language, 'إعدادات Firebase غير مضبوطة في البيئة بعد.', 'Firebase environment config is pending.')}
                          </p>
                        )}
                      </div>
                    ) : (
                      <form id="checkout-form" onSubmit={handleCheckout} className="space-y-3">
                        <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                          <span className="flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-200 truncate">
                            <UserCheck className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{session.email}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => void logout()}
                            className="text-stone-500 hover:text-rose-600 shrink-0"
                            title={t(language, 'تسجيل الخروج', 'Sign Out')}
                          >
                            <LogOut className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="text-xs font-bold">{t(language, 'طريقة الاستلام', 'Fulfillment Method')}</div>
                        <div className="grid grid-cols-2 gap-2">
                          {activeBranch?.supportsPickup && (
                            <button
                              type="button"
                              onClick={() => setFulfillmentType('pickup')}
                              className={`py-2 px-3 rounded-lg border text-xs font-semibold ${
                                fulfillmentType === 'pickup'
                                  ? 'border-[#C9A227] bg-[#C9A227]/10 text-[#8A6508] dark:text-[#C9A227]'
                                  : 'border-stone-200 dark:border-stone-700'
                              }`}
                            >
                              {t(language, 'استلام من الفرع', 'Branch Pickup')}
                            </button>
                          )}
                          {activeBranch?.supportsDelivery && (
                            <button
                              type="button"
                              onClick={() => setFulfillmentType('delivery')}
                              className={`py-2 px-3 rounded-lg border text-xs font-semibold ${
                                fulfillmentType === 'delivery'
                                  ? 'border-[#C9A227] bg-[#C9A227]/10 text-[#8A6508] dark:text-[#C9A227]'
                                  : 'border-stone-200 dark:border-stone-700'
                              }`}
                            >
                              {t(language, 'توصيل للعنوان', 'Delivery')}
                            </button>
                          )}
                        </div>

                        <input
                          type="text"
                          required
                          placeholder={t(language, 'الاسم الكامل *', 'Full Name *')}
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
                        />
                        <input
                          type="tel"
                          required
                          placeholder={t(language, 'رقم الجوال *', 'Phone Number *')}
                          value={customerPhone}
                          onChange={(e) => setCustomerPhone(e.target.value)}
                          className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm font-mono-num"
                        />
                        {fulfillmentType === 'delivery' && (
                          <input
                            type="text"
                            required
                            placeholder={t(language, 'عنوان التوصيل بالتفصيل *', 'Delivery Address *')}
                            value={customerAddress}
                            onChange={(e) => setCustomerAddress(e.target.value)}
                            className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
                          />
                        )}
                        <input
                          type="text"
                          placeholder={t(language, 'ملاحظات على الطلب (اختياري)', 'Order Notes (optional)')}
                          value={orderNotes}
                          onChange={(e) => setOrderNotes(e.target.value)}
                          className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
                        />

                        <div className="rounded-lg bg-[#FAF7F0] dark:bg-stone-950 p-3 text-xs space-y-1">
                          <div className="flex justify-between">
                            <span>{t(language, 'المجموع الفرعي', 'Subtotal')}</span>
                            <span className="font-mono-num">{formatCurrency(cartSubtotalEstimate, org.currency, language)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span>{t(language, 'رسوم التوصيل', 'Delivery Fee')}</span>
                            <span className="font-mono-num">{formatCurrency(deliveryEstimate, org.currency, language)}</span>
                          </div>
                          <div className="flex justify-between font-bold text-sm pt-1 border-t border-stone-200 dark:border-stone-800">
                            <span>{t(language, 'الإجمالي المتوقع', 'Estimated Total')}</span>
                            <span className="font-mono-num">{formatCurrency(cartSubtotalEstimate + deliveryEstimate, org.currency, language)}</span>
                          </div>
                        </div>
                      </form>
                    )}
                  </div>
                </>
              )}
            </div>

            {cart.length > 0 && (
              <div className="p-4 border-t border-stone-200 dark:border-stone-800">
                {session ? (
                  <button
                    type="submit"
                    form="checkout-form"
                    className="w-full py-3 rounded-xl text-white text-sm font-bold"
                    style={{ backgroundColor: palette.primary }}
                  >
                    {t(language, 'إرسال الطلب (الدفع عند الاستلام)', 'Submit Order (Cash on Delivery)')}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={authBusy || !firebaseReady}
                    onClick={() => void handleCustomerGoogleLogin()}
                    className="w-full py-3 rounded-xl bg-[#C9A227] disabled:opacity-50 text-[#171512] text-sm font-bold flex items-center justify-center gap-2"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>{t(language, 'تسجيل الدخول عبر Google لإتمام الطلب', 'Sign in with Google to Order')}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Order Tracking & My Orders Modal */}
      <Modal
        isOpen={trackingOpen}
        onClose={() => setTrackingOpen(false)}
        title={t(language, 'متابعة الطلبات وسجل العميل', 'Order Tracking & My Orders')}
      >
        <div className="space-y-4">
          {!session ? (
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-[#FAF7F0] dark:bg-stone-950 p-4 space-y-3 text-center">
              <p className="text-xs text-stone-600 dark:text-stone-300">
                {t(
                  language,
                  'سجّل الدخول بحساب Google لعرض سجل طلباتك الخاصة ومتابعة حالتها.',
                  'Sign in with Google to view your personal order history and track active orders.'
                )}
              </p>
              <button
                type="button"
                disabled={authBusy || !firebaseReady}
                onClick={() => void handleCustomerGoogleLogin()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#C9A227] disabled:opacity-50 text-[#171512] text-xs font-semibold"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{t(language, 'الدخول عبر Google', 'Sign in with Google')}</span>
              </button>
            </div>
          ) : (
            <>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={trackingQuery}
                  onChange={(e) => setTrackingQuery(e.target.value)}
                  placeholder={t(language, 'أدخل رقم الطلب (MJ-1001) أو رقم الجوال', 'Enter order number or phone')}
                  className="flex-1 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm font-mono-num"
                />
              </div>

              {trackedOrder ? (
                <div className="rounded-xl border border-stone-200 dark:border-stone-800 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-num font-bold text-base">{trackedOrder.orderNumber}</span>
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#8A6508] dark:text-[#C9A227]">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      {ORDER_STATUS_LABELS[trackedOrder.status][language]}
                    </span>
                  </div>
                  <div className="text-xs text-stone-500">
                    {trackedOrder.branchName} · {formatCurrency(trackedOrder.grandTotal, org.currency, language)}
                  </div>
                  <div className="space-y-2 pt-2 border-t border-stone-100 dark:border-stone-800">
                    {trackedOrder.timeline.map((step, i) => (
                      <div key={i} className="text-xs flex justify-between gap-2">
                        <span className="font-semibold">{ORDER_STATUS_LABELS[step.status][language]}</span>
                        <span className="text-stone-400 tabular-nums">{formatDateTime(step.timestamp, language)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-stone-500">
                  {t(language, 'أدخل رقم الطلب أو اختر من سجل طلباتك أدناه.', 'Enter an order number or pick from your order history below.')}
                </p>
              )}

              <div className="pt-3 border-t border-stone-200 dark:border-stone-800 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#171512] dark:text-white">
                  <History className="w-4 h-4 text-[#8A6508] dark:text-[#C9A227]" />
                  <span>{t(language, 'سجل طلباتي في هذا المتجر', 'My Order History')}</span>
                </div>
                {myOrders.length === 0 ? (
                  <p className="text-xs text-stone-500">
                    {t(language, 'لا توجد طلبات مسجلة لحسابك في هذا المتجر بعد.', 'No orders placed by your account in this store yet.')}
                  </p>
                ) : (
                  <div className="space-y-2 max-h-52 overflow-y-auto">
                    {myOrders.map((ord) => (
                      <button
                        key={ord.id}
                        type="button"
                        onClick={() => setTrackingQuery(ord.orderNumber)}
                        className="w-full text-start p-3 rounded-lg border border-stone-200 dark:border-stone-800 hover:border-[#C9A227] flex items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <div className="font-mono-num font-bold">{ord.orderNumber}</div>
                          <div className="text-stone-500">{ord.branchName} · {formatDateTime(ord.createdAt, language)}</div>
                        </div>
                        <div className="text-end">
                          <div className="font-semibold text-[#8A6508] dark:text-[#C9A227]">{ORDER_STATUS_LABELS[ord.status][language]}</div>
                          <div className="font-mono-num font-bold">{formatCurrency(ord.grandTotal, org.currency, language)}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </Modal>
    </div>
  );
};
