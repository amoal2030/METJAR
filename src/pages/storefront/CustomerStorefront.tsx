import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Barcode,
  CakeSlice,
  Check,
  CheckCircle2,
  History,
  Languages,
  LogOut,
  MapPin,
  MessageCircle,
  Minus,
  Moon,
  Package,
  Plus,
  Search,
  ShieldCheck,
  Clock,
  Phone,
  Sparkles,
  Truck,
  User,
  UtensilsCrossed,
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
import { primaryBranchId } from '../../services/branchAvailability';
import {
  couponUses, decodePosSettings, evaluateCoupon, findCouponByHash,
  hashCouponCode, loyaltyNoteSuffix, pointsForAmount, type PosCoupon,
} from '../../services/posPhase3';
import { subscriptionState } from '../../services/subscription';
import { carPickupNoteSuffix } from '../../services/carPickup';
import { electronicCheckoutAvailable, paymentServerEnabled, serverCheckoutAvailable, type TestPaymentOutcome } from '../../services/paymentGateway';
import { createServerPayment, initMoyasarIntentForm, verifyServerPayment, type ServerPaymentIntent } from '../../services/paymentServerClient';
import { ORDER_STATUS_LABELS, formatCurrency, formatDateTime, t } from '../../utils/i18n';
import { generateId } from '../../services/storageService';
import { storePaletteVars } from '../../utils/storePalette';
import {
  TEMPLATE_FONT_LABELS,
  isValidTemplateCustomConfig,
  effectiveDesign,
  designSectionOrder,
  designSectionVisible,
  templateLayoutOf,
} from '../../services/storeTemplates';
import {
  ResolvedStorefront,
  fetchStorefrontBySlug,
  subscribeCustomerOrders,
} from '../../services/firestoreDataService';
import {
  branchSupportsAnyFulfillment,
  computeSelectedExtras,
  filterProductsByVisibleCategories,
  isLiveCatalogLoaded,
  pickCatalogSlice,
  resolveFulfillmentType,
  shouldResetCustomerState,
  toggleSingleChoiceOption,
  addCartLine,
} from '../../services/storefrontLogic';
import { checkoutEligibility } from '../../services/checkoutGuard';
import { checkSaudiPhone, readRecentlyViewed, recordRecentlyViewed } from '../../services/purchaseUx';
import {
  bannerAppliesToBranch,
  productBarcode,
  resolveBusinessType,
  stripBarcodeMarker,
} from '../../services/businessTypes';
import { mapFirebaseErrorToArabic } from '../../services/firebaseErrors';
import {
  decodeSiteContent,
  optionalSectionEnabled,
  siteLabels,
  siteSectionVisible,
} from '../../services/siteContent';
import { isStorefrontHelpPath, storefrontHelpPath, storefrontPath } from '../../utils/storefrontRouting';
import { SiteSections } from './SiteSections';
import { RestaurantExtras } from './RestaurantExtras';
import {
  allergenLabel, catalogAllergens, isFoodBusiness, productAllergens,
  productWithoutAllergens, stripAllergenMarker, whatsappNumberForPhone,
} from '../../services/restaurantPlan';
import { HelpCenterSection } from '../../components/help/HelpCenter';
import { mergeDoctors } from '../../services/doctorCatalog';
import {
  areasForBranch, deliveryAreaError, isOutOfStock, productStock, productUnit,
  searchSuggestions, smartSearchMatch, stripGroceryMarkers, unitLabel, unitPerLabel,
} from '../../services/groceryPos';
import { safeMailtoHref, safeTelHref } from '../../utils/safeLinks';
import QRCode from 'qrcode';
import {
  detectReadyTransitions, loadReadyAlertPreference, loyaltyCardModel,
  readyAlertTextAr, saveReadyAlertPreference,
} from '../../services/customerReadyAlert';
import { playReadyChime } from '../../utils/soundAlert';
import type { OrderStatus } from '../../types/metjar';
import { applyFavicon, applySeo, storefrontSeo } from '../../services/seo';
import { PrivacyTerms, ReviewPrompt, WaiterCallButton } from '../../components/growth/GrowthPanels';
import {
  clearAbandonedCart, heroPicks, loadAbandonedCart, saveAbandonedCart, tableFromSearch,
} from '../../services/growthFeatures';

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
  const { db, session, firebaseReady, liveCatalogLoaded, signInCustomerGoogle, resendVerificationEmail, logout, placeCustomerOrder } = usePlatform();
  const { showToast } = useToast();

  const dbStore = db.stores.find((s) => s.slug === storeSlug);
  const dbOrg = dbStore ? db.organizations.find((o) => o.id === dbStore.orgId) : undefined;

  // Direct/shared link: resolve through the storeSlugs index when the
  // directory subscriptions have not (or cannot) supply this store, so
  // the slug link opens on its own instead of depending on listing every
  // active organization first.
  const [resolved, setResolved] = useState<ResolvedStorefront | null>(null);
  // Start in the resolving state on a cold guest load so the first
  // paint is the branded loading card, not a flash of "unavailable".
  const [resolvingSlug, setResolvingSlug] = useState(
    () => firebaseReady && !(dbStore && dbOrg)
  );
  const [resolveFailed, setResolveFailed] = useState(false);
  const [resolveAttempt, setResolveAttempt] = useState(0);
  useEffect(() => {
    // Fetch this store's catalog exactly once per slug. Guests no
    // longer subscribe to every organization's catalog in
    // PlatformContext (that burned the daily read quota), and a cached
    // store/org must not skip the fresh fetch or prices go stale.
    if (!firebaseReady) return;
    let cancelled = false;
    setResolvingSlug(true);
    // Public store data must not hang forever on a stalled Firestore
    // read: bound it, then show an honest error with a retry instead
    // of an endless loading/blank page.
    const timeout = new Promise<never>((_, reject) =>
      window.setTimeout(() => reject(new Error('storefront-resolve-timeout')), 10000)
    );
    Promise.race([fetchStorefrontBySlug(storeSlug), timeout])
      .then((result) => {
        if (cancelled) return;
        setResolved(result);
        setResolveFailed(false);
      })
      .catch(() => {
        if (cancelled) return;
        setResolved(null);
        setResolveFailed(true);
      })
      .finally(() => {
        if (!cancelled) setResolvingSlug(false);
      });
    return () => {
      cancelled = true;
    };
  }, [firebaseReady, storeSlug, resolveAttempt]);

  const store = dbStore ?? resolved?.store;
  const org = dbOrg ?? resolved?.org;
  // Business-type profile drives terminology and sections: a buffet has
  // no barcode, a grocery/pharmacy does, a bakery takes custom orders,
  // and a hospital books appointments instead of selling products.
  const profile = resolveBusinessType(org?.businessType);

  // Browser-tab icon is the organization's own logo on its storefront
  // (store, branch and store-help pages all render here), not the
  // platform mark (محمد 2026-12-29). No saved logo keeps the platform
  // mark, and leaving the storefront restores it so it never leaks
  // onto the landing page or dashboards.
  const storeLogoDataUrl = store?.logoDataUrl ?? null;
  useEffect(() => {
    applyFavicon(storeLogoDataUrl);
    return () => applyFavicon(null);
  }, [storeSlug, storeLogoDataUrl]);

  // Per-store share preview: once the store resolves, og:/twitter:
  // tags carry its own name, description and (https) logo.
  const storeName = store?.name ?? null;
  const storeDescription = store?.description ?? null;
  useEffect(() => {
    if (!storeName) return;
    applySeo(storefrontSeo(storeSlug, {
      name: storeName, description: storeDescription, logoUrl: storeLogoDataUrl,
    }));
  }, [storeSlug, storeName, storeDescription, storeLogoDataUrl]);

  const branches = useMemo(() => {
    if (!org) return [];
    // Live-loaded flag, not length: once the branches subscription
    // has delivered, an empty open list means every branch is closed
    // or deleted — the resolved snapshot must not resurrect one.
    const liveOpen = db.branches.filter((b) => b.orgId === org.id && b.status === 'open');
    const resolvedOpen = resolved
      ? resolved.branches.filter((b) => b.status === 'open')
      : undefined;
    return pickCatalogSlice(
      isLiveCatalogLoaded(liveCatalogLoaded, org.id, 'branches'),
      liveOpen,
      resolvedOpen
    );
  }, [db.branches, org, resolved, liveCatalogLoaded]);

  const [selectedBranchId, setSelectedBranchId] = useState<string>(branches[0]?.id ?? '');
  // Menu QR for one branch opens ?branch=<id> (محمد 2026-12-27).
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('branch');
    if (wanted && branches.some((b) => b.id === wanted) && selectedBranchId !== wanted) {
      setSelectedBranchId(wanted);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branches.map((b) => b.id).join(',')]);
  const activeBranch = branches.find((b) => b.id === selectedBranchId) ?? branches[0];

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [excludedAllergens, setExcludedAllergens] = useState<string[]>([]);
  const [highlightedOfferId, setHighlightedOfferId] = useState<string | null>(null);
  const [activeProductModal, setActiveProductModal] = useState<Product | null>(null);

  // Product modal selection state
  const [modalQty, setModalQty] = useState(1);
  const [modalOptions, setModalOptions] = useState<Record<string, string[]>>({});
  const [modalAddons, setModalAddons] = useState<Record<string, string[]>>({});

  // Cart & Checkout
  const [cart, setCart] = useState<CartLineItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [fulfillmentType, setFulfillmentType] = useState<'pickup' | 'delivery'>('pickup');
  // Car pickup (طلبات السيارة): pickup, but staff bring it to the car.
  const [carPickup, setCarPickup] = useState(false);
  const [carDetails, setCarDetails] = useState('');
  const [carPlate, setCarPlate] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  // Coupon (POS phase 3): code checked against its stored hash;
  // the discount rides extraDiscount into the verified order.
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ coupon: PosCoupon; discount: number } | null>(null);
  const [deliveryAreaName, setDeliveryAreaName] = useState('');
  const [payChoice, setPayChoice] = useState<'cod' | 'electronic'>('cod');
  const [testOutcome, setTestOutcome] = useState<TestPaymentOutcome>('paid_test');
  const [serverIntent, setServerIntent] = useState<ServerPaymentIntent | null>(null);
  const moyasarFormRef = useRef<HTMLDivElement | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateId('idem'));

  // Order Tracking
  const [trackingOpen, setTrackingOpen] = useState(false);
  const [trackingQuery, setTrackingQuery] = useState('');
  const [lastPlacedOrder, setLastPlacedOrder] = useState<Order | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  // Bakery custom-order and hospital appointment forms. Both only open
  // the branch's WhatsApp (or a call) with a prepared message — nothing
  // is saved as an order/booking in the platform. Declared with the
  // other hooks, above the early returns (React #310).
  const [customOrder, setCustomOrder] = useState({
    occasion: '',
    cakeText: '',
    date: '',
    name: '',
    phone: '',
  });
  // The customer's own orders, live from Firestore (rules only allow
  // listing orders whose customerUid is the signed-in user), so
  // tracking survives refresh and reflects manager status changes.
  const [ownOrders, setOwnOrders] = useState<Order[]>([]);
  useEffect(() => {
    if (!firebaseReady || !org || !session) {
      setOwnOrders([]);
      return;
    }
    try {
      return subscribeCustomerOrders(org.id, session.userId, setOwnOrders, (error) =>
        console.error('[METJAR] Customer orders subscription error:', error.message)
      );
    } catch (error) {
      console.error('[METJAR] Customer orders subscription failed:', error);
      return undefined;
    }
  }, [firebaseReady, org?.id, session?.userId]);

  // Moyasar callback: never trust the redirect alone. The server
  // fetches the payment with the organization's secret key and only
  // then marks the order paid/failed.
  useEffect(() => {
    if (!paymentServerEnabled() || !org || !session) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('payment_return') !== '1') return;
    const paymentId = params.get('id') ?? '';
    const orgId = params.get('orgId') ?? org.id;
    if (!paymentId || orgId !== org.id) return;
    let cancelled = false;
    void verifyServerPayment(org.id, paymentId)
      .then((result) => {
        if (cancelled) return;
        setTrackingQuery(result.orderNumber);
        setTrackingOpen(true);
        showToast(
          result.paymentStatus === 'paid_verified'
            ? t(language, `تم تأكيد دفع طلبك ${result.orderNumber} بنجاح.`, `Payment confirmed for order ${result.orderNumber}.`)
            : t(language, `حالة دفع طلبك ${result.orderNumber}: لم يكتمل الدفع بعد.`, `Payment for order ${result.orderNumber} is not complete yet.`),
          result.paymentStatus === 'paid_verified' ? 'success' : 'error'
        );
        const clean = new URL(window.location.href);
        ['payment_return', 'orgId', 'orderId', 'id', 'status', 'message'].forEach((key) => clean.searchParams.delete(key));
        window.history.replaceState({}, '', clean.toString());
      })
      .catch((err) => {
        if (!cancelled) showToast(err instanceof Error ? err.message : 'تعذر التحقق من الدفع.', 'error');
      });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [org?.id, session?.userId]);

  useEffect(() => {
    if (!serverIntent || !moyasarFormRef.current || !store) return;
    let cancelled = false;
    void initMoyasarIntentForm({
      element: moyasarFormRef.current,
      intent: serverIntent,
      description: `طلب موقعي الإلكتروني ${serverIntent.orderNumber} — ${store.name}`,
      language,
    }).catch((err) => {
      if (!cancelled) setCheckoutError(err instanceof Error ? err.message : 'تعذر تحميل نموذج دفع ميسر.');
    });
    return () => { cancelled = true; };
  }, [serverIntent, store?.name, language]);

  useEffect(() => {
    if (session?.name && !customerName) {
      setCustomerName(session.name);
    }
  }, [session?.name, customerName]);

  // Hooks must run unconditionally on every render, including the
  // loading/unavailable early returns below: a cold guest first
  // renders the loading card, then the loaded store, and any hook
  // placed after those returns changes the hook count between
  // renders (React error #310). Keep these memos above the returns
  // and guard the not-yet-resolved org.
  const myOrders = useMemo(() => {
    if (!session || !org) return [];
    const merged = new Map<string, Order>();
    for (const order of [...ownOrders, ...db.orders]) {
      if (order.orgId === org.id && order.customerUid === session.userId) {
        merged.set(order.id, order);
      }
    }
    return [...merged.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [ownOrders, db.orders, org, session]);

  const trackedOrder = useMemo(() => {
    const q = trackingQuery.trim().toLowerCase();
    if (!q) {
      // Prefer the live Firestore copy so status changes show here.
      // lastPlacedOrder is only ever shown to the account that placed
      // it, never to a later account on the same page.
      const ownLast =
        session && lastPlacedOrder?.customerUid === session.userId ? lastPlacedOrder : null;
      return myOrders.find((o) => o.id === ownLast?.id) ?? ownLast;
    }
    return (
      myOrders.find(
        (o) => o.orderNumber.toLowerCase() === q || o.customerPhone.toLowerCase() === q
      ) ?? null
    );
  }, [myOrders, trackingQuery, lastPlacedOrder, session]);

  // «طلبك جاهز» pager alert + digital loyalty card (hooks above the
  // early returns, React #310). Rings once when a live order turns
  // ready/out-for-delivery while this page is open; never on load.
  const [readyAlertOn, setReadyAlertOn] = useState<boolean>(() => loadReadyAlertPreference());
  const [readyBanner, setReadyBanner] = useState<Order | null>(null);
  const prevOrderStatusesRef = useRef<Map<string, OrderStatus> | null>(null);
  useEffect(() => {
    const readyIds = detectReadyTransitions(prevOrderStatusesRef.current, myOrders);
    prevOrderStatusesRef.current = new Map(myOrders.map((o) => [o.id, o.status]));
    if (!readyAlertOn || readyIds.length === 0) return;
    const order = myOrders.find((o) => o.id === readyIds[0]);
    if (!order) return;
    setReadyBanner(order);
    playReadyChime();
    try { navigator.vibrate?.([200, 100, 200]); } catch { /* unsupported */ }
    const text = readyAlertTextAr(order);
    showToast(text, 'success');
    try {
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(t(language, 'طلبك جاهز 🔔', 'Your order is ready 🔔'), { body: text });
      }
    } catch { /* notifications are best-effort */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myOrders, readyAlertOn]);
  const toggleReadyAlert = async () => {
    const next = !readyAlertOn;
    setReadyAlertOn(next);
    saveReadyAlertPreference(next);
    if (next) {
      playReadyChime(); // the tap unlocks audio for the real ring
      try {
        if ('Notification' in window && Notification.permission === 'default') {
          await Notification.requestPermission();
        }
      } catch { /* in-page banner + sound still work */ }
    }
  };
  const loyaltyCard = useMemo(
    () => (store ? loyaltyCardModel(myOrders, decodePosSettings(store.palette.posJson)) : null),
    [myOrders, store]
  );
  const [loyaltyQr, setLoyaltyQr] = useState('');
  useEffect(() => {
    if (!loyaltyCard) { setLoyaltyQr(''); return; }
    let cancelled = false;
    QRCode.toDataURL(loyaltyCard.qrPayload, { width: 220, margin: 1 })
      .then((url) => { if (!cancelled) setLoyaltyQr(url); })
      .catch(() => { if (!cancelled) setLoyaltyQr(''); });
    return () => { cancelled = true; };
  }, [loyaltyCard?.qrPayload]);

  // Abandoned cart recovery: the cart survives leaving the page on
  // this device; a banner offers to restore it (growth features).
  const [savedCart, setSavedCart] = useState(() => loadAbandonedCart(storeSlug));
  const [heroPickId, setHeroPickId] = useState('');
  useEffect(() => {
    if (cart.length > 0) {
      saveAbandonedCart(storeSlug, cart, cart.reduce((sum, c) => sum + c.unitEstimatedPrice * c.quantity, 0));
    }
  }, [cart, storeSlug]);

  // Account switch / sign-out must not leak the previous account's
  // cart, last order, or personal checkout data into the next one.
  // A guest's first sign-in keeps the cart (that is how checkout is
  // reached), so only a previously signed-in identity triggers this.
  const previousUserIdRef = useRef<string | null>(session?.userId ?? null);
  useEffect(() => {
    const previousUserId = previousUserIdRef.current;
    const nextUserId = session?.userId ?? null;
    previousUserIdRef.current = nextUserId;
    if (!shouldResetCustomerState(previousUserId, nextUserId)) return;
    setCart([]);
    setLastPlacedOrder(null);
    setTrackingQuery('');
    setTrackingOpen(false);
    setCustomerName('');
    setCustomerPhone('');
    setCustomerAddress('');
    setOrderNotes('');
    setCheckoutError('');
    setIdempotencyKey(generateId('idem'));
  }, [session?.userId]);

  // Fulfillment follows the branch: delivery-only / pickup-only
  // branches force the matching method, including after a branch
  // switch or when the branch data first loads.
  useEffect(() => {
    if (!activeBranch) return;
    setFulfillmentType((current) => resolveFulfillmentType(activeBranch, current));
  }, [activeBranch?.id, activeBranch?.supportsPickup, activeBranch?.supportsDelivery]);

  // Catalog slices: a live-loaded slice (even empty) is the truth;
  // before live delivery the slug-resolved snapshot is used. Length
  // never decides, so deleting everything cannot resurrect the
  // resolved snapshot. Computed above the early returns (guarded for
  // a not-yet-resolved org) so effects below can rely on them.
  const pickSlice = <T,>(
    slice: Parameters<typeof isLiveCatalogLoaded>[2],
    liveItems: T[],
    resolvedItems: T[] | undefined
  ): T[] =>
    pickCatalogSlice(
      isLiveCatalogLoaded(liveCatalogLoaded, org?.id, slice),
      liveItems,
      resolved ? resolvedItems : undefined
    );

  const categories = org
    ? [...pickSlice(
        'categories',
        db.categories.filter((c) => c.orgId === org.id),
        resolved?.categories
      )]
        .filter((c) => c.isVisible)
        .sort((a, b) => a.sortOrder - b.sortOrder)
    : [];
  const optionGroups = org
    ? pickSlice('optionGroups', db.optionGroups.filter((g) => g.orgId === org.id), resolved?.optionGroups)
    : [];
  const addonGroups = org
    ? pickSlice('addonGroups', db.addonGroups.filter((g) => g.orgId === org.id), resolved?.addonGroups)
    : [];
  const branchOverrides = org
    ? pickSlice(
        'branchOverrides',
        db.branchOverrides.filter((o) => o.orgId === org.id),
        resolved?.branchOverrides
      )
    : [];
  const offers = org
    ? pickSlice('offers', db.offers.filter((o) => o.orgId === org.id), resolved?.offers)
    : [];
  const banners = org
    ? pickSlice('banners', db.banners.filter((b) => b.orgId === org.id), resolved?.banners)
    : [];
  const activeBanners = org
    ? banners.filter((b) => {
        if (b.orgId !== org.id || !b.isActive) return false;
        // Branch-scoped announcements only show at their own branch;
        // unscoped ones apply to every branch.
        if (!bannerAppliesToBranch(b, activeBranch?.id)) return false;
        const now = new Date();
        if (b.startDate && new Date(b.startDate) > now) return false;
        if (b.endDate) {
          const end = new Date(b.endDate);
          if (b.endDate.length === 10) end.setHours(23, 59, 59, 999);
          if (now > end) return false;
        }
        return true;
      })
    : [];
  const activeOffers = offers.filter((o) => isOfferCurrentlyValid(o, activeBranch?.id));

  // Products of hidden/deleted categories never show, in any section.
  const visibleCategoryIds = new Set(categories.map((c) => c.id));
  const catalogProducts = org
    ? pickSlice('products', db.products.filter((p) => p.orgId === org.id), resolved?.products).filter(
        (p) => p.isVisibleInStore
      )
    : [];
  // Only enforce the category filter once category data is actually
  // known (live-delivered, slug-resolved, or non-empty cache);
  // otherwise a products-first delivery would flash an empty menu.
  const categoriesKnown =
    isLiveCatalogLoaded(liveCatalogLoaded, org?.id, 'categories') ||
    Boolean(resolved) ||
    categories.length > 0;
  const visibleCatalogProducts = categoriesKnown
    ? filterProductsByVisibleCategories(catalogProducts, visibleCategoryIds)
    : catalogProducts;

  // If the selected category was hidden/deleted, fall back to "all"
  // instead of stranding the customer on an empty filtered menu.
  useEffect(() => {
    if (
      selectedCategoryId !== 'all' &&
      org &&
      (isLiveCatalogLoaded(liveCatalogLoaded, org.id, 'categories') || resolved) &&
      !categories.some((c) => c.id === selectedCategoryId)
    ) {
      setSelectedCategoryId('all');
    }
    // categories identity changes per render; key on its ids instead.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCategoryId, org?.id, liveCatalogLoaded, resolved, categories.map((c) => c.id).join(',')]);

  // Products filtered strictly by selected branch availability!
  const allBranchProducts = visibleCatalogProducts
    .map((product) => {
      const pricing = activeBranch
        ? computeProductBranchPricing({
            product,
            branchId: activeBranch.id,
            branchIsPrimary: primaryBranchId(branches) === activeBranch.id,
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
    .filter(({ pricing }) => pricing.isAvailableInBranch);

  const visibleBranchProducts = allBranchProducts.filter(({ product }) => {
    if (!productWithoutAllergens(product.description, excludedAllergens)) return false;
    if (selectedCategoryId !== 'all' && product.categoryId !== selectedCategoryId) return false;
    if (searchQuery.trim()) {
      // Smart Arabic search: hamza/taa forms and small typos match,
      // barcode too for grocery/pharmacy shelves.
      return smartSearchMatch(
        searchQuery,
        `${product.name} ${stripGroceryMarkers(stripGroceryMarkers(stripAllergenMarker(stripBarcodeMarker(product.description))))}`,
        profile.barcode ? productBarcode(product.description) : ''
      );
    }
    return true;
  });

  const featuredProducts = [...allBranchProducts]
    .sort((a, b) => b.pricing.discountPerUnit - a.pricing.discountPerUnit)
    .slice(0, 6);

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
          'لحظة واحدة، نجهّز واجهة المتجر في موقعي الإلكتروني.',
          'One moment while we prepare this storefront on موقعي الإلكتروني.'
        )}
      />
    );
  }

  if (!store || !org || org.status !== 'active') {
    return (
      <BrandState
        tone="alert"
        icon={ShoppingBag}
        title={
          resolveFailed
            ? t(language, 'تعذر تحميل المتجر', 'Could not load the store')
            : t(language, 'المتجر غير متاح حالياً', 'Storefront Unavailable')
        }
        description={
          resolveFailed
            ? t(
                language,
                'لم نتمكن من جلب بيانات المتجر. تحقق من اتصالك ثم أعد المحاولة.',
                'We could not fetch the store data. Check your connection and retry.'
              )
            : t(
                language,
                'تأكد من صحة رابط المتجر أو حالة تفعيل المؤسسة، أو أعد المحاولة بعد لحظات.',
                'Please check the store URL or organization status, or retry in a moment.'
              )
        }
      >
        <button
          type="button"
          onClick={() => (resolveFailed ? setResolveAttempt((n) => n + 1) : window.location.reload())}
          className="rounded-lg bg-store-accent px-5 py-2.5 text-sm font-semibold text-store-on-accent hover:bg-store-accent-ink"
        >
          {t(language, 'إعادة المحاولة', 'Retry')}
        </button>
        <button
          type="button"
          onClick={onExitStorefront}
          className="rounded-lg border border-store-accent/20 dark:border-stone-700 px-5 py-2.5 text-sm font-semibold text-store-primary dark:text-stone-100 hover:border-store-accent"
        >
          {t(language, 'العودة إلى موقعي الإلكتروني', 'Back to موقعي الإلكتروني')}
        </button>
      </BrandState>
    );
  }

  // Switching branch clears the cart (prices/availability are per
  // branch) and re-resolves pickup/delivery for the new branch.
  const switchBranch = (branchId: string) => {
    const nextBranch = branches.find((b) => b.id === branchId);
    if (!nextBranch || nextBranch.id === activeBranch?.id) return;
    setSelectedBranchId(nextBranch.id);
    setFulfillmentType((current) => resolveFulfillmentType(nextBranch, current));
    setCart([]);
  };

  // Scope badge for announcements/offers: «كل الفروع» or the branch name.
  const bannerScopeLabel = (banner: Banner): string => {
    if (banner.targetType === 'branch' && banner.targetId) {
      const branch = branches.find((b) => b.id === banner.targetId);
      return branch
        ? t(language, `فرع ${branch.name}`, `${branch.name} branch`)
        : t(language, 'فرع محدد', 'Specific branch');
    }
    return t(language, 'كل الفروع', 'All branches');
  };
  const offerScopeLabel = (offer: (typeof activeOffers)[number]): string => {
    if (offer.branchIds.length === 0) return t(language, 'كل الفروع', 'All branches');
    const names = offer.branchIds
      .map((id) => branches.find((b) => b.id === id)?.name)
      .filter(Boolean);
    return names.length > 0
      ? t(language, `فرع ${names.join('، ')}`, `${names.join(', ')} branch`)
      : t(language, 'فروع محددة', 'Specific branches');
  };
  const offerValueLabel = (offer: (typeof activeOffers)[number]): string => {
    if (offer.discountType === 'percentage') {
      return t(language, `خصم ${offer.discountValue}%`, `${offer.discountValue}% off`);
    }
    if (offer.discountType === 'fixed') {
      return t(
        language,
        `خصم ${formatCurrency(offer.discountValue, org.currency, language)}`,
        `${formatCurrency(offer.discountValue, org.currency, language)} off`
      );
    }
    return t(
      language,
      `سعر خاص ${formatCurrency(offer.discountValue, org.currency, language)}`,
      `Special price ${formatCurrency(offer.discountValue, org.currency, language)}`
    );
  };

  // Branch WhatsApp number, cleaned for wa.me: digits only, Saudi local
  // 05xxxxxxxx / 5xxxxxxxx normalized to 9665xxxxxxxx, 00-prefix dropped.
  const branchWhatsappNumber = ((): string => {
    let digits = (activeBranch?.phone ?? '').replace(/\D/g, '');
    if (digits.startsWith('00')) digits = digits.slice(2);
    if (digits.startsWith('0') && digits.length === 10) digits = `966${digits.slice(1)}`;
    else if (digits.startsWith('5') && digits.length === 9) digits = `966${digits}`;
    // A Saudi landline (9661…) has no WhatsApp: fall back to a call.
    if (digits.startsWith('966')) return /^9665\d{8}$/.test(digits) ? digits : '';
    return digits.length >= 10 ? digits : '';
  })();
  // Opens the branch WhatsApp with a prepared message; with no usable
  // WhatsApp number it falls back to a plain call to the branch.
  const openBranchContact = (lines: string[]) => {
    if (branchWhatsappNumber) {
      window.open(
        `https://wa.me/${branchWhatsappNumber}?text=${encodeURIComponent(lines.join('\n'))}`,
        '_blank',
        'noopener,noreferrer'
      );
    } else if (activeBranch?.phone) {
      const href = safeTelHref(activeBranch.phone); if (href) window.location.href = href;
    }
  };
  const contactButtonLabel = branchWhatsappNumber
    ? t(language, 'إرسال عبر واتساب الفرع', 'Send via branch WhatsApp')
    : t(language, 'اتصال بالفرع', 'Call the branch');
  const formInputClass =
    'w-full rounded-xl border border-store-accent/25 bg-white px-4 py-3 text-sm outline-none transition focus:border-store-accent focus:ring-4 focus:ring-store-accent/15 dark:border-stone-700 dark:bg-stone-950';
  const formLabelClass = 'mb-1.5 block text-xs font-black text-store-primary dark:text-stone-100';

  const handleCustomOrderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    openBranchContact([
      t(language, `طلب خاص من ${store.name}`, `Custom order from ${store.name}`),
      ...(activeBranch
        ? [t(language, `الفرع: ${activeBranch.name}`, `Branch: ${activeBranch.name}`)]
        : []),
      ...(customOrder.occasion.trim()
        ? [t(language, `المناسبة: ${customOrder.occasion.trim()}`, `Occasion: ${customOrder.occasion.trim()}`)]
        : []),
      ...(customOrder.cakeText.trim()
        ? [t(language, `النص على الكيكة: ${customOrder.cakeText.trim()}`, `Text on the cake: ${customOrder.cakeText.trim()}`)]
        : []),
      ...(customOrder.date
        ? [t(language, `التاريخ المطلوب: ${customOrder.date}`, `Requested date: ${customOrder.date}`)]
        : []),
      t(language, `الاسم: ${customOrder.name.trim()}`, `Name: ${customOrder.name.trim()}`),
      t(language, `الجوال: ${customOrder.phone.trim()}`, `Phone: ${customOrder.phone.trim()}`),
    ]);
  };

  const openProductDetail = (product: Product) => {
    setActiveProductModal(product);
    if (store?.slug) recordRecentlyViewed(store.slug, product.id);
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
    // A hospital has no catalog/cart: announcement clicks lead to the
    // appointment section instead of product/offer targets.
    if (profile.appointments) {
      document
        .getElementById('store-booking')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (banner.targetType === 'category' && banner.targetId) {
      setSelectedCategoryId(banner.targetId);
      setSearchQuery('');
      document
        .getElementById('store-menu')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (banner.targetType === 'branch' && banner.targetId) {
      switchBranch(banner.targetId);
    } else if (banner.targetType === 'product' && banner.targetId) {
      // Search the branch catalog BEFORE the category/search filter: a
      // banner product outside the current filter must still open.
      const found = allBranchProducts.find((item) => item.product.id === banner.targetId);
      if (found) {
        setSelectedCategoryId('all');
        setSearchQuery('');
        openProductDetail(found.product);
      } else if (catalogProducts.some((prod) => prod.id === banner.targetId)) {
        showToast(
          t(
            language,
            'هذا المنتج غير متاح في الفرع الحالي.',
            'This product is not available at the current branch.'
          ),
          'error'
        );
      }
    } else if (banner.targetType === 'offer' && banner.targetId) {
      const offer = offers.find((o) => o.id === banner.targetId);
      if (!offer || !isOfferCurrentlyValid(offer)) {
        showToast(
          t(language, 'هذا العرض غير متاح حالياً.', 'This offer is not available right now.'),
          'error'
        );
        return;
      }
      // An offer restricted to other branches: switch to an open branch
      // where it applies (clearing the cart, like a branch banner), so
      // the target is reachable instead of a dead click.
      if (
        activeBranch &&
        offer.branchIds.length > 0 &&
        !offer.branchIds.includes(activeBranch.id)
      ) {
        const targetBranch = branches.find((b) => offer.branchIds.includes(b.id));
        if (!targetBranch) {
          showToast(
            t(
              language,
              'هذا العرض غير متاح في الفروع المفتوحة حالياً.',
              'This offer is not available at any open branch right now.'
            ),
            'error'
          );
          return;
        }
        switchBranch(targetBranch.id);
      }
      setSelectedCategoryId('all');
      setSearchQuery('');
      setHighlightedOfferId(offer.id);
      window.setTimeout(() => {
        document
          .getElementById(`store-offer-${offer.id}`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 80);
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
    const { extrasTotal, summaryParts } = computeSelectedExtras({
      optionGroups: linkedOptionGroups,
      selectedOptionChoices: modalOptions,
      addonGroups: linkedAddonGroups,
      selectedAddonIds: modalAddons,
    });

    const pricing = computeProductBranchPricing({
      product: prod,
      branchId: activeBranch.id,
      branchIsPrimary: primaryBranchId(branches) === activeBranch.id,
      overrides: branchOverrides,
      offers,
      extrasTotal,
    });

    setCart((prev) =>
      addCartLine(prev, {
        id: generateId('ci'),
        productId: prod.id,
        productName: prod.name,
        quantity: modalQty,
        selectedOptionChoices: modalOptions,
        selectedAddonIds: modalAddons,
        unitEstimatedPrice: pricing.discountedPrice,
        summaryText: summaryParts.join(' · '),
      })
    );
    setActiveProductModal(null);
    setCartOpen(true);
    showToast(t(language, 'تمت إضافة المنتج للسلة.', 'Added to cart.'), 'success');
  };

  // Live modal total: unit price (with options/add-ons and any offer)
  // from the pricing engine, times the chosen quantity.
  const modalPricing =
    activeProductModal && activeBranch
      ? computeProductBranchPricing({
          product: activeProductModal,
          branchId: activeBranch.id,
          branchIsPrimary: primaryBranchId(branches) === activeBranch.id,
          overrides: branchOverrides,
          offers,
          extrasTotal: computeSelectedExtras({
            optionGroups: optionGroups.filter((g) =>
              activeProductModal.optionGroupIds.includes(g.id)
            ),
            selectedOptionChoices: modalOptions,
            addonGroups: addonGroups.filter((g) =>
              activeProductModal.addonGroupIds.includes(g.id)
            ),
            selectedAddonIds: modalAddons,
          }).extrasTotal,
        })
      : null;
  const modalTotal = modalPricing ? modalPricing.discountedPrice * modalQty : 0;

  const cartSubtotalEstimate = cart.reduce(
    (sum, item) => sum + item.unitEstimatedPrice * item.quantity,
    0
  );
  const posSettings = decodePosSettings(store.palette.posJson);
  const couponDiscount = appliedCoupon
    ? Math.min(appliedCoupon.discount, cartSubtotalEstimate)
    : 0;
  const applyStoreCoupon = async () => {
    if (!couponCode.trim()) {
      showToast(t(language, 'اكتب كود الكوبون أولاً.', 'Enter the coupon code first.'), 'error');
      return;
    }
    const coupon = findCouponByHash(posSettings.coupons, await hashCouponCode(couponCode));
    if (!coupon) {
      showToast(t(language, 'كود الكوبون غير صحيح أو غير موجود.', 'Coupon code not found.'), 'error');
      return;
    }
    const uses = couponUses(db.orders.filter((o) => o.orgId === org.id), coupon.id);
    const result = evaluateCoupon(
      coupon, cartSubtotalEstimate, uses, new Date().toISOString().slice(0, 10)
    );
    if (!result.ok) { showToast(result.errorAr, 'error'); return; }
    setAppliedCoupon({ coupon, discount: result.discount });
    showToast(t(language,
      `طُبّق كوبون «${coupon.label}» بخصم ${formatCurrency(result.discount, org.currency, language)}.`,
      'Coupon applied.'), 'success');
  };
  const deliveryAreas = activeBranch
    ? areasForBranch(decodeSiteContent(store.palette.siteJson).deliveryAreas, activeBranch.id)
    : [];
  const selectedArea = deliveryAreas.find((a) => a.name === deliveryAreaName) ?? null;
  const deliveryEstimate =
    activeBranch && fulfillmentType === 'delivery' && activeBranch.supportsDelivery
      ? selectedArea ? selectedArea.fee : activeBranch.deliveryFee
      : 0;

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (placingOrder) return;
    if (!activeBranch) {
      showToast(t(language, 'لا يوجد فرع مفتوح حالياً.', 'No open branch available.'), 'error');
      return;
    }
    if (fulfillmentType === 'pickup' && carPickup && !carDetails.trim()) {
      showToast(t(language, 'اكتب نوع سيارتك ولونها حتى نعرفها، مثل: كامري بيضاء.', 'Write your car type and color so staff can find it.'), 'error');
      return;
    }
    if (fulfillmentType === 'delivery' && deliveryAreas.length > 0 && !selectedArea) {
      showToast(t(language, 'اختر حي التوصيل أولاً.', 'Pick your delivery neighborhood first.'), 'error');
      return;
    }
    const areaError = fulfillmentType === 'delivery' ? deliveryAreaError(selectedArea, cartSubtotalEstimate) : '';
    if (areaError) {
      setCheckoutError(areaError);
      showToast(areaError, 'error');
      return;
    }
    if (appliedCoupon && payChoice === 'electronic' && serverCheckoutAvailable(store.paymentGateway)) {
      // The payment server prices the order itself and does not
      // know coupons yet; never charge the customer full price
      // after showing them a coupon discount.
      const message = t(language,
        'الكوبون يعمل مع الدفع عند الاستلام حالياً؛ غيّر طريقة الدفع أو أزل الكوبون حتى لا تُحسب عليك القيمة كاملة.',
        'Coupons currently work with cash on delivery; change payment method or remove the coupon.');
      setCheckoutError(message);
      showToast(message, 'error');
      return;
    }
    setPlacingOrder(true);
    setCheckoutError('');
    try {
      if (payChoice === 'electronic' && serverCheckoutAvailable(store.paymentGateway)) {
        const intent = await createServerPayment({
          orgId: org.id,
          storeSlug: store.slug,
          branchId: activeBranch.id,
          fulfillmentType,
          customerName,
          customerPhone,
          customerAddress: selectedArea ? `حي ${selectedArea.name} — ${customerAddress}` : customerAddress,
          notes: (orderNotes + (fulfillmentType === 'pickup' && carPickup ? carPickupNoteSuffix({ car: carDetails, plate: carPlate }) : '')).slice(0, 500),
          idempotencyKey,
          cartItems: cart.map((c) => ({
            productId: c.productId,
            quantity: c.quantity,
            selectedOptionChoices: c.selectedOptionChoices,
            selectedAddonIds: c.selectedAddonIds,
          })),
        });
        if (intent.alreadyPaid) {
          setCart([]);
          setCartOpen(false);
          setTrackingQuery(intent.orderNumber);
          setTrackingOpen(true);
          setIdempotencyKey(generateId('idem'));
          showToast(t(language, `طلبك ${intent.orderNumber} مدفوع ومؤكد.`, `Order ${intent.orderNumber} is paid and verified.`), 'success');
        } else {
          setServerIntent(intent);
          setCartOpen(false);
        }
        return;
      }
      const order = await placeCustomerOrder({
        orgId: org.id,
        storeSlug: store.slug,
        branchId: activeBranch.id,
        fulfillmentType,
        customerName,
        customerPhone,
        customerAddress: selectedArea && fulfillmentType === 'delivery'
          ? `حي ${selectedArea.name} — ${customerAddress}` : customerAddress,
        notes: (orderNotes + (fulfillmentType === 'pickup' && carPickup ? carPickupNoteSuffix({ car: carDetails, plate: carPlate }) : '') + loyaltyNoteSuffix({
          pointsEarned: pointsForAmount(
            Math.max(0, cartSubtotalEstimate - couponDiscount), posSettings
          ),
          couponId: appliedCoupon?.coupon.id,
          couponDiscount: couponDiscount || undefined,
        })).slice(0, 500),
        extraDiscount: couponDiscount || undefined,
        deliveryFeeOverride: selectedArea && fulfillmentType === 'delivery' ? selectedArea.fee : undefined,
        paymentMethod: payChoice === 'electronic' ? 'moyasar_test' : 'cash_on_delivery',
        testPaymentOutcome: payChoice === 'electronic' ? testOutcome : undefined,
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
      setCouponCode('');
      setAppliedCoupon(null);
      setCartOpen(false);
      setTrackingQuery(order.orderNumber);
      setTrackingOpen(true);
      setIdempotencyKey(generateId('idem'));
      showToast(
        t(language, `تم استلام طلبك رقم ${order.orderNumber} بنجاح.`, `Order ${order.orderNumber} placed.`),
        'success'
      );
    } catch (err) {
      // Honest failure: cart and idempotency key stay, so retrying
      // cannot duplicate an order that did reach Firestore.
      const message = mapFirebaseErrorToArabic(
        err,
        t(language, 'تعذر إرسال الطلب؛ حاول مجدداً. سلتك محفوظة كما هي.', 'Could not submit the order; please retry. Your cart is unchanged.')
      );
      setCheckoutError(message);
      showToast(message, 'error');
    } finally {
      setPlacingOrder(false);
    }
  };

  const eligibility = checkoutEligibility(session, org.id);
  const handleResendVerification = async () => {
    try {
      await resendVerificationEmail();
      showToast(
        t(language, 'أرسلنا رابط التحقق إلى بريدك. أكّده ثم حدّث الصفحة وأعد إرسال الطلب.', 'Verification link sent. Confirm it, refresh, then submit again.'),
        'success'
      );
    } catch (err) {
      showToast(mapFirebaseErrorToArabic(err, t(language, 'تعذر إرسال رابط التحقق؛ حاول بعد قليل.', 'Could not send the verification link; try again shortly.')), 'error');
    }
  };

  const cartCount = cart.reduce((s, c) => s + c.quantity, 0);
  const heroBanner = activeBanners.find((b) => b.imageDataUrl);
  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  // Editable website sections (محمد 2026-12-26 hospital-site video):
  // same sections for every business type, hospital wording first.
  const decodedSiteContent = decodeSiteContent(store.palette.siteJson);
  // Hospital doctors come from the dashboard «الأطباء» (catalog items
  // linked to departments), merged with any doctor previously added
  // in «أقسام موقعك» without duplication (محمد 2026-12-26).
  const siteContent = profile.appointments
    ? { ...decodedSiteContent, team: mergeDoctors(catalogProducts, categories, decodedSiteContent.team) }
    : decodedSiteContent;
  const siteLabel = siteLabels(profile.id);
  const siteNav = [
    ...(siteSectionVisible(siteContent, 'about')
      ? [{ id: 'store-site-about', ar: siteLabel.aboutAr, en: siteLabel.aboutEn }]
      : []),
    ...(siteSectionVisible(siteContent, 'services')
      ? [{ id: 'store-site-services', ar: siteLabel.servicesAr, en: siteLabel.servicesEn }]
      : []),
    ...(siteSectionVisible(siteContent, 'team')
      ? [{ id: 'store-site-team', ar: siteLabel.teamAr, en: siteLabel.teamEn }]
      : []),
    ...(siteSectionVisible(siteContent, 'facilities')
      ? [{ id: 'store-site-facilities', ar: siteLabel.facilitiesAr, en: siteLabel.facilitiesEn }]
      : []),
    ...(siteSectionVisible(siteContent, 'gallery')
      ? [{ id: 'store-site-gallery', ar: siteLabel.galleryAr, en: siteLabel.galleryEn }]
      : []),
    ...(siteSectionVisible(siteContent, 'faq')
      ? [{ id: 'store-site-faq', ar: siteLabel.faqAr, en: siteLabel.faqEn }]
      : []),
  ];
  const navItems = profile.appointments
    ? [
        { id: 'store-home', ar: 'الرئيسية', en: 'Home' },
        ...siteNav,
        ...(siteSectionVisible(siteContent, 'booking', profile.appointments)
          ? [{ id: 'store-booking', ar: siteLabel.bookingAr, en: siteLabel.bookingEn }]
          : []),
        { id: 'store-contact', ar: siteLabel.contactAr, en: siteLabel.contactEn },
        { id: 'help-center', ar: 'مركز المساعدة', en: 'Help center', href: storefrontHelpPath(storeSlug) },
      ]
    : [
        { id: 'store-home', ar: 'الرئيسية', en: 'Home' },
        { id: 'store-branches', ar: 'فروعنا', en: 'Branches' },
        { id: 'store-featured', ar: profile.featuredAr, en: profile.featuredEn },
        { id: 'store-menu', ar: profile.catalogAr, en: profile.catalogEn },
        ...(profile.customOrder && optionalSectionEnabled(siteContent, 'customOrder')
          ? [{ id: 'store-custom-order', ar: 'طلب خاص ومناسبات', en: 'Custom & occasion orders' }]
          : []),
        ...(optionalSectionEnabled(siteContent, 'tableBooking')
          ? [{ id: 'store-table-booking', ar: 'حجز طاولة', en: 'Book a table' }]
          : []),
        ...siteNav,
        ...(siteSectionVisible(siteContent, 'booking', profile.appointments)
          ? [{ id: 'store-booking', ar: siteLabel.bookingAr, en: siteLabel.bookingEn }]
          : []),
        ...(store.description?.trim() ? [{ id: 'store-about', ar: 'من نحن', en: 'About' }] : []),
        { id: 'store-contact', ar: 'تواصل معنا', en: 'Contact' },
        { id: 'help-center', ar: 'مركز المساعدة', en: 'Help center', href: storefrontHelpPath(storeSlug) },
      ];


  // Quick add (+): straight to cart when no required choices, else
  // open the product to choose. Stock caps the quantity.
  const quickAdd = (product: Product, pricing: (typeof visibleBranchProducts)[number]['pricing']) => {
    const needsChoice =
      optionGroups.some((g) => product.optionGroupIds.includes(g.id) && optionGroupBounds(g).minSelect > 0) ||
      addonGroups.some((g) => product.addonGroupIds.includes(g.id) && addonGroupBounds(g).minSelect > 0);
    if (needsChoice) { openProductDetail(product); return; }
    const inCart = cart.filter((c) => c.productId === product.id).reduce((sum, c) => sum + c.quantity, 0);
    const stock = productStock(product.description);
    if (stock !== null && inCart + 1 > stock) {
      showToast(t(language, `المتبقي من «${product.name}» ${stock} فقط.`, 'Not enough stock.'), 'error');
      return;
    }
    setCart((prev) => addCartLine(prev, {
      id: generateId('ci'), productId: product.id, productName: product.name, quantity: 1,
      selectedOptionChoices: {}, selectedAddonIds: {},
      unitEstimatedPrice: pricing.discountedPrice, summaryText: '',
    }));
    showToast(t(language, `أُضيف «${product.name}» للسلة.`, 'Added to cart.'), 'success');
  };
  const cartQtyOf = (productId: string) =>
    cart.filter((c) => c.productId === productId).reduce((sum, c) => sum + c.quantity, 0);
  const quickRemove = (productId: string) =>
    setCart((prev) => {
      const idx = [...prev].reverse().findIndex((c) => c.productId === productId);
      if (idx < 0) return prev;
      const at = prev.length - 1 - idx;
      return prev.map((c, i) => i === at ? { ...c, quantity: c.quantity - 1 } : c).filter((c) => c.quantity > 0);
    });

  // Reorder a previous basket in one tap (grocery weekly shop).
  const reorder = (order: (typeof myOrders)[number]) => {
    if (order.branchId !== activeBranch?.id) {
      const target = branches.find((b) => b.id === order.branchId);
      if (target) switchBranch(target.id);
    }
    let added = 0, skipped = 0;
    const lines: CartLineItem[] = [];
    for (const item of order.items) {
      const found = allBranchProducts.find((x) => x.product.id === item.productId);
      const needsChoice = found && (
        optionGroups.some((g) => found.product.optionGroupIds.includes(g.id) && optionGroupBounds(g).minSelect > 0) ||
        addonGroups.some((g) => found.product.addonGroupIds.includes(g.id) && addonGroupBounds(g).minSelect > 0));
      if (!found || needsChoice || isOutOfStock(found.product.description)) { skipped++; continue; }
      const stock = productStock(found.product.description);
      const qty = stock !== null ? Math.min(item.quantity, stock) : item.quantity;
      if (qty < 1) { skipped++; continue; }
      lines.push({
        id: generateId('ci'), productId: item.productId, productName: item.productName,
        quantity: qty, selectedOptionChoices: {}, selectedAddonIds: {},
        unitEstimatedPrice: found.pricing.discountedPrice, summaryText: '',
      });
      added++;
    }
    if (added === 0) {
      showToast(t(language, 'منتجات هذا الطلب غير متاحة الآن.', 'Those items are unavailable now.'), 'error');
      return;
    }
    setCart(lines);
    setTrackingOpen(false);
    setCartOpen(true);
    showToast(
      t(language,
        `أُعيدت سلة ${order.orderNumber} (${added} منتجاً)${skipped ? `، وتُرك ${skipped} غير متاح` : ''}. راجعها ثم أرسل الطلب.`,
        `Basket restored (${added} items). Review and submit.`),
      'success'
    );
  };

  const renderProductCard = (
    { product, pricing }: (typeof visibleBranchProducts)[number],
    featured = false
  ) => {
    const cardLayout = templateLayoutOf(
      isValidTemplateCustomConfig(store.templateConfig) ? store.templateConfig : null
    );
    const cardDesign = effectiveDesign(
      isValidTemplateCustomConfig(store.templateConfig) ? store.templateConfig : null,
      store.palette
    );
    const shapeClass =
      cardDesign.productCard === 'wide' ? 'flex-row'
      : cardDesign.productCard === 'list' ? 'flex-row items-stretch'
      : 'flex-col';
    const imageShapeClass =
      cardDesign.imageStyle === 'sharp' ? 'rounded-none'
      : cardDesign.imageStyle === 'arch' ? 'rounded-t-[4rem] rounded-b-xl'
      : cardDesign.imageStyle === 'circle' ? 'rounded-full aspect-square'
      : 'rounded-xl';
    const btnRadius =
      cardDesign.buttonStyle === 'sharp' ? 'rounded-none'
      : cardDesign.buttonStyle === 'pill' ? 'rounded-full px-6'
      : 'rounded-xl';
    return (
    <article
      key={`${featured ? 'featured' : 'menu'}-${product.id}`}
      data-card-layout={cardLayout}
      data-product-card-shape={cardDesign.productCard}
      className={`group flex ${shapeClass} overflow-hidden ${cardStyleClass} border transition duration-300 hover:-translate-y-1 hover:border-store-accent/70 ${
        cardLayout === 'royal'
          ? 'border-store-accent/40 bg-[#14121C] text-stone-100 shadow-[0_24px_60px_rgb(0_0_0/0.35)]'
          : cardLayout === 'modern'
            ? 'border-white/10 bg-store-primary text-stone-100 shadow-[0_24px_60px_rgb(0_0_0/0.45)]'
            : cardLayout === 'oasis'
              ? 'rounded-t-[3rem] border-emerald-900/15 bg-white shadow-[0_16px_40px_rgb(5_46_34/0.12)] dark:border-stone-800 dark:bg-stone-900'
              : cardLayout === 'pearl'
                ? 'border-stone-200/70 bg-white shadow-[0_4px_18px_rgb(51_65_85/0.07)] dark:border-stone-800 dark:bg-stone-900'
                : 'border-store-accent/20 bg-white shadow-[0_10px_35px_rgb(23_21_18/0.06)] dark:border-stone-800 dark:bg-stone-900'
      }`}
    >
      <button
        type="button"
        onClick={() => openProductDetail(product)}
        className={`relative block text-start focus-visible:outline-none ${cardDesign.productCard === 'wide' ? 'w-2/5 shrink-0' : cardDesign.productCard === 'list' ? 'w-28 shrink-0 sm:w-36' : 'w-full'}`}
        aria-label={`${t(language, 'عرض', 'View')} ${product.name}`}
      >
        {product.imageDataUrl ? (
          <img
            src={product.imageDataUrl}
            alt={product.name}
            referrerPolicy="no-referrer"
            className={`${imageShapeClass} ${cardDesign.productCard === 'list' ? 'h-full min-h-28' : cardDesign.productCard === 'wide' ? 'h-full min-h-44' : cardLayout === 'pearl' ? 'h-36' : 'h-52'} w-full object-cover transition duration-500 group-hover:scale-[1.03]`}
          />
        ) : (
          <div className={`relative flex ${imageShapeClass} ${cardDesign.productCard === 'list' ? 'h-full min-h-28' : cardDesign.productCard === 'wide' ? 'h-full min-h-44' : cardLayout === 'pearl' ? 'h-36' : 'h-52'} w-full items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_50%_35%,var(--store-secondary)_0,var(--store-secondary)_55%,var(--store-primary)_100%)]`}>
            <div className="absolute h-36 w-36 rounded-full border border-store-accent/35" />
            <div className="absolute h-28 w-28 rounded-full border border-store-accent/25" />
            <div className="relative flex h-20 w-20 items-center justify-center rounded-full bg-store-surface text-3xl font-black text-store-accent-ink shadow-xl">
              {product.name.trim().slice(0, 1) || 'م'}
            </div>
            {profile.barcode ? (
              <Package className="absolute bottom-4 end-4 h-5 w-5 text-store-accent/80" />
            ) : (
              <UtensilsCrossed className="absolute bottom-4 end-4 h-5 w-5 text-store-accent/80" />
            )}
          </div>
        )}
        {pricing.appliedOffer && (
          <span className="absolute start-4 top-4 rounded-full bg-store-accent px-3 py-1 text-[11px] font-black text-store-on-accent shadow">
            {pricing.appliedOffer.title}
          </span>
        )}
      </button>
      <div className="flex flex-1 flex-col gap-4 p-5">
        <div className="flex-1">
          <h3 className={`text-base font-black leading-7 ${cardLayout === 'royal' || cardLayout === 'modern' ? 'text-stone-50' : 'text-store-primary dark:text-white'}`}>{product.name}</h3>
          {stripGroceryMarkers(stripAllergenMarker(stripBarcodeMarker(product.description))) ? (
            <p className="mt-1 line-clamp-2 text-xs leading-6 text-[#6B6252] dark:text-stone-400">
              {stripGroceryMarkers(stripAllergenMarker(stripBarcodeMarker(product.description)))}
            </p>
          ) : (
            <p className="mt-1 text-xs leading-6 text-[#6B6252] dark:text-stone-400">
              {profile.barcode
                ? t(
                    language,
                    `متاح الآن في ${activeBranch?.name ?? store.name}.`,
                    `Available now at ${activeBranch?.name ?? store.name}.`
                  )
                : t(language, 'محضّر بعناية في فرعنا، ويصلك طازجاً.', 'Prepared with care at our branch and served fresh.')}
            </p>
          )}
          {profile.barcode && productBarcode(product.description) && (
            <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-store-surface px-2.5 py-1 text-[11px] font-bold text-store-accent-ink dark:bg-stone-800 dark:text-store-accent">
              <Barcode className="h-3.5 w-3.5" />
              <span dir="ltr" className="font-mono-num">{productBarcode(product.description)}</span>
            </span>
          )}
          {(productUnit(product.description) || productStock(product.description) !== null) && (
            <span className="mt-2 flex flex-wrap gap-1.5">
              {productUnit(product.description) && (
                <span className="rounded-full bg-store-surface px-2.5 py-1 text-[11px] font-bold text-store-accent-ink dark:bg-stone-800 dark:text-store-accent">
                  {t(language, `يباع ${unitPerLabel(productUnit(product.description))}`, `Per ${unitLabel(productUnit(product.description), 'en')}`)}
                </span>
              )}
              {productStock(product.description) !== null && (
                <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${isOutOfStock(product.description) ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300' : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'}`}>
                  {isOutOfStock(product.description)
                    ? t(language, 'نفد من المخزون', 'Out of stock')
                    : t(language, `متوفر: ${productStock(product.description)}`, `In stock: ${productStock(product.description)}`)}
                </span>
              )}
            </span>
          )}
          {productAllergens(product.description).length > 0 && (
            <span className="mt-2 flex flex-wrap gap-1.5" aria-label={t(language, 'مكونات الحساسية', 'Allergens')}>
              <span className="text-[11px] font-black text-amber-700 dark:text-amber-300">{t(language, 'يحتوي على:', 'Contains:')}</span>
              {productAllergens(product.description).map((id) => (
                <span key={id} className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
                  {allergenLabel(id, language)}
                </span>
              ))}
            </span>
          )}
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-store-accent/20 pt-4 dark:border-stone-800">
          <div className="font-mono-num">
            <span className="text-lg font-black text-store-accent-ink dark:text-store-accent">
              {formatCurrency(pricing.discountedPrice, org.currency, language)}
            </span>
            {pricing.discountPerUnit > 0 && (
              <span className="ms-2 text-xs text-stone-400 line-through">
                {formatCurrency(pricing.effectiveBasePrice, org.currency, language)}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {cartQtyOf(product.id) > 0 && (
              <>
                <button type="button" aria-label={t(language, 'إنقاص', 'Decrease')} onClick={() => quickRemove(product.id)}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-store-accent/40 text-base font-black">−</button>
                <span className="min-w-6 text-center font-black">{cartQtyOf(product.id)}</span>
              </>
            )}
            <button
              type="button"
              onClick={() => quickAdd(product, pricing)}
              aria-label={`${t(language, 'إضافة سريعة', 'Quick add')} ${product.name}`}
              className={`${btnRadius} flex items-center gap-1 bg-store-primary px-4 py-2 text-xs font-black text-store-on-primary transition hover:bg-store-accent-ink dark:bg-store-accent dark:text-store-on-accent dark:hover:bg-store-accent-ink`}
            >
              <span className="text-base leading-none">+</span>
              {t(language, 'أضف', 'Add')}
            </button>
          </div>
        </div>
      </div>
    </article>
    );
  };

  const sectionHeading = (title: string, subtitle?: string) => (
    <div className="mx-auto mb-8 max-w-2xl text-center">
      <h2 className="text-3xl font-black tracking-tight text-store-accent-ink dark:text-store-accent sm:text-4xl">
        {title}
      </h2>
      <div className="mx-auto mt-4 flex w-36 items-center gap-2" aria-hidden="true">
        <span className="h-px flex-1 bg-store-accent/50" />
        <span className="h-2 w-2 rotate-45 bg-store-accent" />
        <span className="h-px flex-1 bg-store-accent/50" />
      </div>
      {subtitle && (
        <p className="mt-4 text-sm leading-7 text-[#6B6252] dark:text-stone-400">{subtitle}</p>
      )}
    </div>
  );

  // Advanced paid customization applies only when the platform owner
  // activated it onto the store (templateConfig); drafts never reach here.
  const templateConfig = isValidTemplateCustomConfig(store.templateConfig)
    ? store.templateConfig
    : null;
  const design = effectiveDesign(templateConfig, store.palette);
  const designOrder = designSectionOrder(design);
  const isRestaurantStore = profile.id === 'restaurant' || profile.id === 'buffet';
  // محمد 2026-12-27: restaurant order is hero, branches, featured,
  // menu, then enabled optional sections, then contact. Secondary
  // sections never bury the dishes again.
  const sectionOrder = isRestaurantStore
    ? { banners: 30, offers: 31, featured: 10, menu: 20, banner: 32, text: 33, about: 80, contact: 99, rest: 50 }
    : { ...designOrder, rest: 90 };
  const btnRadius =
    design.buttonStyle === 'sharp' ? 'rounded-none'
    : design.buttonStyle === 'pill' ? 'rounded-full'
    : 'rounded-xl';
  const cardStyleClass =
    templateConfig?.cardStyle === 'sharp'
      ? 'rounded-none'
      : templateConfig?.cardStyle === 'elevated'
        ? 'rounded-[1.4rem] shadow-[0_24px_60px_rgb(23_21_18/0.22)]'
        : 'rounded-[1.4rem]';

  // Ready-made template SHAPE (محمد 2026-12-26): layout changes the
  // header, hero, product card and grid — not only the palette.
  const layout = templateLayoutOf(templateConfig);
  const productGridClass =
    design.productCard === 'list' ? 'grid grid-cols-1 gap-4'
    : design.productCard === 'wide' ? 'grid grid-cols-1 gap-6 lg:grid-cols-2'
    : layout === 'pearl' ? 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4'
    : layout === 'bento' ? 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 [&>*:first-child]:sm:col-span-2'
    : layout === 'swiss' ? 'grid grid-cols-1 gap-px bg-stone-200 sm:grid-cols-2 lg:grid-cols-3'
    : layout === 'clay' ? 'grid grid-cols-1 gap-7 sm:grid-cols-2 lg:grid-cols-3'
    : 'grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3';

  // Expired subscription (محمد correction 2026-12-26): the store is
  // CLOSED under 30-day suspension, not open for browsing. Data is
  // preserved; owner activation after payment reopens it.
  const subState = org ? subscriptionState(org) : null;
  if (org && subState?.locked) {
    return (
      <BrandState
        tone="alert"
        icon={Clock}
        title={t(language, 'هذه المؤسسة منتهية أو معلّقة مؤقتاً', 'This organization has expired or is temporarily suspended')}
        description={t(
          language,
          subState.suspensionEnded
            ? 'انتهى اشتراك هذه المؤسسة وانتهت مدة تعليقها، فلا تظهر منتجاتها ولا يمكن الطلب منها. بياناتها محفوظة، ويُعاد فتحها بعد تجديد صاحبها الاشتراك وتفعيل صاحب المنصة.'
            : `انتهى اشتراك هذه المؤسسة، وهي معلّقة مؤقتاً وباقي ${subState.suspensionDaysRemaining} يوم من 30، فلا تظهر منتجاتها ولا يمكن الطلب منها. بياناتها محفوظة، ويُعاد فتحها بعد تجديد صاحبها الاشتراك وتفعيل صاحب المنصة.`,
          'This organization subscription ended and it is temporarily suspended; its products are not shown and ordering is unavailable until renewal and platform-owner activation.'
        )}
        detail={store.name}
      />
    );
  }

  if (typeof window !== 'undefined' && isStorefrontHelpPath(window.location.pathname)) {
    return (
      <div className="min-h-screen bg-store-surface text-store-primary dark:bg-[#0C0A09] dark:text-stone-100"
        style={storePaletteVars(templateConfig?.palette ?? store.palette) as React.CSSProperties}>
        <header className="border-b border-store-accent/20 bg-white/95 dark:border-stone-800 dark:bg-store-primary/95">
          <div className="mx-auto flex max-w-[1100px] items-center justify-between gap-3 px-4 py-4 sm:px-6">
            <a href={storefrontPath(storeSlug)} className="font-black">{store.name}</a>
            <a href={storefrontPath(storeSlug)} className="rounded-full bg-store-accent px-5 py-2.5 text-sm font-black text-store-on-accent">
              {t(language, 'العودة إلى المتجر', 'Back to store')}
            </a>
          </div>
        </header>
        <main className="mx-auto max-w-[1100px] px-4 py-10 sm:px-6">
          <HelpCenterSection id="help-center" context={`متجر العميل — ${store.name}`} orgId={org.id} storeSlug={store.slug} />
        </main>
      </div>
    );
  }

  return (
    <div
      data-template-layout={layout}
      data-design-header={design.headerStyle}
      data-design-hero={design.heroStyle}
      className={`min-h-screen text-store-primary dark:bg-[#0C0A09] dark:text-stone-100 ${layout === 'modern' ? 'bg-[#0B1120] text-stone-100' : 'bg-store-surface'}`}
      style={{
        ...(storePaletteVars(templateConfig?.palette ?? store.palette) as React.CSSProperties),
        ...(templateConfig
          ? { fontFamily: TEMPLATE_FONT_LABELS[templateConfig.font].family }
          : {}),
        zoom: design.fontSize === 'small' ? 0.92 : design.fontSize === 'large' ? 1.08 : 1,
      }}
    >
      {/* Classic storefront header */}
      <header className={`sticky top-0 z-40 border-b backdrop-blur ${
        design.headerStyle === 'dark'
          ? 'border-store-accent/40 bg-store-primary/97 text-stone-100 shadow-[0_10px_35px_rgb(0_0_0/0.35)]'
          : design.headerStyle === 'accent'
            ? 'border-store-accent bg-store-accent/95 text-store-on-accent shadow'
            : design.headerStyle === 'minimal'
              ? 'border-transparent bg-transparent shadow-none'
              : 'border-store-accent/20 bg-white/95 shadow-[0_6px_24px_rgb(23_21_18/0.05)] dark:border-stone-800 dark:bg-store-primary/95'
      }`}>
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className={`flex min-w-0 items-center gap-3 ${design.logoPosition === 'center' ? 'order-2 mx-auto' : design.logoPosition === 'end' ? 'order-3' : 'order-1'}`}>
            <button
              type="button"
              onClick={() => scrollToSection('store-home')}
              className="flex min-w-0 items-center gap-3 text-start"
            >
              {store.logoDataUrl ? (
                <img
                  src={store.logoDataUrl}
                  alt={store.name}
                  referrerPolicy="no-referrer"
                  className="h-12 w-12 shrink-0 rounded-full border border-store-accent/20 bg-white object-contain p-1"
                />
              ) : (
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-store-primary text-lg font-black text-store-accent ring-2 ring-store-accent/40">
                  {store.name.trim().slice(0, 1)}
                </span>
              )}
              <span className="min-w-0">
                <span className="block truncate text-base font-black sm:text-lg">{store.name}</span>
                <span className="block truncate text-[11px] font-semibold text-store-accent-ink dark:text-store-accent">
                  {org.name}
                </span>
              </span>
            </button>
          </div>

          <nav className={`hidden items-center gap-7 lg:flex ${design.logoPosition === 'center' ? 'order-1' : 'order-2'}`} aria-label={t(language, 'أقسام المتجر', 'Store sections')}>
            {navItems.map((item) => (
              'href' in item && item.href ? (
                <a key={item.id} href={item.href} className={`text-sm font-bold transition ${design.headerStyle === 'dark' ? 'text-stone-100 hover:text-store-accent' : design.headerStyle === 'accent' ? 'text-store-on-accent hover:opacity-80' : 'text-[#3f382c] hover:text-store-accent-ink dark:text-stone-200 dark:hover:text-store-accent'}`}>{t(language, item.ar, item.en)}</a>
              ) : (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToSection(item.id)}
                className={`text-sm font-bold transition ${design.headerStyle === 'dark' ? 'text-stone-100 hover:text-store-accent' : design.headerStyle === 'accent' ? 'text-store-on-accent hover:opacity-80' : 'text-[#3f382c] hover:text-store-accent-ink dark:text-stone-200 dark:hover:text-store-accent'}`}
              >
                {t(language, item.ar, item.en)}
              </button>
              )
            ))}
          </nav>

          <div className={`flex shrink-0 items-center gap-1.5 sm:gap-2 ${design.logoPosition === 'end' ? 'order-1' : 'order-3'}`}>
            {!profile.appointments && (
              <button
                type="button"
                onClick={() => {
                  scrollToSection('store-menu');
                  window.setTimeout(() => document.getElementById('store-search')?.focus(), 450);
                }}
                className="rounded-full p-2.5 transition hover:bg-store-surface hover:text-store-accent-ink dark:hover:bg-stone-800"
                aria-label={t(language, 'بحث', 'Search')}
              >
                <Search className="h-5 w-5" />
              </button>
            )}
            {!profile.appointments && (
              <button
                type="button"
                onClick={() => setTrackingOpen(true)}
                className="hidden rounded-full px-3 py-2 text-xs font-black transition hover:bg-store-surface hover:text-store-accent-ink dark:hover:bg-stone-800 sm:block"
              >
                {t(language, 'تتبع الطلب', 'Track order')}
              </button>
            )}
            <button
              type="button"
              onClick={toggleLanguage}
              className="rounded-full p-2.5 transition hover:bg-store-surface hover:text-store-accent-ink dark:hover:bg-stone-800"
              aria-label={t(language, 'تغيير اللغة', 'Change language')}
            >
              <Languages className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-full p-2.5 transition hover:bg-store-surface hover:text-store-accent-ink dark:hover:bg-stone-800"
              aria-label={t(language, 'المظهر الفاتح أو الداكن', 'Light or dark theme')}
            >
              {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>
            <button
              type="button"
              onClick={() => (session ? setTrackingOpen(true) : void handleCustomerGoogleLogin())}
              disabled={authBusy}
              className="rounded-full p-2.5 transition hover:bg-store-surface hover:text-store-accent-ink disabled:opacity-50 dark:hover:bg-stone-800"
              aria-label={session ? t(language, 'حسابي وطلباتي', 'My account and orders') : t(language, 'تسجيل الدخول', 'Sign in')}
              title={session?.email ?? t(language, 'تسجيل الدخول', 'Sign in')}
            >
              <User className="h-5 w-5" />
            </button>
            {!profile.appointments && (
              <button
                type="button"
                onClick={() => setCartOpen(true)}
                className="relative rounded-full bg-store-accent p-2.5 text-store-on-accent shadow-sm transition hover:bg-store-accent-ink"
                aria-label={t(language, 'سلة المشتريات', 'Cart')}
              >
                <ShoppingBag className="h-5 w-5" />
                {cartCount > 0 && (
                  <span className="absolute -end-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-store-primary px-1 text-[10px] font-black text-store-on-primary">
                    {cartCount}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>
        <nav
          className="flex gap-5 overflow-x-auto border-t border-store-accent/20 px-4 py-2 lg:hidden dark:border-stone-800"
          aria-label={t(language, 'أقسام المتجر', 'Store sections')}
        >
          {navItems.map((item) => (
            'href' in item && item.href ? (
              <a key={item.id} href={item.href} className={`whitespace-nowrap text-xs font-black ${design.headerStyle === 'dark' ? 'text-stone-100' : design.headerStyle === 'accent' ? 'text-store-on-accent' : 'text-[#3f382c] dark:text-stone-200'}`}>{t(language, item.ar, item.en)}</a>
            ) : (
            <button
              key={item.id}
              type="button"
              onClick={() => scrollToSection(item.id)}
              className={`whitespace-nowrap text-xs font-black ${design.headerStyle === 'dark' ? 'text-stone-100' : design.headerStyle === 'accent' ? 'text-store-on-accent' : 'text-[#3f382c] dark:text-stone-200'}`}
            >
              {t(language, item.ar, item.en)}
            </button>
            )
          ))}
          {!profile.appointments && (
            <button
              type="button"
              onClick={() => setTrackingOpen(true)}
              className="whitespace-nowrap text-xs font-black text-store-accent-ink dark:text-store-accent"
            >
              {t(language, 'تتبع الطلب', 'Track order')}
            </button>
          )}
        </nav>
      </header>

      {/* Hero shape chosen in the editor */}
      {design.heroStyle !== 'none' && (
      <section id="store-home" data-hero-layout={layout} data-hero-style={design.heroStyle} className={`scroll-mt-28 overflow-hidden ${
        design.heroStyle === 'compact'
          ? 'bg-store-surface text-store-primary dark:bg-stone-950 dark:text-stone-100'
          : 'bg-store-primary text-store-on-primary'
      } ${design.heroStyle === 'frame' ? 'border-b-4 border-double border-store-accent' : ''} ${design.heroStyle === 'arch' ? 'mx-3 mt-3 rounded-t-[4rem] rounded-b-[2rem] sm:mx-6' : ''} ${design.heroStyle === 'dark' ? 'border-b border-white/10' : ''}`}>
        <div className={`relative mx-auto grid max-w-[1280px] items-center gap-10 px-4 sm:px-6 ${
          design.heroStyle === 'frame' ? 'py-16 text-center lg:grid-cols-1 lg:py-24'
          : design.heroStyle === 'compact' ? 'py-8 lg:grid-cols-[1.2fr_0.8fr] lg:py-12'
          : 'py-14 lg:grid-cols-[1.05fr_0.95fr] lg:py-20'
        }`}>
          <div className="pointer-events-none absolute -start-24 top-0 h-72 w-72 rounded-full bg-store-accent/15 blur-3xl" />
          <div className="pointer-events-none absolute -end-20 bottom-0 h-80 w-80 rounded-full bg-store-accent/10 blur-3xl" />
          <div className="relative">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-store-accent/40 bg-white/5 px-4 py-1.5 text-xs font-black text-store-accent-on-primary">
              <Sparkles className="h-4 w-4" />
              {org.name}
            </div>
            <h1 className="max-w-2xl text-4xl font-black leading-[1.25] tracking-tight sm:text-5xl lg:text-6xl">
              {siteContent.heroTitle.trim() ? siteContent.heroTitle : design.heroTitle.trim() ? design.heroTitle : store.description?.trim()
                ? store.name
                : profile.id === 'restaurant' || profile.id === 'buffet'
                  ? t(language, 'وجبات رئيسية بنكهة فاخرة، تصلك ساخنة', 'Signature dishes with a luxurious taste, served hot')
                  : t(language, profile.catalogAr, profile.catalogEn)}
            </h1>
            <p className="mt-5 max-w-xl text-base leading-8 text-stone-300">
              {siteContent.heroText.trim() || store.description?.trim() ||
                (profile.appointments
                  ? t(
                      language,
                      `في ${store.name} اختر فرعك واطلب حجز موعدك في العيادة أو لدى الطبيب الذي تريده.`,
                      `At ${store.name}, choose your branch and request an appointment with the clinic or doctor you need.`
                    )
                  : profile.id === 'restaurant' || profile.id === 'buffet'
                    ? t(
                        language,
                        `في ${store.name} تُعدّ أطباقنا بعناية وبأجود المكونات، لتستمتع بمائدة راقية في بيتك.`,
                        `At ${store.name}, our dishes are prepared with care and the finest ingredients for a refined table at home.`
                      )
                    : t(
                        language,
                        `تصفح ${profile.catalogAr} في ${store.name} واختر فرعك الأقرب.`,
                        `Browse ${profile.catalogEn.toLowerCase()} at ${store.name} and choose your nearest branch.`
                      ))}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() =>
                  scrollToSection(profile.appointments ? 'store-booking' : 'store-menu')
                }
                className={`${btnRadius} bg-store-accent px-7 py-3 text-sm font-black text-store-on-accent shadow-lg shadow-store-accent/20 transition hover:bg-store-accent-ink`}
              >
                {design.heroButtonText.trim()
                  ? design.heroButtonText
                  : profile.appointments
                    ? t(language, profile.featuredAr, profile.featuredEn)
                    : t(language, 'اطلب الآن', 'Order now')}
              </button>
              <button
                type="button"
                onClick={() =>
                  scrollToSection(
                    profile.appointments
                      ? siteSectionVisible(siteContent, 'services')
                        ? 'store-site-services'
                        : 'store-branches'
                      : 'store-featured'
                  )
                }
                className="rounded-full border border-white/25 bg-white/5 px-7 py-3 text-sm font-black text-store-on-primary transition hover:border-store-accent hover:text-store-accent-on-primary"
              >
                {profile.appointments
                  ? t(language, siteLabel.exploreAr, siteLabel.exploreEn)
                  : t(language, profile.featuredAr, profile.featuredEn)}
              </button>
            </div>
            {activeBranch && (
              <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-xs font-semibold text-stone-300">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-store-accent" /> {activeBranch.name}
                  {activeBranch.address ? ` · ${activeBranch.address}` : ''}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-store-accent" /> {activeBranch.workingHours}
                </span>
              </div>
            )}
          </div>

          <div className={`relative mx-auto w-full ${layout === 'royal' ? 'max-w-[420px]' : layout === 'pearl' ? 'max-w-[360px]' : 'max-w-[520px]'}`}>
            <div className="absolute -inset-3 rounded-[2rem] border border-store-accent/35" aria-hidden="true" />
            <div className={`relative flex items-center justify-center overflow-hidden bg-store-surface shadow-2xl ${
              layout === 'oasis' ? 'min-h-[320px] rounded-t-[10rem] rounded-b-[1.7rem] sm:min-h-[400px]'
              : layout === 'pearl' ? 'min-h-[220px] rounded-[2rem] shadow-lg sm:min-h-[280px]'
              : layout === 'modern' || layout === 'swiss' ? 'min-h-[320px] rounded-none border border-white/15 sm:min-h-[400px]'
              : layout === 'glass' ? 'min-h-[340px] rounded-[2.2rem] border border-white/40 bg-white/20 backdrop-blur-xl sm:min-h-[440px]'
              : layout === 'clay' ? 'min-h-[320px] rounded-[2.6rem] shadow-[inset_0_-18px_36px_rgb(0_0_0/0.14),inset_0_14px_28px_rgb(255_255_255/0.65),0_28px_50px_rgb(91_58_41/0.25)] sm:min-h-[400px]'
              : layout === 'bento' ? 'min-h-[300px] rounded-[1.2rem] sm:min-h-[380px]'
              : layout === 'orbit' ? 'min-h-[340px] rounded-full sm:min-h-[440px]'
              : 'min-h-[320px] rounded-[1.7rem] sm:min-h-[400px]'
            }`}>
              {heroPickId && featuredProducts.find((i) => i.product.id === heroPickId)?.product.imageDataUrl ? (
                <img
                  src={featuredProducts.find((i) => i.product.id === heroPickId)!.product.imageDataUrl!}
                  alt={featuredProducts.find((i) => i.product.id === heroPickId)!.product.name}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 h-full w-full object-cover"
                />
              ) : siteContent.heroImageUrl ? (
                <img
                  src={siteContent.heroImageUrl}
                  alt={store.name}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 h-full w-full object-cover"
                />
              ) : heroBanner?.imageDataUrl ? (
                <img
                  src={heroBanner.imageDataUrl}
                  alt={heroBanner.title}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 h-full w-full object-cover"
                />
              ) : store.logoDataUrl ? (
                <div className="relative flex h-64 w-64 items-center justify-center rounded-full border border-store-accent/20 bg-white shadow-inner sm:h-80 sm:w-80">
                  <div className="absolute inset-4 rounded-full border border-store-accent/40" />
                  <img
                    src={store.logoDataUrl}
                    alt={store.name}
                    referrerPolicy="no-referrer"
                    className="max-h-[65%] max-w-[65%] object-contain"
                  />
                </div>
              ) : (
                <div className="relative flex h-64 w-64 items-center justify-center rounded-full bg-store-primary shadow-inner sm:h-80 sm:w-80">
                  <div className="absolute inset-4 rounded-full border border-store-accent/50" />
                  <div className="absolute inset-10 rounded-full border border-store-accent/25" />
                  <span className="text-8xl font-black text-store-accent">{store.name.trim().slice(0, 1)}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
      )}

      {/* Interactive premium hero: tapping a featured dish swaps the
          hero scene (growth features, reference cafe site). */}
      {layout !== 'classic' && heroPicks(featuredProducts.map((i) => ({
        id: i.product.id, name: i.product.name, imageUrl: i.product.imageDataUrl ?? '',
        price: i.pricing.discountedPrice, isFeatured: true,
        isAvailable: i.product.isAvailable, isVisibleInStore: i.product.isVisibleInStore,
      }))).length > 1 && (
        <div className="flex flex-wrap justify-center gap-2 bg-store-primary px-4 pb-6">
          {heroPicks(featuredProducts.map((i) => ({
            id: i.product.id, name: i.product.name, imageUrl: i.product.imageDataUrl ?? '',
            price: i.pricing.discountedPrice, isFeatured: true,
            isAvailable: i.product.isAvailable, isVisibleInStore: i.product.isVisibleInStore,
          }))).map((pick) => (
            <button key={pick.id} type="button" onClick={() => setHeroPickId(pick.id)}
              aria-pressed={heroPickId === pick.id}
              className={`rounded-full px-4 py-2 text-xs font-black transition ${heroPickId === pick.id ? 'bg-store-accent text-store-on-accent' : 'border border-white/25 bg-white/5 text-store-on-primary'}`}>
              {pick.name} · {formatCurrency(pick.price, org.currency, language)}
            </button>
          ))}
        </div>
      )}

      {layout === 'orbit' && featuredProducts.length > 1 && (
        <div className="metjar-orbit overflow-hidden bg-store-primary py-5" aria-label={t(language, 'أطباق مميزة تلف', 'Orbiting featured dishes')}>
          <div className="metjar-orbit-track px-4">
            {[...featuredProducts, ...featuredProducts].map((item, i) => (
              <button key={`${item.product.id}-${i}`} type="button" onClick={() => setHeroPickId(item.product.id)}
                className="flex w-44 shrink-0 items-center gap-3 rounded-2xl border border-white/15 bg-white/5 p-2 text-start text-store-on-primary">
                {item.product.imageDataUrl && <img src={item.product.imageDataUrl} alt="" referrerPolicy="no-referrer" className="h-12 w-12 rounded-xl object-cover" />}
                <span className="min-w-0"><b className="block truncate text-xs">{item.product.name}</b>
                <span className="text-[11px] text-store-accent-on-primary">{formatCurrency(item.pricing.discountedPrice, org.currency, language)}</span></span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Waiter call + abandoned cart recovery */}
      {(isFoodBusiness(profile.id) || tableFromSearch(window.location.search)) && activeBranch && (
        <div className="flex justify-center bg-store-surface px-4 pt-6 dark:bg-stone-950">
          <WaiterCallButton org={org} branch={activeBranch} />
        </div>
      )}
      {savedCart && cart.length === 0 && (
        <div className="mx-auto mt-4 flex max-w-[1280px] flex-wrap items-center gap-3 px-4 sm:px-6" role="status">
          <div className="flex flex-1 flex-wrap items-center gap-3 rounded-2xl border-2 border-store-accent/60 bg-store-surface p-4 dark:bg-stone-950">
            <p className="text-sm font-black">
              {t(language, `سلتك السابقة محفوظة: ${savedCart.count} صنف بـ${formatCurrency(savedCart.total, org.currency, language)} — كمّل طلبك؟`,
                `Your previous cart is saved: ${savedCart.count} items.`)}
            </p>
            <button type="button" className="rounded-xl bg-store-accent px-4 py-2 text-sm font-black text-store-on-accent"
              onClick={() => {
                try {
                  const items = JSON.parse(savedCart.itemsJson) as CartLineItem[];
                  setCart(items); setCartOpen(true);
                } catch { /* corrupted save */ }
                clearAbandonedCart(storeSlug); setSavedCart(null);
              }}>
              {t(language, 'استرجع سلتي', 'Restore my cart')}
            </button>
            <button type="button" className="rounded-xl border border-stone-300 px-4 py-2 text-sm font-bold dark:border-stone-700"
              onClick={() => { clearAbandonedCart(storeSlug); setSavedCart(null); }}>
              {t(language, 'تجاهل', 'Dismiss')}
            </button>
          </div>
        </div>
      )}

      {(() => { const rv = readRecentlyViewed(store.slug).map((id) => allBranchProducts.find((i) => i.product.id === id)).filter(Boolean).slice(0, 6); return rv.length > 0 && !profile.appointments ? (
        <div className="mx-auto mt-4 max-w-[1280px] px-4 sm:px-6">
          <p className="text-sm font-black mb-2">{t(language, 'شاهدت مؤخراً', 'Recently viewed')}</p>
          <div className="flex gap-2 overflow-x-auto pb-1">{rv.map((i) => i && (
            <button key={i.product.id} type="button" onClick={() => openProductDetail(i.product)} className="shrink-0 rounded-xl border border-store-accent/40 bg-store-surface px-4 py-2 text-sm font-bold dark:bg-stone-950">{i.product.name} · {formatCurrency(i.pricing.discountedPrice, org.currency, language)}</button>
          ))}</div>
        </div>) : null; })()}

      {/* Branch picker: prominent cards before the catalog, never a
          small buried select. One branch is a fixed fact, several are
          tappable cards; switching clears the cart. */}
      <section
        id="store-branches"
        className={`scroll-mt-32 border-b border-store-accent/20 dark:border-stone-800 ${layout === 'modern' ? 'bg-[#0B1120] text-stone-100' : 'bg-white dark:bg-stone-900'}`}
      >
        <div className="mx-auto max-w-[1280px] px-4 py-10 sm:px-6">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl font-black tracking-tight text-store-accent-ink dark:text-store-accent sm:text-3xl">
                {branches.length > 1
                  ? t(language, 'اختر فرعك', 'Choose your branch')
                  : t(language, 'فرعنا', 'Our branch')}
              </h2>
              <p className="mt-1 text-sm leading-7 text-[#6B6252] dark:text-stone-400">
                {branches.length > 1
                  ? profile.appointments
                    ? t(
                        language,
                        'اختر الفرع الذي تريد الحجز فيه، وسيُرسل طلبك إلى واتساب ذلك الفرع.',
                        'Pick the branch you want to book at; your request goes to that branch on WhatsApp.'
                      )
                    : t(
                        language,
                        'الأسعار والتوفر والعروض تتبع الفرع المختار. تبديل الفرع يفرّغ السلة.',
                        'Prices, availability and offers follow the selected branch. Switching branches clears the cart.'
                      )
                  : t(language, 'معلومات الفرع وساعات العمل وطرق الاستلام.', 'Branch details, hours and fulfillment options.')}
              </p>
            </div>
            {activeBranch && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-store-surface px-4 py-2 text-xs font-black text-store-accent-ink dark:bg-stone-800 dark:text-store-accent">
                <MapPin className="h-4 w-4" />
                {t(language, `الفرع الحالي: ${activeBranch.name}`, `Current branch: ${activeBranch.name}`)}
              </span>
            )}
          </div>

          {branches.length === 0 ? (
            <div className="rounded-[1.4rem] border border-dashed border-amber-300 bg-amber-50 px-6 py-10 text-center dark:border-amber-800 dark:bg-amber-950/30">
              <Clock className="mx-auto h-9 w-9 text-amber-600 dark:text-amber-300" />
              <p className="mt-3 text-base font-black text-amber-800 dark:text-amber-200">
                {t(language, 'لا توجد فروع مفتوحة حالياً', 'No open branches right now')}
              </p>
              <p className="mx-auto mt-1 max-w-md text-sm leading-7 text-amber-700 dark:text-amber-300">
                {t(
                  language,
                  'يمكنك تصفح الصفحة الآن، ويبدأ الطلب عند فتح أحد الفروع.',
                  'You can browse for now; ordering starts once a branch opens.'
                )}
              </p>
            </div>
          ) : (
            <div
              className={`grid grid-cols-1 gap-4 ${branches.length > 1 ? 'sm:grid-cols-2 lg:grid-cols-3' : ''}`}
              role={branches.length > 1 ? 'group' : undefined}
              aria-label={branches.length > 1 ? t(language, 'اختيار الفرع', 'Select branch') : undefined}
            >
              {branches.map((branch) => {
                const selected = branch.id === activeBranch?.id;
                const cardClass = `relative w-full rounded-[1.4rem] border-2 p-5 text-start transition ${
                  selected
                    ? 'border-store-accent bg-store-accent/5 shadow-[0_14px_40px_rgb(23_21_18/0.10)] ring-4 ring-store-accent/15 dark:bg-store-accent/10'
                    : `border-store-accent/20 hover:-translate-y-0.5 hover:border-store-accent/70 dark:border-stone-800 dark:bg-stone-950 ${layout === 'modern' ? 'bg-[#111827]' : 'bg-white'}`
                }`;
                const cardBody = (
                  <>
                    <span className="flex items-start justify-between gap-3">
                      <span className="flex min-w-0 items-center gap-3">
                        <span
                          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${
                            selected
                              ? 'bg-store-accent text-store-on-accent'
                              : 'bg-store-surface text-store-accent-ink dark:bg-stone-800 dark:text-store-accent'
                          }`}
                        >
                          <MapPin className="h-5 w-5" />
                        </span>
                        <span className="min-w-0">
                          <span className={`block truncate text-lg font-black dark:text-white ${layout === 'modern' ? 'text-white' : 'text-store-primary'}`}>
                            {branch.name}
                          </span>
                          {branch.address && (
                            <span className="block truncate text-xs font-semibold text-[#6B6252] dark:text-stone-400">
                              {branch.address}
                            </span>
                          )}
                        </span>
                      </span>
                      {branches.length > 1 && selected ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-store-accent px-3 py-1 text-[11px] font-black text-store-on-accent">
                          <Check className="h-3.5 w-3.5" />
                          {t(language, 'الفرع المختار', 'Selected')}
                        </span>
                      ) : (
                        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-black text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                          <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
                          {t(language, 'مفتوح', 'Open')}
                        </span>
                      )}
                    </span>
                    <span className="mt-4 flex flex-wrap gap-2 text-[11px] font-black">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-store-accent/25 bg-white px-3 py-1.5 text-stone-900 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100">
                        <Clock className="h-3.5 w-3.5 text-store-accent-ink dark:text-store-accent" />
                        {branch.workingHours || t(language, 'مفتوح الآن', 'Open now')}
                      </span>
                      {!profile.appointments && branch.supportsPickup && (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-store-accent/25 bg-white px-3 py-1.5 text-stone-900 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100">
                          <ShoppingBag className="h-3.5 w-3.5 text-store-accent-ink dark:text-store-accent" />
                          {t(language, 'استلام من الفرع', 'Branch pickup')}
                        </span>
                      )}
                      {!profile.appointments && branch.supportsDelivery && (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-store-accent/25 bg-white px-3 py-1.5 text-stone-900 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100">
                          <Truck className="h-3.5 w-3.5 text-store-accent-ink dark:text-store-accent" />
                          {t(language, 'توصيل', 'Delivery')} ·{' '}
                          {formatCurrency(branch.deliveryFee, org.currency, language)}
                        </span>
                      )}
                      {!profile.appointments && !branch.supportsPickup && !branch.supportsDelivery && (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1.5 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                          {t(language, 'الاستلام والتوصيل غير متاحين حالياً', 'Pickup and delivery unavailable')}
                        </span>
                      )}
                      {branch.phone && (
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full border border-store-accent/25 bg-white px-3 py-1.5 text-stone-900 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                          dir="ltr"
                        >
                          <Phone className="h-3.5 w-3.5 text-store-accent-ink dark:text-store-accent" />
                          {branch.phone}
                        </span>
                      )}
                    </span>
                  </>
                );
                return branches.length > 1 ? (
                  <button
                    key={branch.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => switchBranch(branch.id)}
                    className={cardClass}
                  >
                    {cardBody}
                  </button>
                ) : (
                  <div key={branch.id} className={cardClass}>
                    {cardBody}
                  </div>
                );
              })}
            </div>
          )}

          {activeBranch && (
            <div className="mt-5 flex flex-wrap gap-x-8 gap-y-2 text-xs font-bold text-[#6B6252] dark:text-stone-400">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-store-accent-ink dark:text-store-accent" />
                {activeBranch.workingHours} · {t(language, 'مفتوح الآن', 'Open now')}
              </span>
              {!profile.appointments && (
                <span className="inline-flex items-center gap-1.5">
                  <Truck className="h-4 w-4 text-store-accent-ink dark:text-store-accent" />
                  {activeBranch.supportsDelivery
                    ? `${t(language, 'رسم التوصيل', 'Delivery fee')} ${formatCurrency(activeBranch.deliveryFee, org.currency, language)}${activeBranch.supportsPickup ? ` · ${t(language, 'استلام متاح', 'Pickup available')}` : ''}`
                    : activeBranch.supportsPickup
                      ? t(language, 'استلام من الفرع', 'Branch pickup')
                      : t(language, 'التوصيل والاستلام غير متاحين حالياً', 'Delivery and pickup unavailable')}
                </span>
              )}
              {activeBranch.phone && (
                <a
                  href={safeTelHref(activeBranch.phone)}
                  className="inline-flex items-center gap-1.5 hover:text-store-accent-ink dark:hover:text-store-accent"
                  dir="ltr"
                >
                  <Phone className="h-4 w-4 text-store-accent-ink dark:text-store-accent" />
                  {activeBranch.phone}
                </a>
              )}
            </div>
          )}
        </div>
      </section>

      <main className={`mx-auto flex max-w-[1280px] flex-col px-4 py-12 sm:px-6 ${design.spacing === 'tight' ? 'gap-8' : design.spacing === 'roomy' ? 'gap-24' : 'gap-16'}`}>
        {/* Announcements, already filtered to the selected branch */}
        {designSectionVisible(design, 'banners') && activeBanners.length > 0 && (
          <section aria-label={t(language, 'الإعلانات', 'Announcements')} style={{ order: sectionOrder.banners }}>
            <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
              <h2 className="text-2xl font-black tracking-tight text-store-accent-ink dark:text-store-accent">
                {t(language, 'الإعلانات', 'Announcements')}
              </h2>
              {activeBranch && (
                <span className="text-xs font-bold text-[#6B6252] dark:text-stone-400">
                  {t(
                    language,
                    `إعلانات كل الفروع وفرع ${activeBranch.name}`,
                    `All-branch and ${activeBranch.name} announcements`
                  )}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {activeBanners.map((banner) => (
                <button
                  key={banner.id}
                  type="button"
                  onClick={() => handleBannerClick(banner)}
                  className="group relative flex min-h-[190px] items-end overflow-hidden rounded-[1.4rem] bg-store-primary text-start shadow-lg"
                >
                  {banner.imageDataUrl && (
                    <img
                      src={banner.imageDataUrl}
                      alt={banner.title}
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                    />
                  )}
                  <span className="absolute start-4 top-4 z-10 inline-flex items-center gap-1.5 rounded-full bg-store-accent px-3 py-1 text-[11px] font-black text-store-on-accent shadow">
                    <MapPin className="h-3.5 w-3.5" />
                    {bannerScopeLabel(banner)}
                  </span>
                  <div className="relative z-10 w-full bg-gradient-to-t from-black/85 via-black/40 to-transparent p-6 text-white">
                    <h3 className="text-xl font-black">{banner.title}</h3>
                    {banner.description && <p className="mt-1 text-sm text-stone-200">{banner.description}</p>}
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Offers: big cards, discount value and branch scope up front */}
        {designSectionVisible(design, 'offers') && !profile.appointments && activeOffers.length > 0 && (
          <section id="store-offers" className="scroll-mt-32" style={{ order: sectionOrder.offers }}>
            {sectionHeading(
              t(language, 'العروض والخصومات', 'Offers & discounts'),
              activeBranch
                ? t(
                    language,
                    `عروض سارية الآن في فرع ${activeBranch.name}، وقيمة كل خصم ونطاقه موضّحان على بطاقته.`,
                    `Offers live now at ${activeBranch.name}; each card shows its discount value and scope.`
                  )
                : t(language, 'عروض مختارة متاحة الآن.', 'Selected offers available now.')
            )}
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {activeOffers.map((offer) => (
                <div
                  key={offer.id}
                  id={`store-offer-${offer.id}`}
                  className={`relative overflow-hidden rounded-[1.5rem] border-2 bg-store-primary p-7 text-store-on-primary shadow-xl ${
                    highlightedOfferId === offer.id
                      ? 'border-store-accent ring-4 ring-store-accent/50'
                      : 'border-store-accent/40'
                  }`}
                >
                  <div className="pointer-events-none absolute -end-10 -top-10 h-32 w-32 rounded-full bg-store-accent/15 blur-2xl" />
                  <div className="relative flex items-start justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-black text-store-accent-on-primary">
                      <MapPin className="h-3.5 w-3.5" />
                      {offerScopeLabel(offer)}
                    </span>
                    <Tag className="h-7 w-7 shrink-0 text-store-accent" />
                  </div>
                  <div className="relative mt-5 text-4xl font-black leading-tight text-store-accent-on-primary">
                    {offerValueLabel(offer)}
                  </div>
                  <div className="relative mt-2 text-xl font-black">{offer.title}</div>
                  {offer.description && (
                    <p className="relative mt-2 text-sm leading-7 text-stone-300">{offer.description}</p>
                  )}
                  <div className="relative mt-4 flex flex-wrap gap-2 text-[11px] font-bold text-stone-300">
                    <span className="rounded-full bg-white/10 px-3 py-1">
                      {offer.scopeType === 'all_products'
                        ? t(language, `على كل ${profile.catalogAr}`, 'On the whole catalog')
                        : t(language, 'على منتجات محددة', 'On selected products')}
                    </span>
                    {offer.endDate && (
                      <span className="rounded-full bg-white/10 px-3 py-1">
                        {t(language, `حتى ${offer.endDate}`, `Until ${offer.endDate}`)}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Hospital site (محمد 2026-12-26 reference video): about,
            services/departments, doctors with search/profile/book,
            facilities, gallery, FAQ, then the full appointment
            form. No products, no cart. */}
        {profile.appointments && (
          <>
            <SiteSections
              part="info"
              content={siteContent}
              profile={profile}
              language={language}
              orgId={org.id}
              storeName={store.name}
              branch={activeBranch ?? null}
              whatsappNumber={branchWhatsappNumber}
              orderBase={sectionOrder.rest}
              onToast={showToast}
              storeSlug={storeSlug}
            />
            <SiteSections
              part="booking"
              content={siteContent}
              profile={profile}
              language={language}
              orgId={org.id}
              storeName={store.name}
              branch={activeBranch ?? null}
              whatsappNumber={branchWhatsappNumber}
              orderBase={sectionOrder.rest + 10}
              onToast={showToast}
              storeSlug={storeSlug}
            />
          </>
        )}

        {/* Featured + catalog (not for appointment businesses) */}
        {!profile.appointments && (
          <>
        {designSectionVisible(design, 'featured') && (
        <section id="store-featured" className="scroll-mt-32" style={{ order: sectionOrder.featured }}>
          {sectionHeading(
            t(language, profile.featuredAr, profile.featuredEn),
            profile.id === 'restaurant' || profile.id === 'buffet'
              ? t(
                  language,
                  'أطباقنا الرئيسية الأكثر طلباً، محضّرة طازجة كل يوم.',
                  'Our most loved signature dishes, prepared fresh every day.'
                )
              : t(
                  language,
                  `مختارات مميزة من ${profile.catalogAr} في فرعك.`,
                  `Featured picks from ${profile.catalogEn.toLowerCase()} at your branch.`
                )
          )}
          {featuredProducts.length === 0 ? (
            <div className="rounded-[1.4rem] border border-dashed border-store-accent/50 bg-white px-6 py-14 text-center dark:bg-stone-900">
              {profile.barcode ? (
                <Package className="mx-auto h-10 w-10 text-store-accent" />
              ) : (
                <UtensilsCrossed className="mx-auto h-10 w-10 text-store-accent" />
              )}
              <h3 className="mt-4 text-lg font-black">
                {t(language, `${profile.catalogAr} يُجهّز الآن`, `${profile.catalogEn} is being prepared`)}
              </h3>
              <p className="mx-auto mt-2 max-w-md text-sm leading-7 text-[#6B6252] dark:text-stone-400">
                {t(
                  language,
                  `لا توجد عناصر متاحة في هذا الفرع بعد ضمن ${profile.catalogAr}. تابعنا قريباً.`,
                  `Nothing is available at this branch yet in ${profile.catalogEn.toLowerCase()}. Check back soon.`
                )}
              </p>
            </div>
          ) : (
            <>
              <div className={productGridClass}>
                {featuredProducts.map((item) => renderProductCard(item, true))}
              </div>
              <div className="mt-9 text-center">
                <button
                  type="button"
                  onClick={() => scrollToSection('store-menu')}
                  className="rounded-full bg-store-accent px-7 py-3 text-sm font-black text-store-on-accent shadow transition hover:bg-store-accent-ink"
                >
                  {t(language, `عرض ${profile.catalogAr}`, `View ${profile.catalogEn.toLowerCase()}`)}
                </button>
              </div>
            </>
          )}
        </section>

        )}

        {/* Full menu */}
        {designSectionVisible(design, 'menu') && (
        <section id="store-menu" className={`scroll-mt-32 ${layout === 'modern' ? 'lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:items-start lg:gap-8 [&>*:first-child]:lg:col-span-2' : ''}`} style={{ order: sectionOrder.menu }}>
          {sectionHeading(
            t(language, profile.catalogAr, profile.catalogEn),
            profile.barcode
              ? t(
                  language,
                  'اختر تصنيفاً أو ابحث بالاسم أو رقم الباركود.',
                  'Choose a category, or search by name or barcode.'
                )
              : t(
                  language,
                  `اختر تصنيفك المفضل أو ابحث في ${profile.catalogAr}.`,
                  `Choose a category or search ${profile.catalogEn.toLowerCase()}.`
                )
          )}

          <div data-store-search-bar className="rounded-[1.4rem] border border-store-accent/25 bg-white p-3 shadow-sm lg:col-span-2 dark:border-stone-800 dark:bg-stone-900">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="flex gap-2 overflow-x-auto pb-1 md:pb-0" role="tablist" aria-label={t(language, `تصنيفات ${profile.catalogAr}`, `${profile.catalogEn} categories`)}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedCategoryId === 'all'}
                  onClick={() => setSelectedCategoryId('all')}
                  className={`whitespace-nowrap rounded-full px-5 py-2 text-xs font-black transition ${
                    selectedCategoryId === 'all'
                      ? 'bg-store-primary text-store-accent-on-primary'
                      : 'border border-store-accent/20 bg-white hover:border-store-accent dark:border-stone-700 dark:bg-stone-900'
                  }`}
                >
                  {t(language, 'الكل', 'All')}
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={selectedCategoryId === cat.id}
                    onClick={() => setSelectedCategoryId(cat.id)}
                    className={`whitespace-nowrap rounded-full px-5 py-2 text-xs font-black transition ${
                      selectedCategoryId === cat.id
                        ? 'bg-store-primary text-store-accent-on-primary'
                        : 'border border-store-accent/20 bg-white hover:border-store-accent dark:border-stone-700 dark:bg-stone-900'
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
              <div className="relative w-full shrink-0 transition-all duration-300 md:w-64 md:focus-within:w-96">
                <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                <input
                  id="store-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    profile.barcode
                      ? t(language, 'ابحث بالاسم أو رقم الباركود...', 'Search by name or barcode...')
                      : t(language, `ابحث عن ${profile.itemAr}...`, `Search ${profile.catalogEn.toLowerCase()}...`)
                  }
                  className="w-full rounded-full border border-store-accent/20 bg-white py-2.5 pe-4 ps-10 text-sm outline-none transition focus:border-store-accent focus:ring-4 focus:ring-store-accent/15 dark:border-stone-700 dark:bg-stone-900"
                />
                {searchSuggestions(searchQuery, allBranchProducts.map((i) => i.product.name)).length > 0 && (
                  <div className="absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-2xl border border-store-accent/25 bg-white shadow-xl dark:border-stone-700 dark:bg-stone-900" role="listbox" aria-label={t(language, 'اقتراحات البحث', 'Search suggestions')}>
                    {searchSuggestions(searchQuery, allBranchProducts.map((i) => i.product.name)).map((name) => (
                      <button key={name} type="button" role="option" aria-selected="false"
                        onClick={() => setSearchQuery(name)}
                        className="block w-full px-4 py-2.5 text-start text-sm font-bold hover:bg-store-surface dark:hover:bg-stone-800">
                        {name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {isFoodBusiness(profile.id) && catalogAllergens(allBranchProducts.map((i) => i.product.description)).length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-5 lg:col-span-2" role="group"
              aria-label={t(language, 'تصفية المنيو حسب الحساسية', 'Filter menu by allergen')}>
              <span className="text-xs font-black text-amber-700 dark:text-amber-300">
                {t(language, 'حساسية؟ اعرض الأطباق:', 'Allergy? Show dishes:')}
              </span>
              {catalogAllergens(allBranchProducts.map((i) => i.product.description)).map((a) => {
                const excluded = excludedAllergens.includes(a.id);
                return (
                  <button key={a.id} type="button" aria-pressed={excluded}
                    onClick={() => setExcludedAllergens(excluded
                      ? excludedAllergens.filter((x) => x !== a.id)
                      : [...excludedAllergens, a.id])}
                    className={`rounded-full border-2 px-3.5 py-1.5 text-xs font-black transition ${excluded
                      ? 'border-amber-500 bg-amber-400 text-stone-900'
                      : 'border-store-accent/25 bg-white hover:border-amber-400 dark:border-stone-700 dark:bg-stone-900'}`}>
                    {excluded ? '✓ ' : ''}{t(language, `بدون ${a.ar}`, `Without ${a.en.toLowerCase()}`)}
                  </button>
                );
              })}
              {excludedAllergens.length > 0 && (
                <button type="button" onClick={() => setExcludedAllergens([])}
                  className="text-xs font-black text-store-accent-ink underline dark:text-store-accent">
                  {t(language, 'إلغاء التصفية', 'Clear filter')}
                </button>
              )}
            </div>
          )}

          <div className="pt-8 lg:col-span-2">
            {visibleBranchProducts.length === 0 ? (
              <div className="rounded-[1.4rem] border border-dashed border-store-accent/50 bg-white px-6 py-14 text-center dark:bg-stone-900">
                <Search className="mx-auto h-10 w-10 text-store-accent" />
                <h3 className="mt-4 text-lg font-black">
                  {searchQuery.trim() || selectedCategoryId !== 'all' || excludedAllergens.length > 0
                    ? t(language, 'لا نتائج مطابقة', 'No matching results')
                    : t(language, `لا عناصر بعد في ${profile.catalogAr}`, `Nothing yet in ${profile.catalogEn.toLowerCase()}`)}
                </h3>
                <p className="mx-auto mt-2 max-w-md text-sm leading-7 text-[#6B6252] dark:text-stone-400">
                  {searchQuery.trim() || selectedCategoryId !== 'all' || excludedAllergens.length > 0
                    ? profile.barcode
                      ? t(language, 'جرّب اسماً أو رقم باركود آخر، أو اعرض كل التصنيفات.', 'Try another name or barcode, or view all categories.')
                      : t(language, 'جرّب كلمة بحث أخرى أو اعرض كل التصنيفات.', 'Try another search or view all categories.')
                    : t(
                        language,
                        `يظهر ${profile.catalogAr} هنا فور إضافة العناصر وتفعيلها لهذا الفرع.`,
                        `${profile.catalogEn} appears here once items are added and enabled for this branch.`
                      )}
                </p>
                {(searchQuery.trim() || selectedCategoryId !== 'all' || excludedAllergens.length > 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedCategoryId('all');
                      setExcludedAllergens([]);
                    }}
                    className="mt-5 rounded-full bg-store-primary px-6 py-2.5 text-xs font-black text-store-accent-on-primary"
                  >
                    {t(language, `عرض كل ${profile.catalogAr}`, `View all ${profile.catalogEn.toLowerCase()}`)}
                  </button>
                )}
              </div>
            ) : (
              <div className={productGridClass}>
                {visibleBranchProducts.map((item) => renderProductCard(item))}
              </div>
            )}
          </div>
        </section>
        )}

          </>
        )}

        {/* Restaurant plan: table booking + branch maps. */}
        {isFoodBusiness(profile.id) && (
          <RestaurantExtras
            language={language}
            orgId={org.id}
            storeName={store.name}
            profileId={profile.id}
            branches={branches}
            activeBranch={activeBranch ?? null}
            mapUrl={siteContent.mapUrl}
            whatsappFor={(branch) => whatsappNumberForPhone(branch?.phone)}
            orderBase={sectionOrder.rest + 2}
            showTableBooking={optionalSectionEnabled(siteContent, 'tableBooking')}
            showBranchMaps={optionalSectionEnabled(siteContent, 'branchMaps')}
            onToast={showToast}
          />
        )}

        {/* Org-added banner (shape editor) */}
        {designSectionVisible(design, 'banner') && (design.bannerTitle || design.bannerText || design.bannerImageUrl) && (
          <section data-design-section="banner" className="scroll-mt-32 overflow-hidden rounded-[1.7rem] bg-store-primary text-store-on-primary shadow-xl" style={{ order: sectionOrder.banner }}>
            {design.bannerImageUrl && (
              <img src={design.bannerImageUrl} alt={design.bannerTitle} referrerPolicy="no-referrer" className="h-56 w-full object-cover sm:h-72" />
            )}
            {(design.bannerTitle || design.bannerText) && (
              <div className="p-8 text-center sm:p-10">
                {design.bannerTitle && <h2 className="text-3xl font-black">{design.bannerTitle}</h2>}
                {design.bannerText && <p className="mx-auto mt-3 max-w-2xl text-sm leading-8 text-stone-300">{design.bannerText}</p>}
              </div>
            )}
          </section>
        )}

        {/* Org free-text section (shape editor) */}
        {designSectionVisible(design, 'text') && (design.textTitle || design.textBody) && (
          <section data-design-section="text" className="scroll-mt-32 rounded-[1.7rem] border border-store-accent/25 bg-white p-8 shadow-sm dark:border-stone-800 dark:bg-stone-900 sm:p-10" style={{ order: sectionOrder.text }}>
            {design.textTitle && <h2 className="text-center text-3xl font-black text-store-accent-ink dark:text-store-accent">{design.textTitle}</h2>}
            {design.textBody && <p className="mx-auto mt-4 max-w-3xl whitespace-pre-line text-center text-sm leading-8 text-[#6B6252] dark:text-stone-300">{design.textBody}</p>}
          </section>
        )}

        {/* Bakery custom order: occasion cake with a written name etc.
            Opens the branch WhatsApp with a prepared message; no order
            is claimed to be saved in the platform. */}
        {profile.customOrder && optionalSectionEnabled(siteContent, 'customOrder') && (
          <section id="store-custom-order" className="scroll-mt-32" style={{ order: sectionOrder.rest }}>
            {sectionHeading(
              t(language, 'طلب خاص', 'Custom order'),
              t(
                language,
                'كيكة مناسبة باسم مكتوب عليها أو طلب يُجهّز خصيصاً لك؟ املأ التفاصيل وأرسلها إلى فرعك.',
                'An occasion cake with a name written on it, or something made just for you? Fill in the details and send them to your branch.'
              )
            )}
            <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-[0.9fr_1.1fr]">
              <div className="rounded-[1.5rem] bg-store-primary p-7 text-store-on-primary shadow-xl">
                <CakeSlice className="h-10 w-10 text-store-accent" />
                <h3 className="mt-4 text-2xl font-black">
                  {t(language, 'كيكة مناسبتك كما تريدها', 'Your occasion cake, your way')}
                </h3>
                <p className="mt-3 text-sm leading-8 text-stone-300">
                  {t(
                    language,
                    'اختر فرعك من الأعلى، واكتب المناسبة والنص الذي تريده على الكيكة والتاريخ. يصلك التأكيد والسعر من الفرع نفسه.',
                    'Choose your branch above, then write the occasion, the text for the cake, and the date. Confirmation and price come from the branch itself.'
                  )}
                </p>
                {activeBranch && (
                  <div className="mt-6 space-y-2 text-sm font-bold">
                    <div className="flex items-center gap-2">
                      <MapPin className="h-4 w-4 text-store-accent" />
                      {activeBranch.name}
                      {activeBranch.address ? ` · ${activeBranch.address}` : ''}
                    </div>
                    {activeBranch.phone && (
                      <a href={safeTelHref(activeBranch.phone)} className="flex items-center gap-2 hover:text-store-accent-on-primary" dir="ltr">
                        <Phone className="h-4 w-4 text-store-accent" />
                        {activeBranch.phone}
                      </a>
                    )}
                  </div>
                )}
              </div>
              <form
                onSubmit={handleCustomOrderSubmit}
                className="rounded-[1.5rem] border border-store-accent/25 bg-white p-7 shadow-lg dark:border-stone-800 dark:bg-stone-900"
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="custom-occasion" className={formLabelClass}>
                      {t(language, 'المناسبة', 'Occasion')}
                    </label>
                    <input
                      id="custom-occasion"
                      type="text"
                      value={customOrder.occasion}
                      onChange={(e) => setCustomOrder({ ...customOrder, occasion: e.target.value })}
                      placeholder={t(language, 'مثال: زفاف، عيد ميلاد، تخرج', 'e.g. Wedding, birthday, graduation')}
                      className={formInputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="custom-date" className={formLabelClass}>
                      {t(language, 'التاريخ المطلوب', 'Requested date')}
                    </label>
                    <input
                      id="custom-date"
                      type="date"
                      value={customOrder.date}
                      onChange={(e) => setCustomOrder({ ...customOrder, date: e.target.value })}
                      className={`${formInputClass} font-mono-num`}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="custom-cake-text" className={formLabelClass}>
                      {t(language, 'النص المكتوب على الكيكة', 'Text written on the cake')}
                    </label>
                    <input
                      id="custom-cake-text"
                      type="text"
                      value={customOrder.cakeText}
                      onChange={(e) => setCustomOrder({ ...customOrder, cakeText: e.target.value })}
                      placeholder={t(language, 'مثال: مبروك يا محمد', 'e.g. Congratulations')}
                      className={formInputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="custom-name" className={formLabelClass}>
                      {t(language, 'الاسم *', 'Name *')}
                    </label>
                    <input
                      id="custom-name"
                      type="text"
                      required
                      value={customOrder.name}
                      onChange={(e) => setCustomOrder({ ...customOrder, name: e.target.value })}
                      placeholder={t(language, 'اسمك', 'Your name')}
                      className={formInputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="custom-phone" className={formLabelClass}>
                      {t(language, 'الجوال *', 'Phone *')}
                    </label>
                    <input
                      id="custom-phone"
                      type="tel"
                      required
                      value={customOrder.phone}
                      onChange={(e) => setCustomOrder({ ...customOrder, phone: e.target.value })}
                      placeholder="05xxxxxxxx"
                      className={`${formInputClass} font-mono-num`}
                    />
                  </div>
                </div>
                <p role="note" className="mt-5 rounded-xl border border-store-accent/25 bg-store-surface px-4 py-3 text-xs font-semibold leading-6 text-[#6B6252] dark:border-stone-700 dark:bg-stone-950 dark:text-stone-300">
                  {t(
                    language,
                    'إرسال النموذج يفتح واتساب الفرع برسالة جاهزة فقط، ولا يحفظ طلباً في المنصة. التأكيد والسعر من الفرع.',
                    'Submitting only opens the branch WhatsApp with a prepared message; it does not save an order in the platform. Confirmation and price come from the branch.'
                  )}
                </p>
                <button
                  type="submit"
                  disabled={!branchWhatsappNumber && !activeBranch?.phone}
                  className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-store-accent px-7 py-3.5 text-sm font-black text-store-on-accent shadow transition hover:bg-store-accent-ink disabled:opacity-50"
                >
                  {branchWhatsappNumber ? <MessageCircle className="h-5 w-5" /> : <Phone className="h-5 w-5" />}
                  {contactButtonLabel}
                </button>
                {!branchWhatsappNumber && !activeBranch?.phone && (
                  <p className="mt-3 text-center text-xs font-bold text-amber-700 dark:text-amber-300">
                    {t(language, 'لا يوجد رقم تواصل لهذا الفرع حالياً.', 'No contact number for this branch yet.')}
                  </p>
                )}
              </form>
            </div>
          </section>
        )}

        {/* Editable website sections for every business type
            (محمد 2026-12-26): the restaurant/grocery/bakery/pharmacy
            owner adds about, services, team, facilities, photos and
            FAQ from «أقسام موقعك»; booking form included. */}
        {!profile.appointments && (
          <>
            <SiteSections
              part="info"
              content={siteContent}
              profile={profile}
              language={language}
              orgId={org.id}
              storeName={store.name}
              branch={activeBranch ?? null}
              whatsappNumber={branchWhatsappNumber}
              orderBase={isRestaurantStore ? sectionOrder.rest + 10 : sectionOrder.about - 20}
              onToast={showToast}
              storeSlug={storeSlug}
            />
            <SiteSections
              part="booking"
              content={siteContent}
              profile={profile}
              language={language}
              orgId={org.id}
              storeName={store.name}
              branch={activeBranch ?? null}
              whatsappNumber={branchWhatsappNumber}
              orderBase={isRestaurantStore ? sectionOrder.rest + 20 : sectionOrder.about - 10}
              onToast={showToast}
              storeSlug={storeSlug}
            />
          </>
        )}

        {/* About */}
        {designSectionVisible(design, 'about') && Boolean(store.description?.trim()) && (
        <section id="store-about" style={{ order: sectionOrder.about }} className="scroll-mt-32 overflow-hidden rounded-[1.7rem] bg-store-primary text-store-on-primary shadow-xl">
          <div className="grid items-center gap-8 p-8 sm:p-12 lg:grid-cols-[auto_1fr]">
            {store.logoDataUrl ? (
              <img
                src={store.logoDataUrl}
                alt={store.name}
                referrerPolicy="no-referrer"
                className="mx-auto h-36 w-36 rounded-full border border-store-accent/40 bg-white object-contain p-4"
              />
            ) : (
              <div className="mx-auto flex h-36 w-36 items-center justify-center rounded-full border border-store-accent/50 text-6xl font-black text-store-accent">
                {store.name.trim().slice(0, 1)}
              </div>
            )}
            <div className="text-center lg:text-start">
              <div className="text-xs font-black tracking-wide text-store-accent-on-primary">
                {t(language, 'من نحن', 'About us')}
              </div>
              <h2 className="mt-2 text-3xl font-black">{store.name}</h2>
              <p className="mt-4 max-w-3xl text-sm leading-8 text-stone-300">
                {store.description?.trim() ||
                  (profile.id === 'restaurant' || profile.id === 'buffet'
                    ? t(
                        language,
                        `${store.name} وجهتك لمائدة راقية تجمع النكهة الأصيلة والتحضير الطازج وخدمة تليق بضيوفنا في ${activeBranch?.name ?? org.name}.`,
                        `${store.name} is your destination for a refined table of authentic flavor, fresh preparation, and service worthy of our guests.`
                      )
                    : t(
                        language,
                        `${store.name} — ${profile.labelAr} يخدمك في ${activeBranch?.name ?? org.name}.`,
                        `${store.name} — ${profile.labelEn} serving you at ${activeBranch?.name ?? org.name}.`
                      ))}
              </p>
            </div>
          </div>
        </section>
        )}

        <div style={{ order: sectionOrder.contact - 0.5 }} className="text-center">
          <a href={storefrontHelpPath(storeSlug)}
            className="inline-flex items-center gap-2 rounded-full border border-store-accent/40 bg-white px-6 py-3 text-sm font-black text-store-accent-ink shadow-sm transition hover:border-store-accent dark:border-stone-700 dark:bg-stone-900 dark:text-store-accent">
            {t(language, 'مركز المساعدة', 'Help center')}
          </a>
        </div>

        {designSectionVisible(design, 'contact') && (
        <footer id="store-contact" style={{ order: sectionOrder.contact }} className="scroll-mt-32 -mx-4 border-t border-store-accent/20 bg-store-surface dark:border-stone-800 dark:bg-store-primary sm:-mx-6">
        <div className="mx-auto grid max-w-[1280px] gap-10 px-4 py-12 sm:px-6 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="flex items-center gap-3">
              {store.logoDataUrl ? (
                <img
                  src={store.logoDataUrl}
                  alt={store.name}
                  referrerPolicy="no-referrer"
                  className="h-12 w-12 rounded-full bg-white object-contain p-1"
                />
              ) : (
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-store-primary text-lg font-black text-store-accent">
                  {store.name.trim().slice(0, 1)}
                </span>
              )}
              <span className="text-lg font-black">{store.name}</span>
            </div>
            <p className="mt-4 text-sm leading-7 text-[#6B6252] dark:text-stone-400">
              {store.description?.trim() ||
                (profile.id === 'restaurant' || profile.id === 'buffet'
                  ? t(
                      language,
                      'وجبات رئيسية تُحضّر بعناية وتُقدّم بنكهة فاخرة.',
                      'Signature dishes prepared with care and served with a luxurious taste.'
                    )
                  : t(language, `${profile.labelAr} — ${profile.catalogAr}.`, `${profile.labelEn} — ${profile.catalogEn}.`))}
            </p>
          </div>
          <nav aria-label={t(language, 'روابط سريعة', 'Quick links')}>
            <h3 className="font-black">{t(language, 'روابط سريعة', 'Quick links')}</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-[#6B6252] dark:text-stone-400">
              {navItems.map((item) => (
                <li key={item.id}>
                  {'href' in item && item.href ? (
                    <a href={item.href} className="transition hover:text-store-accent-ink dark:hover:text-store-accent">{t(language, item.ar, item.en)}</a>
                  ) : (
                  <button type="button" onClick={() => scrollToSection(item.id)} className="transition hover:text-store-accent-ink dark:hover:text-store-accent">
                    {t(language, item.ar, item.en)}
                  </button>)}
                </li>
              ))}
              {!profile.appointments && (
                <li>
                  <button type="button" onClick={() => setTrackingOpen(true)} className="transition hover:text-store-accent-ink dark:hover:text-store-accent">
                    {t(language, 'تتبع الطلب', 'Track order')}
                  </button>
                </li>
              )}
            </ul>
          </nav>
          <div>
            <h3 className="font-black">{t(language, 'الشؤون القانونية', 'Legal')}</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-[#6B6252] dark:text-stone-400">
              <li className="flex flex-col items-start gap-2.5"><PrivacyTerms /></li>
              {!profile.appointments && (
                <li>{t(language, 'الدفع عند الاستلام', 'Cash on delivery')}</li>
              )}
            </ul>
          </div>
          <div>
            <h3 className="font-black">{t(language, 'اتصل بنا', 'Contact us')}</h3>
            <ul className="mt-4 space-y-3 text-sm text-[#6B6252] dark:text-stone-400">
              {activeBranch?.address && (
                <li className="flex gap-2">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-store-accent-ink dark:text-store-accent" />
                  <span>
                    {activeBranch.name} · {activeBranch.address}
                  </span>
                </li>
              )}
              {activeBranch?.phone && (
                <li>
                  <a href={safeTelHref(activeBranch.phone)} className="flex gap-2 transition hover:text-store-accent-ink" dir="ltr">
                    <Phone className="mt-0.5 h-4 w-4 shrink-0 text-store-accent-ink dark:text-store-accent" />
                    <span>{activeBranch.phone}</span>
                  </a>
                </li>
              )}
              {(siteContent.hoursText || activeBranch?.workingHours) && (
                <li className="flex gap-2">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-store-accent-ink dark:text-store-accent" />
                  <span>{siteContent.hoursText || activeBranch?.workingHours}</span>
                </li>
              )}
              {siteContent.contactEmail && (
                <li>
                  <a href={safeMailtoHref(siteContent.contactEmail)} className="flex gap-2 transition hover:text-store-accent-ink" dir="ltr">
                    <span className="font-black">@</span>
                    <span>{siteContent.contactEmail}</span>
                  </a>
                </li>
              )}
              {siteContent.emergencyPhone && (
                <li>
                  <a href={safeTelHref(siteContent.emergencyPhone)} className="flex gap-2 font-black text-rose-600 transition hover:text-rose-500" dir="ltr">
                    <Phone className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{t(language, 'الطوارئ', 'Emergency')}: {siteContent.emergencyPhone}</span>
                  </a>
                </li>
              )}
            </ul>
          </div>
        </div>
        <div className="border-t border-store-accent/20 py-5 text-center text-xs text-[#6B6252] dark:border-stone-800 dark:text-stone-500">
          © {new Date().getFullYear()} {store.name} · <a href="https://amoal2030.github.io/METJAR" className="font-semibold text-store-accent-ink underline-offset-4 transition hover:text-store-accent-ink hover:underline dark:text-store-accent">{t(language, 'مدعوم بموقعي الإلكتروني', 'Powered by موقعي الإلكتروني')}</a>
        </div>
        </footer>
        )}
      </main>

      {/* Product Detail & Options Modal */}
      <Modal
        isOpen={!profile.appointments && Boolean(activeProductModal)}
        onClose={() => setActiveProductModal(null)}
        title={activeProductModal?.name ?? ''}
        subtitle={
          activeProductModal ? stripGroceryMarkers(stripAllergenMarker(stripBarcodeMarker(activeProductModal.description))) || undefined : undefined
        }
      >
        {activeProductModal && !activeBranch && (
          <div className="space-y-4 text-center py-4">
            <Clock className="mx-auto h-10 w-10 text-store-accent" />
            <p className="text-sm font-bold">
              {t(language, 'لا يوجد فرع مفتوح حالياً', 'No open branch right now')}
            </p>
            <p className="mx-auto max-w-sm text-xs leading-6 text-stone-500 dark:text-stone-400">
              {t(
                language,
                `لا يمكن إضافة العناصر إلى السلة أو إرسال طلب حتى يفتح أحد الفروع. يمكنك تصفح ${profile.catalogAr} الآن والعودة وقت العمل.`,
                `Items cannot be added to the cart or ordered until a branch opens. You can browse ${profile.catalogEn.toLowerCase()} now and come back during working hours.`
              )}
            </p>
            <button
              type="button"
              onClick={() => setActiveProductModal(null)}
              className="rounded-lg bg-store-primary px-5 py-2.5 text-sm font-semibold text-store-on-primary"
            >
              {t(language, `تصفح ${profile.catalogAr}`, `Browse ${profile.catalogEn.toLowerCase()}`)}
            </button>
          </div>
        )}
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
            {productAllergens(activeProductModal.description).length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-300/70 bg-amber-50 px-4 py-3 dark:bg-stone-950">
                <span className="text-xs font-black text-amber-800 dark:text-amber-200">
                  {t(language, 'مكونات الحساسية — يحتوي على:', 'Allergens — contains:')}
                </span>
                {productAllergens(activeProductModal.description).map((id) => (
                  <span key={id} className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[11px] font-black text-stone-900">
                    {allergenLabel(id, language)}
                  </span>
                ))}
              </div>
            )}
            {profile.barcode && productBarcode(activeProductModal.description) && (
              <div className="inline-flex items-center gap-1.5 rounded-full bg-store-surface px-3 py-1.5 text-xs font-bold text-store-accent-ink dark:bg-stone-800 dark:text-store-accent">
                <Barcode className="h-4 w-4" />
                {t(language, 'الباركود', 'Barcode')}:
                <span dir="ltr" className="font-mono-num">
                  {productBarcode(activeProductModal.description)}
                </span>
              </div>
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
                                ? 'border-store-accent bg-store-accent/5 font-semibold'
                                : 'border-stone-200 dark:border-stone-700'
                            }`}
                          >
                            <span className="flex items-center gap-2">
                              <input
                                type={isSingleChoice ? 'radio' : 'checkbox'}
                                name={`opt-${grp.id}`}
                                checked={checked}
                                onClick={() => {
                                  // A checked radio never fires change on
                                  // re-click, so toggling lives on click:
                                  // an optional single choice deselects.
                                  if (isSingleChoice) {
                                    setModalOptions({
                                      ...modalOptions,
                                      [grp.id]: toggleSingleChoiceOption(chosen, ch.id, minSelect),
                                    });
                                  }
                                }}
                                onChange={() => {
                                  if (isSingleChoice) {
                                    // Handled in onClick (deselect support).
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
                                ? 'border-store-accent bg-store-accent/10 font-semibold'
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
              <div className="text-end">
                <div className="text-[11px] text-stone-500">
                  {t(language, 'الإجمالي مع الخيارات', 'Total with options')}
                  {modalPricing && modalQty > 1
                    ? ` · ${formatCurrency(modalPricing.discountedPrice, org.currency, language)} × ${modalQty}`
                    : ''}
                </div>
                <div className="font-mono-num text-base font-black text-store-accent-ink dark:text-store-accent">
                  {formatCurrency(modalTotal, org.currency, language)}
                </div>
              </div>
              <button
                type="button"
                onClick={handleAddToCart}
                className="px-6 py-2.5 rounded-lg bg-store-primary text-store-on-primary text-sm font-semibold"
              >
                {t(language, 'إضافة إلى السلة', 'Add to Cart')}
                {' · '}
                <span className="font-mono-num">
                  {formatCurrency(modalTotal, org.currency, language)}
                </span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Cart & Checkout Drawer (never for appointment businesses) */}
      {!profile.appointments && cartOpen && (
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
                          <div className="text-xs font-mono-num font-semibold mt-1 text-store-accent-ink dark:text-store-accent">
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
                      <div className="rounded-xl border border-store-accent/30 bg-store-accent/5 p-4 space-y-3">
                        <div className="flex items-start gap-2.5 text-xs">
                          <ShieldCheck className="w-4 h-4 text-store-accent-ink dark:text-store-accent shrink-0 mt-0.5" />
                          <div>
                            <div className="font-bold text-store-primary dark:text-white">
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
                          className="w-full py-2.5 px-4 rounded-lg bg-store-accent hover:bg-store-accent-ink disabled:opacity-50 text-store-on-accent text-xs font-semibold flex items-center justify-center gap-2"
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

                        {!eligibility.allowed && (
                          <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 p-3 space-y-2 text-xs">
                            <p className="font-semibold text-amber-900 dark:text-amber-200">
                              {language === 'ar'
                                ? eligibility.messageAr
                                : 'Your email is not verified yet, so this account cannot submit orders. Verify your email or sign in with Google.'}
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {eligibility.reason === 'unverified-email' && (
                                <button type="button" onClick={() => void handleResendVerification()} className="px-3 py-2 rounded-lg bg-amber-600 text-white font-semibold">
                                  {t(language, 'إعادة إرسال رابط التحقق', 'Resend verification link')}
                                </button>
                              )}
                              <button type="button" disabled={authBusy} onClick={() => void handleCustomerGoogleLogin()} className="px-3 py-2 rounded-lg bg-store-accent text-store-on-accent font-semibold disabled:opacity-50">
                                {t(language, 'تسجيل الدخول بحساب Google', 'Sign in with Google')}
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="text-xs font-bold">{t(language, 'طريقة الاستلام', 'Fulfillment Method')}</div>
                        {!branchSupportsAnyFulfillment(activeBranch) && (
                          <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                            {!activeBranch
                              ? t(language, 'لا يوجد فرع مفتوح حالياً، فلا يمكن إرسال الطلب الآن.', 'No open branch right now, so the order cannot be submitted yet.')
                              : t(language, 'هذا الفرع لا يدعم التوصيل ولا الاستلام حالياً، فلا يمكن إرسال الطلب منه.', 'This branch supports neither delivery nor pickup right now, so orders cannot be submitted from it.')}
                          </p>
                        )}
                        <div className="grid grid-cols-2 gap-2">
                          {activeBranch?.supportsPickup && (
                            <button
                              type="button"
                              onClick={() => { setFulfillmentType('pickup'); setCarPickup(false); }}
                              className={`py-2 px-3 rounded-lg border text-xs font-semibold ${
                                fulfillmentType === 'pickup' && !carPickup
                                  ? 'border-store-accent bg-store-accent/10 text-store-accent-ink dark:text-store-accent'
                                  : 'border-stone-200 dark:border-stone-700'
                              }`}
                            >
                              {t(language, 'استلام من الفرع', 'Branch Pickup')}
                            </button>
                          )}
                          {activeBranch?.supportsPickup && (
                            <button
                              type="button"
                              onClick={() => { setFulfillmentType('pickup'); setCarPickup(true); }}
                              className={`py-2 px-3 rounded-lg border text-xs font-semibold ${
                                fulfillmentType === 'pickup' && carPickup
                                  ? 'border-store-accent bg-store-accent/10 text-store-accent-ink dark:text-store-accent'
                                  : 'border-stone-200 dark:border-stone-700'
                              }`}
                            >
                              {t(language, '🚗 استلام من السيارة', '🚗 Car Pickup')}
                            </button>
                          )}
                          {activeBranch?.supportsDelivery && (
                            <button
                              type="button"
                              onClick={() => { setFulfillmentType('delivery'); setCarPickup(false); }}
                              className={`py-2 px-3 rounded-lg border text-xs font-semibold ${
                                fulfillmentType === 'delivery'
                                  ? 'border-store-accent bg-store-accent/10 text-store-accent-ink dark:text-store-accent'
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
                        {customerPhone && <p aria-live="polite" className={`text-xs font-semibold ${checkSaudiPhone(customerPhone).ok ? 'text-emerald-600' : 'text-rose-600'}`}>{language === 'ar' ? checkSaudiPhone(customerPhone).messageAr : checkSaudiPhone(customerPhone).messageEn}</p>}
                        {fulfillmentType === 'delivery' && deliveryAreas.length > 0 && (
                          <div>
                            <label className="mb-1 block text-xs font-bold">{t(language, 'حي التوصيل *', 'Delivery neighborhood *')}</label>
                            <select
                              required
                              value={deliveryAreaName}
                              onChange={(e) => setDeliveryAreaName(e.target.value)}
                              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
                            >
                              <option value="">{t(language, 'اختر حيك…', 'Pick your neighborhood…')}</option>
                              {deliveryAreas.map((area) => (
                                <option key={area.name} value={area.name}>
                                  {area.name} — {t(language, 'رسوم', 'fee')} {formatCurrency(area.fee, org.currency, language)}
                                  {area.minOrder > 0 ? ` · ${t(language, 'حد أدنى', 'min')} ${formatCurrency(area.minOrder, org.currency, language)}` : ''}
                                </option>
                              ))}
                            </select>
                            {selectedArea && deliveryAreaError(selectedArea, cartSubtotalEstimate) && (
                              <p role="alert" className="mt-1 text-xs font-bold text-amber-700 dark:text-amber-300">
                                {deliveryAreaError(selectedArea, cartSubtotalEstimate)}
                              </p>
                            )}
                          </div>
                        )}
                        {fulfillmentType === 'pickup' && carPickup && (
                          <div className="space-y-2">
                            <p className="text-xs font-semibold text-stone-600 dark:text-stone-300">
                              {t(language, 'اطلب من سيارتك وخلّك مكانك؛ عند جاهزية طلبك نوصّله لسيارتك وننبّهك هنا.', 'Order from your car and stay put; we bring it out and alert you here when ready.')}
                            </p>
                            <input
                              type="text"
                              required
                              placeholder={t(language, 'نوع سيارتك ولونها * مثال: كامري بيضاء', 'Your car type & color * e.g. white Camry')}
                              value={carDetails}
                              onChange={(e) => setCarDetails(e.target.value)}
                              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
                            />
                            <input
                              type="text"
                              placeholder={t(language, 'رقم اللوحة (اختياري) يساعدنا نميّز سيارتك', 'Plate number (optional)')}
                              value={carPlate}
                              onChange={(e) => setCarPlate(e.target.value)}
                              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
                            />
                          </div>
                        )}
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
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setPayChoice('cod')}
                            className={`py-2 px-3 rounded-lg border text-xs font-semibold ${payChoice === 'cod' ? 'border-store-accent bg-store-accent/10 text-store-accent-ink dark:text-store-accent' : 'border-stone-200 dark:border-stone-700'}`}
                          >
                            {t(language, 'الدفع عند الاستلام', 'Cash on delivery')}
                          </button>
                          {electronicCheckoutAvailable(store.paymentGateway) && (
                            <button
                              type="button"
                              onClick={() => setPayChoice('electronic')}
                              className={`py-2 px-3 rounded-lg border text-xs font-semibold ${payChoice === 'electronic' ? 'border-store-accent bg-store-accent/10 text-store-accent-ink dark:text-store-accent' : 'border-stone-200 dark:border-stone-700'}`}
                            >
                              {t(language, 'دفع إلكتروني — مدى وApple Pay', 'Electronic payment — mada & Apple Pay')}
                            </button>
                          )}
                        </div>
                        {payChoice === 'electronic' && electronicCheckoutAvailable(store.paymentGateway) && serverCheckoutAvailable(store.paymentGateway) && (
                          <div className="rounded-lg border border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/40 p-3">
                            <p className="text-xs font-bold text-emerald-800 dark:text-emerald-200">
                              {store.paymentGateway?.mode === 'live'
                                ? t(language, 'دفع إلكتروني حقيقي عبر ميسر: يُعاد تسعير طلبك خادمياً، وبيانات بطاقتك تذهب لميسر مباشرة ولا تمر بموقعي الإلكتروني.', 'Real electronic payment via Moyasar: your order is repriced server-side and card data goes directly to Moyasar.')
                                : t(language, 'دفع إلكتروني اختباري عبر خادم موقعي الإلكتروني وميسر: لا خصم حقيقي، واستخدم بطاقات ميسر التجريبية فقط.', 'Server test payment via Moyasar: no real charge; use Moyasar test cards only.')}
                            </p>
                          </div>
                        )}
                        {payChoice === 'electronic' && electronicCheckoutAvailable(store.paymentGateway) && !serverCheckoutAvailable(store.paymentGateway) && (
                          <div className="rounded-lg border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40 p-3 space-y-2">
                            <p className="text-xs font-bold text-amber-800 dark:text-amber-200">
                              {t(language, 'وضع اختبار بوابة ميسر: لن يُخصم من بطاقتك أي مبلغ، ولا تدخل بيانات بطاقة حقيقية.', 'Moyasar test mode: nothing will be charged and do not enter real card details.')}
                            </p>
                            <div className="grid grid-cols-2 gap-2">
                              <button type="button" onClick={() => setTestOutcome('paid_test')} className={`py-2 px-3 rounded-lg border text-xs font-bold ${testOutcome === 'paid_test' ? 'border-emerald-500 bg-emerald-50 text-emerald-700' : 'border-stone-200 bg-white'}`}>
                                {t(language, 'محاكاة نجاح الدفع', 'Simulate payment success')}
                              </button>
                              <button type="button" onClick={() => setTestOutcome('failed')} className={`py-2 px-3 rounded-lg border text-xs font-bold ${testOutcome === 'failed' ? 'border-rose-500 bg-rose-50 text-rose-700' : 'border-stone-200 bg-white'}`}>
                                {t(language, 'محاكاة فشل الدفع', 'Simulate payment failure')}
                              </button>
                            </div>
                          </div>
                        )}
                        {posSettings.coupons.some((c) => c.isActive) && (
                          appliedCoupon ? (
                            <div className="flex items-center gap-2 text-sm">
                              <span className="rounded-full bg-emerald-100 px-3 py-1.5 font-black text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                                {appliedCoupon.coupon.label}: -{formatCurrency(couponDiscount, org.currency, language)}
                              </span>
                              <button type="button"
                                onClick={() => { setAppliedCoupon(null); setCouponCode(''); }}
                                className="rounded-lg border border-rose-300 px-3 py-1.5 font-black text-rose-700">
                                {t(language, 'إزالة الكوبون', 'Remove coupon')}
                              </button>
                            </div>
                          ) : (
                            <div className="flex gap-2">
                              <input
                                type="text"
                                placeholder={t(language, 'كود الكوبون (إن وجد)', 'Coupon code (if any)')}
                                value={couponCode}
                                onChange={(e) => setCouponCode(e.target.value)}
                                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
                              />
                              <button type="button" onClick={() => void applyStoreCoupon()}
                                className="shrink-0 rounded-lg bg-store-primary px-4 py-2 text-sm font-black text-store-on-primary">
                                {t(language, 'تطبيق', 'Apply')}
                              </button>
                            </div>
                          )
                        )}
                        <input
                          type="text"
                          placeholder={t(language, 'ملاحظات على الطلب (اختياري)', 'Order Notes (optional)')}
                          value={orderNotes}
                          onChange={(e) => setOrderNotes(e.target.value)}
                          className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
                        />

                        {checkoutError && (
                          <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
                            {checkoutError}
                          </p>
                        )}
                        <div className="rounded-lg bg-store-surface dark:bg-stone-950 p-3 text-xs space-y-1">
                          <div className="flex justify-between">
                            <span>{t(language, 'المجموع الفرعي', 'Subtotal')}</span>
                            <span className="font-mono-num">{formatCurrency(cartSubtotalEstimate, org.currency, language)}</span>
                          </div>
                          {couponDiscount > 0 && (
                            <div className="flex justify-between font-bold text-emerald-700">
                              <span>{t(language, 'خصم الكوبون', 'Coupon discount')}</span>
                              <span className="font-mono-num">-{formatCurrency(couponDiscount, org.currency, language)}</span>
                            </div>
                          )}
                          <div className="flex justify-between">
                            <span>{t(language, 'رسوم التوصيل', 'Delivery Fee')}</span>
                            <span className="font-mono-num">{formatCurrency(deliveryEstimate, org.currency, language)}</span>
                          </div>
                          <div className="flex justify-between font-bold text-sm pt-1 border-t border-stone-200 dark:border-stone-800">
                            <span>{t(language, 'الإجمالي المتوقع', 'Estimated Total')}</span>
                            <span className="font-mono-num">{formatCurrency(Math.max(0, cartSubtotalEstimate - couponDiscount) + deliveryEstimate, org.currency, language)}</span>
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
                    disabled={placingOrder || !branchSupportsAnyFulfillment(activeBranch) || !eligibility.allowed}
                    className="w-full py-3 rounded-xl bg-store-primary text-store-on-primary text-sm font-bold disabled:opacity-60"
                  >
                    {placingOrder
                      ? <span className="metjar-btn-progress" aria-live="polite">{t(language, 'جاري إرسال الطلب...', 'Submitting order...')}</span>
                      : payChoice === 'electronic'
                        ? serverCheckoutAvailable(store.paymentGateway)
                          ? t(language, 'إنشاء الطلب والانتقال للدفع عبر ميسر', 'Create order and pay via Moyasar')
                          : t(language, 'إرسال الطلب (دفع إلكتروني اختباري)', 'Submit Order (test electronic payment)')
                        : t(language, 'إرسال الطلب (الدفع عند الاستلام)', 'Submit Order (Cash on Delivery)')}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={authBusy || !firebaseReady}
                    onClick={() => void handleCustomerGoogleLogin()}
                    className="w-full py-3 rounded-xl bg-store-accent disabled:opacity-50 text-store-on-accent text-sm font-bold flex items-center justify-center gap-2"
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

      <Modal
        isOpen={Boolean(serverIntent)}
        onClose={() => setServerIntent(null)}
        title={t(language, 'الدفع الإلكتروني عبر ميسر', 'Electronic payment via Moyasar')}
      >
        <div className="space-y-3">
          <p className="text-xs text-stone-500">
            {t(
              language,
              `طلبك ${serverIntent?.orderNumber ?? ''} أُنشئ بعد إعادة تسعيره خادمياً. أكمل الدفع هنا؛ بيانات البطاقة تذهب لميسر مباشرة ولا تمر بموقعي الإلكتروني، ولن يُجهّز الطلب قبل تأكيد الدفع خادمياً.`,
              `Order ${serverIntent?.orderNumber ?? ''} was created after server repricing. Complete payment here; card data goes directly to Moyasar.`
            )}
          </p>
          <div ref={moyasarFormRef} className="mysr-form min-h-40" />
          {checkoutError && <p role="alert" className="text-xs font-semibold text-rose-600">{checkoutError}</p>}
        </div>
      </Modal>

      {!profile.appointments && cart.length > 0 && !cartOpen && (
        <div className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-md">
          <button type="button" onClick={() => setCartOpen(true)} className="w-full rounded-2xl bg-store-primary text-store-on-primary shadow-2xl px-5 py-4 text-sm font-black flex items-center justify-between">
            <span>{t(language, `إتمام الطلب (${cartCount})`, `Checkout (${cartCount})`)}</span>
            <span className="font-mono-num">{formatCurrency(cartSubtotalEstimate, org.currency, language)}</span>
          </button>
        </div>
      )}
      {readyBanner && (
        <div role="alert" className="fixed inset-x-3 top-3 z-[60] mx-auto max-w-md rounded-2xl bg-emerald-600 text-white shadow-2xl p-4 flex items-center gap-3">
          <span className="text-2xl" aria-hidden>🔔</span>
          <button type="button" className="flex-1 text-start" onClick={() => { setTrackingQuery(readyBanner.orderNumber); setTrackingOpen(true); setReadyBanner(null); }}>
            <span className="block font-black">{t(language, 'طلبك جاهز!', 'Your order is ready!')}</span>
            <span className="block text-xs opacity-90">{readyAlertTextAr(readyBanner)}</span>
          </button>
          <button type="button" aria-label={t(language, 'إغلاق التنبيه', 'Dismiss')} className="rounded-full bg-white/20 px-2 py-1 text-xs font-bold" onClick={() => setReadyBanner(null)}>✕</button>
        </div>
      )}

      {/* Order Tracking & My Orders Modal */}
      <Modal
        isOpen={!profile.appointments && trackingOpen}
        onClose={() => setTrackingOpen(false)}
        title={t(language, 'متابعة الطلبات وسجل العميل', 'Order Tracking & My Orders')}
      >
        <div className="space-y-4">
          {!session ? (
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-store-surface dark:bg-stone-950 p-4 space-y-3 text-center">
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
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-store-accent disabled:opacity-50 text-store-on-accent text-xs font-semibold"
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
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-store-accent-ink dark:text-store-accent">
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

              <button
                type="button"
                onClick={() => void toggleReadyAlert()}
                className={`w-full rounded-xl px-4 py-3 text-sm font-black ${readyAlertOn ? 'bg-emerald-600 text-white' : 'border border-stone-300 dark:border-stone-700'}`}
              >
                {readyAlertOn
                  ? t(language, '🔔 تنبيه «طلبك جاهز» مفعّل — يرن جوالك عند جاهزية طلبك', '🔔 Ready alert on — your phone rings when your order is ready')
                  : t(language, 'فعّل تنبيه «طلبك جاهز» — بدون بيجر', 'Turn on the «order ready» alert — no pager needed')}
              </button>
              <p className="text-[11px] text-stone-500">
                {t(language, 'اترك الصفحة مفتوحة وارجع لجلستك؛ عند جاهزية طلبك يصلك صوت واهتزاز وتنبيه هنا.', 'Keep this page open and return to your seat; you get a sound, vibration and alert here when ready.')}
              </p>

              <ReviewPrompt store={store} orders={myOrders} />
              {loyaltyCard && (
                <div className="rounded-2xl bg-store-primary text-store-on-primary p-4 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold opacity-80">{t(language, 'بطاقة ولائك في هذا المتجر', 'Your loyalty card here')}</div>
                      <div className="text-2xl font-black">{loyaltyCard.balance} {t(language, 'نقطة', 'points')}</div>
                      <div className="text-xs opacity-90">
                        {t(language, `قيمتها ${formatCurrency(loyaltyCard.valueSar, org.currency, language)}`, `Worth ${formatCurrency(loyaltyCard.valueSar, org.currency, language)}`)}
                        {loyaltyCard.pendingEarn > 0 && t(language, ` · +${loyaltyCard.pendingEarn} قيد الإضافة بعد اكتمال طلبك`, ` · +${loyaltyCard.pendingEarn} pending`)}
                      </div>
                      <div className="text-[11px] opacity-80">
                        {loyaltyCard.pointsToRedeem > 0
                          ? t(language, `باقي ${loyaltyCard.pointsToRedeem} نقطة ويفتح لك الاستبدال خصماً.`, `${loyaltyCard.pointsToRedeem} more points to unlock redemption.`)
                          : t(language, 'تقدر تستبدل نقاطك خصماً عند الكاشير.', 'You can redeem your points at the cashier.')}
                      </div>
                    </div>
                    {loyaltyQr && <img src={loyaltyQr} alt={t(language, 'رمز بطاقة الولاء', 'Loyalty card code')} className="h-24 w-24 rounded-xl bg-white p-1" />}
                  </div>
                  <p className="text-[11px] opacity-80">{t(language, 'أرِ الرمز للكاشير فيمسحه ويعرف نقاطك برقم جوالك.', 'Show the code to the cashier to find your points by mobile.')}</p>
                </div>
              )}

              <div className="pt-3 border-t border-stone-200 dark:border-stone-800 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-store-primary dark:text-white">
                  <History className="w-4 h-4 text-store-accent-ink dark:text-store-accent" />
                  <span>{t(language, 'سجل طلباتي في هذا المتجر', 'My Order History')}</span>
                </div>
                {myOrders.length === 0 ? (
                  <p className="text-xs text-stone-500">
                    {t(language, 'لا توجد طلبات مسجلة لحسابك في هذا المتجر بعد.', 'No orders placed by your account in this store yet.')}
                  </p>
                ) : (
                  <div className="space-y-2 max-h-52 overflow-y-auto">
                    {myOrders.map((ord) => (
                      <div key={ord.id} className="space-y-1">
                      <button
                        type="button"
                        onClick={() => setTrackingQuery(ord.orderNumber)}
                        className="w-full text-start p-3 rounded-lg border border-stone-200 dark:border-stone-800 hover:border-store-accent flex items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <div className="font-mono-num font-bold">{ord.orderNumber}</div>
                          <div className="text-stone-500">{ord.branchName} · {formatDateTime(ord.createdAt, language)}</div>
                        </div>
                        <div className="text-end">
                          <div className="font-semibold text-store-accent-ink dark:text-store-accent">{ORDER_STATUS_LABELS[ord.status][language]}</div>
                          <div className="font-mono-num font-bold">{formatCurrency(ord.grandTotal, org.currency, language)}</div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => reorder(ord)}
                        className="w-full rounded-lg bg-store-primary px-3 py-2 text-xs font-black text-store-on-primary"
                      >
                        {t(language, 'إعادة طلب هذه السلة بضغطة', 'Reorder this basket')}
                      </button>
                      </div>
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
