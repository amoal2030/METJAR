import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, ArrowLeftRight, Banknote, Building2, Camera, Check, Clock,
  CreditCard, FileText, Gift, HandCoins, Image as ImageIcon, KeyRound,
  MessageCircle, Minus, PackagePlus, PauseCircle, Plus, Printer, Settings2,
  TicketPercent, UserPlus, Users, X,
  RotateCcw, ScanBarcode, Search, ShoppingCart, Trash2, Wallet,
} from 'lucide-react';
import { useTheme } from '../../../contexts/ThemeContext';
import { usePlatform } from '../../../contexts/PlatformContext';
import { useToast } from '../../../contexts/ToastContext';
import type { Order, Organization, Product, StoreProfile } from '../../../types/metjar';
import { formatCurrency, t } from '../../../utils/i18n';
import { productBarcode, resolveBusinessType, stripBarcodeMarker } from '../../../services/businessTypes';
import { stripAllergenMarker } from '../../../services/restaurantPlan';
import {
  adjustStockDescription, changeDue, creditSettlementNote, isCreditPending,
  isLowStock, isOutOfStock, parsePosMarker, posNotes, posTerms, productCost,
  productStock, productTaxPercent, productUnit, shiftTotals, smartSearchMatch,
  stripGroceryMarkers, unitLabel, withCostTaxMarkers, withStockMarkers,
  type PosOrderType, type PosPayment,
} from '../../../services/groceryPos';
import {
  buildReturnDraft, cashierNames, creditReminderWhatsAppUrl, creditSettledLabelAr,
  creditSummary, exchangeDifferenceLabelAr, invoiceKindLabelAr, invoiceWhatsAppUrl,
  purchaseError, purchaseStockDeltas, purchaseTotal, returnableQty, searchInvoices,
  supplierError, EMPTY_INVOICE_FILTERS,
  type InvoiceKindFilter, type Purchase, type PurchaseLine, type ReturnLineRequest,
  type Supplier,
} from '../../../services/posPhase2';
import {
  autoPrintKey, autoPrintedKey, heldInvoicesKey, mixedPaymentError,
  orderReceiptLines, ordersToAutoPrint, parseHeldInvoices, parsePrintedIds,
  posCartTotals, posOrderTypeOptions, printOrderReceipt, printReceipt,
  type HeldInvoice,
} from '../../../services/posCashier';
import {
  couponFormError, couponUses, creditAccounts, decodePosSettings,
  discountNeedsPin, encodePosSettings, evaluateCoupon, evaluateRedeem,
  expensesTotal, findCouponByHash, generateCouponCode, hashCouponCode,
  hashManagerPin, isCashierOnly, loyaltyBalance, parseShiftExpenses, phoneKey,
  pinFormatError, pointsForAmount, varianceLabelAr, verifyManagerPin,
  zClosing, type InvoicePaperSize, type PosCoupon, type PosSettings,
  type ShiftExpense,
} from '../../../services/posPhase3';
import { computeProductBranchPricing } from '../../../services/pricingEngine';
import { primaryBranchId } from '../../../services/branchAvailability';
import {
  createAppointmentRequest, createServiceRequest, fetchPosPrivateSettings,
  saveCustomerDoc, savePosPrivateSettings, saveProductDoc, savePurchaseDoc,
  saveShiftRecordDoc, saveSupplierDoc, subscribeOrgServiceRequests,
  subscribePurchases, subscribeSuppliers,
  type ServiceRequest,
} from '../../../services/firestoreDataService';
import {
  posAccess, posRequestDetails, posRequestUrl, posStatusLabelAr,
} from '../../../services/serviceRequests';
import { generateId } from '../../../services/storageService';
import { addonGroupBounds, optionGroupBounds } from '../../../services/pricingEngine';
import { mapFirebaseErrorToArabic, posSaleErrorToastAr } from '../../../services/firebaseErrors';
import { GroceryTools } from './GroceryTools';

/**
 * Built-in POS cashier for EVERY activity (محمد 2026-12-27), each
 * with its own wording: grocery/pharmacy sell by barcode, a
 * restaurant sells meals, a hospital bills a visit at reception.
 * A sale is a real order walked to completed, so stock sync, orders
 * and reports all see it. External systems (Foodics/Qoyod/Rewaa)
 * are NOT linked here — that needs their API + an agreement.
 */

const inputClass =
  'w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-[#C9A227] focus:ring-4 focus:ring-[#C9A227]/15 dark:border-stone-700 dark:bg-stone-950';
const labelClass = 'mb-1 block text-xs font-black text-stone-600 dark:text-stone-300';
const cardClass =
  'rounded-2xl border border-[#E8E0CF] bg-white p-4 shadow-sm dark:border-stone-700 dark:bg-stone-900';

interface Shift {
  id: string; openedAt: string; openingCash: number; cashier: string;
  /** Drawer expenses during the shift (phase 3, this device). */
  expenses?: ShiftExpense[];
}
interface CartLine {
  /** product + exact selections: same pizza, different size = own line. */
  key: string;
  productId: string;
  qty: number;
  selectedOptionChoices: Record<string, string[]>;
  selectedAddonIds: Record<string, string[]>;
  /** Base/branch price + chosen option/add-on prices, for display. */
  unitPrice: number;
  selectionLabels: string[];
  /** Cashier discount on this line alone (input value, SAR). */
  itemDiscount: string;
  /** Manual unit price (phase 3, PIN-gated for employees); '' = catalog. */
  priceOverride?: string;
}

const PosCashierInner: React.FC<{ org: Organization; store: StoreProfile }> = ({ org, store }) => {
  const { language } = useTheme();
  const { db, session, placeCustomerOrder, createPosReturnOrder, updateOrderStatus, updateStoreProfile } = usePlatform();
  const isManager = session?.role === 'organization_manager' || session?.role === 'platform_admin';
  const posSettings = useMemo(
    () => decodePosSettings(store.palette.posJson),
    [store.palette.posJson]
  );
  const { showToast } = useToast();
  const profile = resolveBusinessType(org.businessType);
  const terms = posTerms(profile.id);
  const isHospital = profile.appointments;

  const branches = db.branches.filter(
    (b) => b.orgId === org.id && b.status === 'open' &&
      (session?.role === 'organization_manager' || !session?.branchIds.length || session.branchIds.includes(b.id))
  );
  const [branchId, setBranchId] = useState('');
  const branch = branches.find((b) => b.id === branchId) ?? branches[0];
  const products = useMemo(
    () => db.products.filter((p) => p.orgId === org.id && p.isVisibleInStore),
    [db.products, org.id]
  );

  const [query, setQuery] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discount, setDiscount] = useState('');
  const [payment, setPayment] = useState<PosPayment>('cash');
  const [tendered, setTendered] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [selling, setSelling] = useState(false);
  // Product with options/add-ons: easy Arabic choice sheet first
  // (محمد 2026-12-29: size was required but POS never asked).
  const [pendingProduct, setPendingProduct] = useState<Product | null>(null);
  const [pendingOptions, setPendingOptions] = useState<Record<string, string[]>>({});
  const [pendingAddons, setPendingAddons] = useState<Record<string, string[]>>({});
  const [lastSale, setLastSale] = useState<Order | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  // Phase 1: category filter, order type/table, mixed payment,
  // held invoices + auto-print (both saved on this device).
  const [categoryId, setCategoryId] = useState('all');
  const orderTypeOptions = posOrderTypeOptions(profile.id);
  const [orderType, setOrderType] = useState<PosOrderType>(orderTypeOptions[0].id);
  const [tableNo, setTableNo] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [cashAmount, setCashAmount] = useState('');
  const [cardAmount, setCardAmount] = useState('');
  const [autoPrint, setAutoPrint] = useState(false);
  // Phase 2: credit due date + exchange link (return awaiting a
  // replacement sale, linked by the sale marker's ofOrder).
  const [dueDate, setDueDate] = useState('');
  const [exchangeLink, setExchangeLink] = useState<{
    returnOrderId: string; returnOrderNumber: string; amount: number; originalNumber: string;
  } | null>(null);
  const [held, setHeld] = useState<Array<HeldInvoice<CartLine>>>([]);
  // Phase 3: manager PIN (private doc, device fallback until the
  // prepared rules are approved), coupon + loyalty in the cart.
  const pinDeviceKey = `metjar-pos-pin-${org.id}`;
  const [pinHash, setPinHash] = useState('');
  const [pinSource, setPinSource] = useState<'cloud' | 'device' | 'none'>('none');
  const [pinPrompt, setPinPrompt] = useState<{ label: string; onOk: () => void } | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const cloud = await fetchPosPrivateSettings(org.id);
        if (cancelled) return;
        if (cloud?.managerPinHash) {
          setPinHash(cloud.managerPinHash);
          setPinSource('cloud');
          return;
        }
      } catch { /* prepared rules not published yet: device fallback */ }
      try {
        const local = localStorage.getItem(pinDeviceKey) ?? '';
        if (!cancelled && local) { setPinHash(local); setPinSource('device'); }
      } catch { /* ignore */ }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [org.id]);
  /** Gate an action behind the manager PIN (manager passes directly). */
  const requirePin = (label: string, onOk: () => void) => {
    if (isManager) { onOk(); return; }
    if (!pinHash) {
      showToast(t(language,
        'رمز المدير غير مضبوط بعد؛ اطلب من مدير المؤسسة ضبطه من «إعدادات الكاشير والفاتورة» أسفل هذه الصفحة، أو نفّذ هذا الإجراء بحساب المدير.',
        'Manager PIN is not set yet; ask the organization manager to set it in cashier settings.'), 'error');
      return;
    }
    setPinInput('');
    setPinPrompt({ label, onOk });
  };
  const confirmPin = async () => {
    if (!pinPrompt || pinBusy) return;
    setPinBusy(true);
    try {
      const ok = await verifyManagerPin(pinInput.trim(), pinHash);
      if (!ok) {
        showToast(t(language, 'رمز المدير غير صحيح؛ حاول مجدداً.', 'Wrong manager PIN.'), 'error');
        return;
      }
      const { onOk } = pinPrompt;
      setPinPrompt(null);
      setPinInput('');
      onOk();
    } finally {
      setPinBusy(false);
    }
  };
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ coupon: PosCoupon; discount: number } | null>(null);
  const [redeemPointsInput, setRedeemPointsInput] = useState('');
  const [appliedRedeem, setAppliedRedeem] = useState<{ points: number; discount: number } | null>(null);
  const [priceEditKey, setPriceEditKey] = useState('');
  const [priceEditValue, setPriceEditValue] = useState('');
  useEffect(() => {
    try {
      setAutoPrint(localStorage.getItem(autoPrintKey(org.id)) === '1');
      setHeld(parseHeldInvoices<CartLine>(localStorage.getItem(heldInvoicesKey(org.id))));
    } catch { /* device storage unavailable */ }
  }, [org.id]);
  const saveHeld = (next: Array<HeldInvoice<CartLine>>) => {
    setHeld(next);
    try { localStorage.setItem(heldInvoicesKey(org.id), JSON.stringify(next)); } catch { /* ignore */ }
  };
  const toggleAutoPrint = (enabled: boolean) => {
    setAutoPrint(enabled);
    try { localStorage.setItem(autoPrintKey(org.id), enabled ? '1' : '0'); } catch { /* ignore */ }
    window.dispatchEvent(new Event('metjar-pos-autoprint'));
    showToast(t(language,
      enabled
        ? 'الطباعة التلقائية مفعّلة على هذا الجهاز: فاتورة الكاشير وطلبات الموقع الجديدة تُطبع تلقائياً.'
        : 'الطباعة التلقائية مطفأة على هذا الجهاز؛ زر الطباعة اليدوي يعمل دائماً.',
      enabled ? 'Auto-print on for this device.' : 'Auto-print off; manual print always works.'),
    'success');
  };
  const categories = useMemo(
    () => db.categories
      .filter((c) => c.orgId === org.id && c.isVisible)
      .sort((a, b) => a.sortOrder - b.sortOrder),
    [db.categories, org.id]
  );

  // Shift / cash drawer (this device; totals from real POS orders).
  const shiftKey = `metjar-pos-shift-${org.id}-${branch?.id ?? ''}`;
  const [shift, setShift] = useState<Shift | null>(null);
  const [openingCash, setOpeningCash] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseReason, setExpenseReason] = useState('');
  const [countedCash, setCountedCash] = useState('');
  const [countedCard, setCountedCard] = useState('');
  useEffect(() => {
    try {
      const raw = localStorage.getItem(shiftKey);
      setShift(raw ? (JSON.parse(raw) as Shift) : null);
    } catch { setShift(null); }
  }, [shiftKey]);
  const totals = useMemo(
    () => (shift ? shiftTotals(db.orders.filter((o) => o.orgId === org.id), shift.id) : null),
    [db.orders, org.id, shift]
  );

  const priceOf = (p: Product) => {
    const override = db.branchOverrides.find(
      (o) => o.orgId === org.id && o.branchId === branch?.id && o.productId === p.id
    );
    return override?.customPrice ?? p.basePrice;
  };
  const availableInBranch = (p: Product) => {
    if (!p.isAvailable || isOutOfStock(p.description)) return false;
    const override = db.branchOverrides.find(
      (o) => o.orgId === org.id && o.branchId === branch?.id && o.productId === p.id
    );
    return override ? override.isAvailable : true;
  };

  const matches = useMemo(() => {
    const inCategory = (p: Product) => categoryId === 'all' || p.categoryId === categoryId;
    if (!query.trim()) return products.filter((p) => inCategory(p) && availableInBranch(p)).slice(0, 48);
    return products
      .filter((p) => inCategory(p) && smartSearchMatch(
        query,
        `${p.name} ${stripGroceryMarkers(stripAllergenMarker(stripBarcodeMarker(p.description)))}`,
        productBarcode(p.description)
      ))
      .slice(0, 48);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, products, branch?.id, db.branchOverrides, categoryId]);

  const optionGroupsOf = (product: Product) =>
    [...new Set(product.optionGroupIds)]
      .map((id) => db.optionGroups.find((g) => g.id === id && g.orgId === org.id))
      .filter((g): g is NonNullable<typeof g> => Boolean(g));
  const addonGroupsOf = (product: Product) =>
    [...new Set(product.addonGroupIds)]
      .map((id) => db.addonGroups.find((g) => g.id === id && g.orgId === org.id))
      .filter((g): g is NonNullable<typeof g> => Boolean(g));
  const hasChoices = (product: Product) =>
    optionGroupsOf(product).length > 0 || addonGroupsOf(product).length > 0;

  const addLine = (
    product: Product,
    selectedOptionChoices: Record<string, string[]>,
    selectedAddonIds: Record<string, string[]>
  ) => {
    const labels: string[] = [];
    let extras = 0;
    for (const group of optionGroupsOf(product)) {
      for (const choiceId of selectedOptionChoices[group.id] ?? []) {
        const choice = group.choices.find((c) => c.id === choiceId);
        if (choice) { labels.push(`${group.name}: ${choice.label}`); extras += choice.priceDelta; }
      }
    }
    for (const group of addonGroupsOf(product)) {
      for (const itemId of selectedAddonIds[group.id] ?? []) {
        const item = group.items.find((i) => i.id === itemId);
        if (item) { labels.push(`${group.name}: ${item.label}`); extras += item.price; }
      }
    }
    const key = [
      product.id,
      ...Object.entries(selectedOptionChoices).sort().map(([g, ids]) => `${g}=${[...ids].sort().join(',')}`),
      ...Object.entries(selectedAddonIds).sort().map(([g, ids]) => `${g}=${[...ids].sort().join(',')}`),
    ].join('|');
    const stock = productStock(product.description);
    const inCart = cart.filter((l) => l.productId === product.id).reduce((n, l) => n + l.qty, 0);
    if (stock !== null && inCart + 1 > stock) {
      showToast(t(language, `المتبقي من «${product.name}» ${stock} فقط.`, 'Not enough stock.'), 'error');
      return false;
    }
    setCart((prev) => {
      const line = prev.find((l) => l.key === key);
      return line
        ? prev.map((l) => (l.key === key ? { ...l, qty: l.qty + 1 } : l))
        : [...prev, {
            key, productId: product.id, qty: 1,
            selectedOptionChoices, selectedAddonIds,
            unitPrice: Math.round((priceOf(product) + extras) * 100) / 100,
            selectionLabels: labels,
            itemDiscount: '',
          }];
    });
    setQuery(''); searchRef.current?.focus();
    return true;
  };

  const addToCart = (product: Product) => {
    if (!availableInBranch(product)) {
      showToast(t(language, `«${product.name}» غير متاح أو نفد من المخزون.`, 'Unavailable or out of stock.'), 'error');
      return;
    }
    if (hasChoices(product)) {
      setPendingProduct(product);
      setPendingOptions({});
      setPendingAddons({});
      return;
    }
    addLine(product, {}, {});
  };

  const togglePending = (
    kind: 'option' | 'addon', groupId: string, choiceId: string, maxSelect: number
  ) => {
    const setter = kind === 'option' ? setPendingOptions : setPendingAddons;
    setter((prev) => {
      const current = prev[groupId] ?? [];
      if (current.includes(choiceId)) {
        return { ...prev, [groupId]: current.filter((id) => id !== choiceId) };
      }
      if (maxSelect === 1) return { ...prev, [groupId]: [choiceId] };
      if (maxSelect > 1 && current.length >= maxSelect) {
        showToast(t(language, `يمكنك اختيار ${maxSelect} كحد أقصى هنا.`, `Choose at most ${maxSelect} here.`), 'error');
        return prev;
      }
      return { ...prev, [groupId]: [...current, choiceId] };
    });
  };

  const pendingMissing = pendingProduct
    ? [
        ...optionGroupsOf(pendingProduct)
          .filter((g) => (pendingOptions[g.id]?.length ?? 0) < optionGroupBounds(g).minSelect)
          .map((g) => g.name),
        ...addonGroupsOf(pendingProduct)
          .filter((g) => (pendingAddons[g.id]?.length ?? 0) < addonGroupBounds(g).minSelect)
          .map((g) => g.name),
      ]
    : [];
  const pendingExtras = pendingProduct
    ? optionGroupsOf(pendingProduct).reduce((sum, g) => sum +
        (pendingOptions[g.id] ?? []).reduce((n, id) =>
          n + (g.choices.find((c) => c.id === id)?.priceDelta ?? 0), 0), 0) +
      addonGroupsOf(pendingProduct).reduce((sum, g) => sum +
        (pendingAddons[g.id] ?? []).reduce((n, id) =>
          n + (g.items.find((i) => i.id === id)?.price ?? 0), 0), 0)
    : 0;

  const confirmPending = () => {
    if (!pendingProduct) return;
    if (pendingMissing.length > 0) {
      showToast(
        t(language,
          `اختر ${pendingMissing.map((n) => `«${n}»`).join(' و')} لمنتج «${pendingProduct.name}» قبل الإضافة.`,
          'Choose the required options first.'),
        'error'
      );
      return;
    }
    if (addLine(pendingProduct, pendingOptions, pendingAddons)) {
      setPendingProduct(null);
      setPendingOptions({});
      setPendingAddons({});
    }
  };

  const onSearchEnter = () => {
    const code = query.trim().toLowerCase();
    const exact = products.find((p) => productBarcode(p.description).toLowerCase() === code);
    if (exact) { addToCart(exact); return; }
    if (matches.length === 1) addToCart(matches[0]);
  };

  // Camera barcode scan where the browser supports BarcodeDetector.
  const videoRef = useRef<HTMLVideoElement>(null);
  const [scanning, setScanning] = useState(false);
  const stopScan = () => {
    const stream = videoRef.current?.srcObject as MediaStream | null;
    stream?.getTracks().forEach((track) => track.stop());
    setScanning(false);
  };
  const startScan = async () => {
    const Detector = (window as unknown as { BarcodeDetector?: new () => { detect: (v: HTMLVideoElement) => Promise<Array<{ rawValue: string }>> } }).BarcodeDetector;
    if (!Detector || !navigator.mediaDevices?.getUserMedia) {
      showToast(t(language, 'كاميرا المسح غير مدعومة في هذا المتصفح؛ استخدم قارئ باركود أو اكتب الرقم.', 'Camera scanning is not supported here; use a scanner or type the code.'), 'error');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      setScanning(true);
      requestAnimationFrame(async () => {
        if (!videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        const detector = new Detector();
        const tick = async () => {
          if (!videoRef.current?.srcObject) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes[0]?.rawValue) {
              const found = products.find(
                (p) => productBarcode(p.description) === codes[0].rawValue.trim()
              );
              stopScan();
              if (found) addToCart(found);
              else showToast(t(language, `باركود ${codes[0].rawValue} غير موجود في منتجاتك.`, 'Barcode not in your catalog.'), 'error');
              return;
            }
          } catch { /* keep scanning */ }
          requestAnimationFrame(tick);
        };
        void tick();
      });
    } catch {
      showToast(t(language, 'تعذر فتح الكاميرا؛ اسمح بها أو استخدم قارئ باركود.', 'Camera unavailable.'), 'error');
    }
  };
  useEffect(() => () => stopScan(), []);

  const cartDetailed = cart
    .map((line) => ({ line, product: products.find((p) => p.id === line.productId) }))
    .filter((x): x is { line: CartLine; product: Product } => Boolean(x.product));
  // Totals mirror the pricing engine exactly (offers, per-item
  // discount, invoice discount, then org taxPercent on the net), so
  // what the cashier collects is what the order carries.
  const branchIsPrimary = !branch ||
    primaryBranchId(db.branches.filter((b) => b.orgId === org.id)) === branch.id;
  const cartLinesForTotals = cartDetailed.map(({ line, product }) => {
    const override = line.priceOverride !== undefined && line.priceOverride !== ''
      ? Number(line.priceOverride)
      : NaN;
    const hasOverride = Number.isFinite(override) && override >= 0;
    return {
      unitPrice: hasOverride ? Math.max(line.unitPrice, override) : line.unitPrice,
      discountedUnitPrice: hasOverride
        ? override
        : computeProductBranchPricing({
            product,
            branchId: branch?.id ?? '',
            overrides: db.branchOverrides,
            offers: db.offers,
            extrasTotal: Math.round((line.unitPrice - priceOf(product)) * 100) / 100,
            branchIsPrimary,
          }).discountedPrice,
      qty: line.qty,
      itemDiscount: Number(line.itemDiscount) || 0,
      taxPercent: productTaxPercent(product.description) ?? undefined,
    };
  });
  // Coupon/loyalty discounts stack on the manual invoice discount;
  // the engine receives their sum as extraDiscount, so the amount
  // collected is still exactly the order total.
  const manualDiscount = Number(discount) || 0;
  const couponDiscount = appliedCoupon?.discount ?? 0;
  const loyaltyDiscount = appliedRedeem?.discount ?? 0;
  const totalsCalc = posCartTotals({
    lines: cartLinesForTotals,
    orderDiscount: manualDiscount + couponDiscount + loyaltyDiscount,
    taxPercent: org.taxPercent,
  });
  const subtotal = totalsCalc.subtotal;
  const discountValue = totalsCalc.orderDiscount;
  const priceEdited = cartDetailed.some(
    ({ line }) => line.priceOverride !== undefined && line.priceOverride !== ''
  );
  const customerLoyalty = useMemo(
    () => loyaltyBalance(db.orders.filter((o) => o.orgId === org.id), customerPhone),
    [db.orders, org.id, customerPhone]
  );
  const earnPreview = pointsForAmount(totalsCalc.grandTotal, posSettings);
  const grandTotal = totalsCalc.grandTotal;
  const change = payment === 'cash' && tendered !== '' ? changeDue(grandTotal, Number(tendered) || 0) : null;

  // Coupon + loyalty (phase 3): applied against the net after
  // offers/item/manual discounts; revalidated whenever the cart
  // changes so a stale discount never reaches the order.
  const netBeforeCoupon = Math.max(0, Math.round((
    totalsCalc.subtotal - totalsCalc.offerDiscount -
    totalsCalc.itemDiscountTotal - manualDiscount
  ) * 100) / 100);
  const applyCoupon = async () => {
    if (!couponCode.trim()) {
      showToast(t(language, 'اكتب كود الكوبون أولاً.', 'Enter the coupon code first.'), 'error');
      return;
    }
    const hash = await hashCouponCode(couponCode);
    const coupon = findCouponByHash(posSettings.coupons, hash);
    if (!coupon) {
      showToast(t(language, 'كود الكوبون غير صحيح أو غير موجود.', 'Coupon code not found.'), 'error');
      return;
    }
    const uses = couponUses(db.orders.filter((o) => o.orgId === org.id), coupon.id);
    const result = evaluateCoupon(coupon, netBeforeCoupon, uses, new Date().toISOString().slice(0, 10));
    if (!result.ok) { showToast(result.errorAr, 'error'); return; }
    setAppliedCoupon({ coupon, discount: result.discount });
    showToast(t(language,
      `طُبّق كوبون «${coupon.label}» بخصم ${formatCurrency(result.discount, org.currency, language)}.`,
      `Coupon applied: -${result.discount}`), 'success');
  };
  const applyRedeem = () => {
    if (phoneKey(customerPhone).length < 9) {
      showToast(t(language, 'اكتب رقم جوال العميل أولاً حتى نعرف نقاطه.', 'Enter the customer mobile first.'), 'error');
      return;
    }
    const result = evaluateRedeem({
      balance: customerLoyalty.balance,
      requestedPoints: Number(redeemPointsInput) || 0,
      netSubtotal: Math.max(0, netBeforeCoupon - couponDiscount),
      settings: posSettings,
    });
    if (!result.ok) { showToast(result.errorAr, 'error'); return; }
    setAppliedRedeem({ points: result.points, discount: result.discount });
    showToast(t(language,
      `استُبدلت ${result.points} نقطة بخصم ${formatCurrency(result.discount, org.currency, language)}.`,
      `Redeemed ${result.points} points.`), 'success');
  };
  useEffect(() => {
    if (appliedCoupon) {
      const uses = couponUses(db.orders.filter((o) => o.orgId === org.id), appliedCoupon.coupon.id);
      const result = evaluateCoupon(
        appliedCoupon.coupon, netBeforeCoupon, uses, new Date().toISOString().slice(0, 10)
      );
      if (!result.ok) {
        setAppliedCoupon(null);
        showToast(result.errorAr, 'error');
      } else if (result.discount !== appliedCoupon.discount) {
        setAppliedCoupon({ coupon: appliedCoupon.coupon, discount: result.discount });
      }
    }
    if (appliedRedeem) {
      const result = evaluateRedeem({
        balance: customerLoyalty.balance,
        requestedPoints: appliedRedeem.points,
        netSubtotal: Math.max(0, netBeforeCoupon - (appliedCoupon?.discount ?? 0)),
        settings: posSettings,
      });
      if (!result.ok) {
        setAppliedRedeem(null);
        showToast(result.errorAr, 'error');
      } else if (result.discount !== appliedRedeem.discount || result.points !== appliedRedeem.points) {
        setAppliedRedeem({ points: result.points, discount: result.discount });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart, discount, customerPhone]);

  const openShift = () => {
    const next: Shift = {
      id: generateId('shift'),
      openedAt: new Date().toISOString(),
      openingCash: Math.max(0, Number(openingCash) || 0),
      cashier: session?.name ?? '',
    };
    localStorage.setItem(shiftKey, JSON.stringify(next));
    setShift(next);
    showToast(t(language, 'فُتحت الوردية؛ بالتوفيق.', 'Shift opened.'), 'success');
  };
  const saveShiftLocal = (next: Shift | null) => {
    setShift(next);
    try {
      if (next) localStorage.setItem(shiftKey, JSON.stringify(next));
      else localStorage.removeItem(shiftKey);
    } catch { /* ignore */ }
  };
  const addExpense = () => {
    if (!shift) return;
    const amount = Number(expenseAmount) || 0;
    if (amount <= 0) {
      showToast(t(language, 'اكتب مبلغ المصروف أكبر من صفر.', 'Enter the expense amount.'), 'error');
      return;
    }
    if (expenseReason.trim().length < 2) {
      showToast(t(language, 'اكتب سبب المصروف (مثال: نثريات، توصيل، صيانة).', 'Enter the expense reason.'), 'error');
      return;
    }
    const expense: ShiftExpense = {
      id: generateId('exp'),
      at: new Date().toISOString(),
      amount: Math.round(amount * 100) / 100,
      reason: expenseReason.trim().slice(0, 200),
      byName: session?.name ?? '',
    };
    saveShiftLocal({ ...shift, expenses: [...parseShiftExpenses(shift.expenses), expense] });
    setExpenseAmount(''); setExpenseReason('');
    showToast(t(language,
      `سُجل مصروف درج ${formatCurrency(expense.amount, org.currency, language)} — ${expense.reason}. سيظهر في تقفيل Z.`,
      'Drawer expense recorded.'), 'success');
  };
  const removeExpense = (id: string) => {
    if (!shift) return;
    requirePin('حذف مصروف درج', () => {
      saveShiftLocal({
        ...shift,
        expenses: parseShiftExpenses(shift.expenses).filter((e) => e.id !== id),
      });
    });
  };
  const shiftExpenses = parseShiftExpenses(shift?.expenses);
  const shiftExpensesTotal = expensesTotal(shiftExpenses);
  const expectedDrawer = shift
    ? Math.round((shift.openingCash + (totals?.cash ?? 0) - (totals?.cashReturns ?? 0) - shiftExpensesTotal) * 100) / 100
    : 0;
  const expectedCardTotal = Math.round(((totals?.card ?? 0) - (totals?.cardReturns ?? 0)) * 100) / 100;
  const closeShift = async () => {
    if (!shift || !totals) {
      showToast(t(language,
        'لا توجد وردية مفتوحة لإغلاقها؛ افتح وردية أولاً.',
        'No open shift to close; open a shift first.'), 'error');
      return;
    }
    if (countedCash.trim() === '' || countedCard.trim() === '') {
      showToast(t(language,
        'تقفيل Z يحتاج إدخال النقدي الفعلي في الدرج والشبكة الفعلية أولاً حتى يظهر العجز أو الزيادة.',
        'Z closing needs the counted cash and card amounts first.'), 'error');
      return;
    }
    const money = (n: number) => formatCurrency(n, org.currency, language);
    const z = zClosing({
      openingCash: shift.openingCash,
      cashSales: totals.cash,
      cardSales: totals.card,
      cashReturns: totals.cashReturns,
      cardReturns: totals.cardReturns,
      expenses: shiftExpensesTotal,
      countedCash: Number(countedCash) || 0,
      countedCard: Number(countedCard) || 0,
    });
    // Close FIRST, locally and unconditionally: printing and the
    // cloud record are best-effort afterwards and must never leave
    // the shift open with no message (manual live test 2026-12-29:
    // two Z-close taps, shift stayed open, no toast).
    saveShiftLocal(null);
    setCountedCash(''); setCountedCard('');
    let printed = false;
    try {
      printed = printReceipt(
      `${store.name} — تقفيل وردية Z`,
      [
        `الكاشير: ${shift.cashier}`,
        `فُتحت: ${new Date(shift.openedAt).toLocaleString('ar-SA')}`,
        `أُغلقت: ${new Date().toLocaleString('ar-SA')}`,
        `عدد الفواتير: ${totals.count}`,
        `إجمالي المبيعات: ${money(totals.sales)}`,
        `نقدي: ${money(totals.cash)} · شبكة: ${money(totals.card)}`,
        ...(totals.returns > 0 ? [`مرتجعات: ${money(totals.returns)} (نقدي ${money(totals.cashReturns)} · شبكة ${money(totals.cardReturns)})`] : []),
        ...(totals.creditPending > 0 ? [`آجل غير مسدد في هذه الوردية: ${money(totals.creditPending)}`] : []),
        ...(shiftExpenses.length > 0
          ? [`مصروفات الدرج: ${money(shiftExpensesTotal)}`,
             ...shiftExpenses.map((e) => `  - ${e.reason}: ${money(e.amount)} (${e.byName})`)]
          : []),
        `عهدة بداية الوردية: ${money(z.openingCash)}`,
        `المتوقع في الدرج نقداً: ${money(z.expectedCash)}`,
        `النقدي الفعلي المعدود: ${money(z.countedCash)}`,
        `فرق النقدي: ${varianceLabelAr(z.cashVariance, money)}`,
        `المتوقع شبكة: ${money(z.expectedCard)}`,
        `الشبكة الفعلية: ${money(z.countedCard)}`,
        `فرق الشبكة: ${varianceLabelAr(z.cardVariance, money)}`,
      ],
      'موقعي الإلكتروني — تقفيل Z',
      { size: posSettings.invoiceSize }
      );
    } catch {
      printed = false;
    }
    // Save the Z record for cross-device history (prepared rules);
    // a denial never blocks closing — the printed Z is the truth
    // and the toast says plainly where the record lives.
    let savedCloud = true;
    try {
      // A denied/offline Firestore write can hang instead of
      // rejecting; the shift is already closed, so cap the wait.
      await Promise.race([
        saveShiftRecordDoc({
        id: shift.id,
        orgId: org.id,
        branchId: branch?.id ?? '',
        cashier: shift.cashier,
        openedAt: shift.openedAt,
        closedAt: new Date().toISOString(),
        openingCash: z.openingCash,
        sales: totals.sales,
        cashSales: totals.cash,
        cardSales: totals.card,
        returns: totals.returns,
        expenses: shiftExpensesTotal,
        expectedCash: z.expectedCash,
        expectedCard: z.expectedCard,
        countedCash: z.countedCash,
        countedCard: z.countedCard,
        cashVariance: z.cashVariance,
        cardVariance: z.cardVariance,
        invoiceCount: totals.count,
        expensesJson: JSON.stringify(shiftExpenses),
        }),
        new Promise<never>((_, reject) =>
          window.setTimeout(() => reject(new Error('shift-record-timeout')), 5000)),
      ]);
    } catch {
      savedCloud = false;
    }
    showToast(t(language,
      !printed
        ? `أُغلقت الوردية بتقفيل Z، لكن تعذّرت الطباعة على هذا الجهاز. فرق النقدي: ${varianceLabelAr(z.cashVariance, money)}، فرق الشبكة: ${varianceLabelAr(z.cardVariance, money)}.`
        : savedCloud
          ? `أُغلقت الوردية بتقفيل Z وطُبع التقرير وحُفظ سجلها. فرق النقدي: ${varianceLabelAr(z.cashVariance, money)}، فرق الشبكة: ${varianceLabelAr(z.cardVariance, money)}.`
          : `أُغلقت الوردية وطُبع تقفيل Z. سجل الوردية في السحابة يبدأ بعد اعتماد قواعد Firestore المجهّزة؛ احتفظ بالمطبوع. فرق النقدي: ${varianceLabelAr(z.cashVariance, money)}.`,
      'Shift closed with Z report.'), printed && savedCloud ? 'success' : 'info');
  };

  const sell = () => {
    if (!branch || cartDetailed.length === 0 || selling) return;
    // Discount limit (phase 3): an employee manual discount above
    // the manager-set percent needs the manager PIN first.
    const manualTotal = Math.round(
      (totalsCalc.itemDiscountTotal + manualDiscount) * 100
    ) / 100;
    if (discountNeedsPin({
      role: session?.role,
      manualDiscount: manualTotal,
      netBeforeDiscount: totalsCalc.subtotal - totalsCalc.offerDiscount,
      limitPercent: posSettings.discountLimitPercent,
    })) {
      requirePin(
        `خصم يدوي ${formatCurrency(manualTotal, org.currency, language)} فوق حد الكاشير (${posSettings.discountLimitPercent}٪)`,
        () => { void doSell(); }
      );
      return;
    }
    void doSell();
  };

  const doSell = async () => {
    if (!branch || cartDetailed.length === 0 || selling) return;
    if (!branch.supportsPickup) {
      showToast(t(language, 'فعّل «الاستلام» لهذا الفرع من قسم الفروع حتى يعمل الكاشير.', 'Enable pickup for this branch first.'), 'error');
      return;
    }
    if (payment === 'cash' && tendered !== '' && change === null) {
      showToast(t(language, 'المبلغ المستلم أقل من الإجمالي.', 'Tendered is less than the total.'), 'error');
      return;
    }
    if (orderType === 'dinein' && !tableNo.trim()) {
      showToast(t(language, 'اكتب رقم الطاولة للطلب المحلي.', 'Enter the table number for dine-in.'), 'error');
      return;
    }
    if (orderType === 'delivery' && deliveryAddress.trim().length < 3) {
      showToast(t(language, 'اكتب عنوان التوصيل.', 'Enter the delivery address.'), 'error');
      return;
    }
    if (payment === 'mixed') {
      const error = mixedPaymentError(grandTotal, Number(cashAmount) || 0, Number(cardAmount) || 0);
      if (error) { showToast(error, 'error'); return; }
    }
    if (payment === 'credit' && (customerName.trim().length < 2 || customerPhone.replace(/[^0-9]/g, '').length < 9)) {
      showToast(t(language, 'البيع الآجل يحتاج اسم العميل ورقم جواله للمتابعة والسداد.', 'Credit sale needs the customer name and mobile for follow-up.'), 'error');
      return;
    }
    setSelling(true);
    // Which await failed must be visible in the toast: a bare
    // «permission-denied» survived two rules publishes because the
    // message never said whether create, a lifecycle step, or
    // something else was rejected (محمد 2026-12-29).
    let stageAr = 'التحقق من أهلية البيع وتسعير السلة';
    try {
      const activeShift = shift ?? { id: 'no-shift', openedAt: '', openingCash: 0, cashier: session?.name ?? '' };
      stageAr = 'إنشاء طلب البيع';
      const order = await placeCustomerOrder({
        orgId: org.id,
        storeSlug: store.slug,
        branchId: branch.id,
        fulfillmentType: 'pickup',
        customerName: customerName.trim() || `${terms.customerAr} الكاشير`,
        // Rules require 6-32 chars; a branch phone stored in an odd
        // format must not make every cashier sale rules-invalid.
        customerPhone: [customerPhone.trim(), (branch.phone ?? '').trim()]
          .find((p) => p.length >= 6 && p.length <= 32) ?? '0500000000',
        customerAddress: orderType === 'delivery' ? deliveryAddress.trim().slice(0, 300) : '',
        notes: posNotes({
          payment, shiftId: activeShift.id, kind: 'sale',
          ofOrder: exchangeLink?.returnOrderId ?? '',
          cashier: session?.name ?? '',
          orderType,
          tableNo: orderType === 'dinein' ? tableNo.trim() : '',
          // Percent only when every line shares one rate; the tax
          // amount itself is always exact (per-product percents).
          taxPercent: (() => {
            const rates = new Set(cartDetailed.map(({ product }) =>
              productTaxPercent(product.description) ?? org.taxPercent));
            return rates.size === 1 ? [...rates][0] : undefined;
          })(),
          taxAmount: totalsCalc.taxAmount,
          cashAmount: payment === 'mixed' ? Number(cashAmount) || 0 : undefined,
          cardAmount: payment === 'mixed' ? Number(cardAmount) || 0 : undefined,
          itemDiscountTotal: totalsCalc.itemDiscountTotal,
          dueDate: payment === 'credit' ? dueDate : undefined,
          pointsEarned: phoneKey(customerPhone).length >= 9 ? earnPreview : undefined,
          pointsRedeemed: appliedRedeem?.points,
          couponId: appliedCoupon?.coupon.id,
          couponDiscount: couponDiscount || undefined,
          priceEdited: priceEdited || undefined,
        }, (payment === 'cash'
          ? 'دفع نقدي عند الكاشير'
          : payment === 'card'
            ? 'دفع بطاقة عند الكاشير (يدوي)'
            : payment === 'credit'
              ? 'بيع آجل — يُسدد لاحقاً'
              : 'دفع مختلط عند الكاشير') +
          (exchangeLink ? ` — استبدال عن مرتجع ${exchangeLink.returnOrderNumber}` : '')),
        paymentMethod: 'cash_on_delivery',
        idempotencyKey: generateId('pos'),
        cartItems: cartDetailed.map((x) => ({
          productId: x.product.id, quantity: x.line.qty,
          selectedOptionChoices: x.line.selectedOptionChoices,
          selectedAddonIds: x.line.selectedAddonIds,
          itemDiscount: Number(x.line.itemDiscount) || 0,
          unitPriceOverride: x.line.priceOverride !== undefined && x.line.priceOverride !== ''
            ? Number(x.line.priceOverride)
            : undefined,
        })),
        extraDiscount: discountValue,
        posSale: true,
      });
      // Walk the normal lifecycle: confirming decrements tracked
      // stock (sync with the storefront), completed closes the sale.
      let current = order;
      stageAr = 'تأكيد الطلب';
      current = await updateOrderStatus(org.id, order.id, 'confirming', 'بيع كاشير', current);
      stageAr = 'تجهيز الطلب';
      current = await updateOrderStatus(org.id, order.id, 'preparing', 'بيع كاشير', current);
      stageAr = 'تجهيز الطلب للاستلام';
      current = await updateOrderStatus(org.id, order.id, 'ready_for_pickup', 'بيع كاشير', current);
      if (payment !== 'credit') {
        stageAr = 'إكمال البيع';
        current = await updateOrderStatus(org.id, order.id, 'completed', 'بيع كاشير — استلم العميل', current);
      }
      // Credit (آجل): stock already decremented at confirming; the
      // invoice stays ready_for_pickup in «فواتير آجلة غير مدفوعة»
      // until the cashier settles it, which completes it.
      setLastSale(order);
      setCart([]); setDiscount(''); setTendered(''); setCustomerName(''); setCustomerPhone('');
      // Reset the order type too: a dine-in sale must not leave
      // «محلي» selected with an empty table field surprising the
      // next sale (manual live test 2026-12-29).
      setOrderType(orderTypeOptions[0].id);
      setTableNo(''); setDeliveryAddress(''); setCashAmount(''); setCardAmount(''); setDueDate('');
      setCouponCode(''); setAppliedCoupon(null); setRedeemPointsInput(''); setAppliedRedeem(null);
      if (autoPrint) printSale(order);
      showToast(t(language,
        payment === 'credit'
          ? `حُفظت فاتورة آجلة ${order.orderNumber} — تابعها وسددها من «فواتير آجلة غير مدفوعة».`
          : exchangeLink
            ? `تم الاستبدال — فاتورة ${order.orderNumber}. ${exchangeDifferenceLabelAr(exchangeLink.amount, order.grandTotal)}`
            : `تم البيع — فاتورة ${order.orderNumber}`,
        `Sale done — ${order.orderNumber}`), 'success');
      setExchangeLink(null);
      searchRef.current?.focus();
    } catch (err) {
      // Stage + code ALWAYS lead, whatever threw (محمد 2026-12-29
      // 18:35: total sale breakage with no diagnostic at all).
      showToast(posSaleErrorToastAr(err, stageAr), 'error');
    } finally {
      setSelling(false);
    }
  };

  const printSale = (order: Order) => {
    void printOrderReceipt({
      order,
      storeName: store.name,
      money: (n) => formatCurrency(n, org.currency, language),
      settings: posSettings,
    });
  };

  // Held invoices (this device): park the cart, serve the next
  // customer, come back to it. Restoring never overwrites a live
  // cart — hold or clear it first.
  const holdInvoice = () => {
    if (cart.length === 0 || !branch) return;
    saveHeld([{
      id: generateId('held'),
      heldAt: new Date().toISOString(),
      branchId: branch.id,
      cart,
      discount,
      orderType,
      tableNo,
      customerName,
      customerPhone,
      grandTotal,
    }, ...held]);
    setCart([]); setDiscount(''); setTendered(''); setCustomerName(''); setCustomerPhone('');
    setOrderType(orderTypeOptions[0].id);
    setTableNo(''); setDeliveryAddress(''); setCashAmount(''); setCardAmount('');
    showToast(t(language, 'عُلّقت الفاتورة على هذا الجهاز؛ استرجعها من «الفواتير المعلقة».', 'Invoice held on this device.'), 'success');
    searchRef.current?.focus();
  };
  const restoreHeld = (invoice: HeldInvoice<CartLine>) => {
    if (cart.length > 0) {
      showToast(t(language, 'السلة الحالية فيها أصناف؛ علّقها أو أفرغها أولاً حتى لا تضيع.', 'Hold or clear the current cart first.'), 'error');
      return;
    }
    setCart(invoice.cart.map((line) => ({ ...line, itemDiscount: line.itemDiscount ?? '' })));
    setDiscount(invoice.discount ?? '');
    setOrderType(invoice.orderType ?? orderTypeOptions[0].id);
    setTableNo(invoice.tableNo ?? '');
    setCustomerName(invoice.customerName ?? '');
    setCustomerPhone(invoice.customerPhone ?? '');
    if (invoice.branchId) setBranchId(invoice.branchId);
    saveHeld(held.filter((h) => h.id !== invoice.id));
    showToast(t(language, 'استرجعت الفاتورة المعلقة إلى السلة.', 'Held invoice restored.'), 'success');
  };
  const clearCart = () => {
    setCart([]); setDiscount(''); setTendered(''); setCashAmount(''); setCardAmount('');
    setCouponCode(''); setAppliedCoupon(null); setRedeemPointsInput(''); setAppliedRedeem(null);
  };

  // Delete/cancel an invoice (phase 3, PIN-gated for employees):
  // an open invoice is cancelled (stock returns); a completed one
  // is deleted from sales by a full return invoice — the financial
  // record itself is never hard-deleted, so reports stay truthful.
  const deleteInvoice = (order: Order) => {
    requirePin(`حذف/إلغاء فاتورة ${order.orderNumber}`, () => {
      void (async () => {
        try {
          if (order.status === 'completed') {
            const orgOrders = db.orders.filter((o) => o.orgId === org.id);
            const lines = order.items
              .map((item) => ({ item, qty: returnableQty(order, orgOrders, item) }))
              .filter((line) => line.qty > 0);
            if (lines.length === 0) {
              showToast(t(language, 'هذه الفاتورة مُرجعة بالكامل أصلاً.', 'Already fully returned.'), 'info');
              return;
            }
            await doReturnLines(order, lines, 'cash', false);
          } else if (order.status !== 'cancelled') {
            await updateOrderStatus(org.id, order.id, 'cancelled', 'حذف/إلغاء فاتورة من الكاشير برمز المدير — أُعيد للمخزون', order);
            showToast(t(language,
              `أُلغيت الفاتورة ${order.orderNumber} وأُعيدت أصنافها للمخزون.`,
              'Invoice cancelled and restocked.'), 'success');
          }
        } catch (err) {
          showToast(posSaleErrorToastAr(err, 'حذف/إلغاء الفاتورة'), 'error');
        }
      })();
    });
  };

  // Phase 2 returns/exchange: a real return invoice priced from
  // the original invoice; confirming it restocks tracked stock.
  const [returning, setReturning] = useState('');
  const walkToCompleted = async (order: Order, finalNote: string): Promise<Order> => {
    let current = order;
    const steps: Array<Order['status']> =
      current.status === 'new' ? ['confirming', 'preparing', 'ready_for_pickup', 'completed']
      : current.status === 'confirming' ? ['preparing', 'ready_for_pickup', 'completed']
      : current.status === 'preparing' ? ['ready_for_pickup', 'completed']
      : current.status === 'ready_for_pickup' ? ['completed']
      : [];
    for (const step of steps) {
      current = await updateOrderStatus(
        org.id, order.id, step,
        step === 'completed' ? finalNote : 'مرتجع/سداد كاشير',
        current
      );
    }
    return current;
  };
  const doReturnLines = async (
    original: Order,
    lines: ReturnLineRequest[],
    refundPayment: 'cash' | 'card',
    exchange: boolean
  ) => {
    if (!branch || returning) return;
    setReturning(original.id);
    try {
      const draft = buildReturnDraft(lines);
      const returnOrder = await createPosReturnOrder({
        orgId: org.id,
        storeSlug: store.slug,
        branchId: original.branchId || branch.id,
        branchName: original.branchName || branch.name,
        original,
        draft,
        payment: refundPayment,
        shiftId: shift?.id ?? 'no-shift',
        exchange,
      });
      await walkToCompleted(returnOrder, exchange ? 'استبدال كاشير — أُعيد للمخزون' : 'مرتجع كاشير — أُعيد للمخزون');
      setLastSale(returnOrder);
      if (autoPrint) printSale(returnOrder);
      if (exchange) {
        setExchangeLink({
          returnOrderId: returnOrder.id,
          returnOrderNumber: returnOrder.orderNumber,
          amount: returnOrder.grandTotal,
          originalNumber: original.orderNumber,
        });
        showToast(t(language,
          `تم مرتجع الاستبدال ${returnOrder.orderNumber} بقيمة ${formatCurrency(returnOrder.grandTotal, org.currency, language)} وأُعيد للمخزون. الآن اختر المنتج البديل من الأعلى وأتمم البيع.`,
          'Exchange return done; pick the replacement and complete the sale.'), 'success');
        searchRef.current?.focus();
      } else {
        showToast(t(language,
          `تم المرتجع — فاتورة ${returnOrder.orderNumber} بقيمة ${formatCurrency(returnOrder.grandTotal, org.currency, language)} وأُعيد للمخزون المتتبع.`,
          'Return done and restocked.'), 'success');
      }
    } catch (err) {
      showToast(posSaleErrorToastAr(err, 'إصدار فاتورة المرتجع'), 'error');
    } finally {
      setReturning('');
    }
  };

  // Phase 2 credit follow-up: settle (completes the invoice) or
  // cancel (restocks). Settlement method/shift ride in the timeline.
  const [settling, setSettling] = useState('');
  const settleCredit = async (order: Order, method: 'cash' | 'card') => {
    if (settling) return;
    setSettling(order.id);
    try {
      await walkToCompleted(order, creditSettlementNote(method, shift?.id ?? 'no-shift'));
      showToast(t(language,
        `سُددت الفاتورة الآجلة ${order.orderNumber} ${method === 'card' ? 'بالشبكة' : 'نقداً'} واكتملت.`,
        'Credit invoice settled.'), 'success');
    } catch (err) {
      showToast(posSaleErrorToastAr(err, 'سداد الفاتورة الآجلة'), 'error');
    } finally {
      setSettling('');
    }
  };
  const cancelCredit = async (order: Order) => {
    if (settling) return;
    setSettling(order.id);
    try {
      await updateOrderStatus(org.id, order.id, 'cancelled', 'إلغاء فاتورة آجلة غير مسددة — أُعيد للمخزون', order);
      showToast(t(language, `أُلغيت الفاتورة الآجلة ${order.orderNumber} وأُعيدت أصنافها للمخزون.`, 'Credit invoice cancelled and restocked.'), 'success');
    } catch (err) {
      showToast(posSaleErrorToastAr(err, 'إلغاء الفاتورة الآجلة'), 'error');
    } finally {
      setSettling('');
    }
  };

  const lowStock = products.filter((p) => isLowStock(p.description) || isOutOfStock(p.description));

  if (isHospital) {
    return <HospitalBilling org={org} store={store} branches={branches} />;
  }

  return (
    <div
      className="space-y-4"
      style={{
        // Invoice-editor UI scale (phase 3): Tailwind v4 sizes text
        // and spacing from these variables, so the manager's font /
        // button scale applies to the whole cashier screen.
        ['--text-xs' as string]: `${0.75 * posSettings.uiFontScale}rem`,
        ['--text-sm' as string]: `${0.875 * posSettings.uiFontScale}rem`,
        ['--text-base' as string]: `${1 * posSettings.uiFontScale}rem`,
        ['--text-lg' as string]: `${1.125 * posSettings.uiFontScale}rem`,
        ['--spacing' as string]: `${0.25 * posSettings.uiButtonScale}rem`,
      } as React.CSSProperties}
    >
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <ScanBarcode className="h-5 w-5 text-[#C9A227]" /> {terms.titleAr}
        </h2>
        <p className="text-xs text-stone-500">{terms.hintAr}</p>
        <p className="mt-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
          {t(language,
            'هذا كاشير موقعي الإلكتروني المدمج ومزامنته مع متجرك ومخزونك. ربط نظام خارجي مثل فودكس أو قيود أو رواء يحتاج API واتفاقاً معهم لاحقاً، وهو غير مربوط الآن.',
            'This is موقعي الإلكتروني built-in cashier, synced with your store and stock. Linking Foodics/Qoyod/Rewaa needs their API and an agreement; it is not linked yet.')}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E8E0CF] bg-white p-3 dark:border-stone-700 dark:bg-stone-900">
        <Printer className="h-5 w-5 text-[#C9A227]" />
        <div className="min-w-52 flex-1">
          <p className="text-sm font-black">{t(language, 'طباعة تلقائية للفواتير', 'Auto-print invoices')}</p>
          <p className="text-xs text-stone-500">
            {t(language,
              'على هذا الجهاز فقط: عند بيع الكاشير، وعند وصول طلب موقع جديد أثناء فتح اللوحة (مرة واحدة لكل طلب). زر الطباعة اليدوي يعمل دائماً.',
              'This device only: on a POS sale and when a new website order arrives while the dashboard is open (once per order). Manual print always works.')}
          </p>
        </div>
        <button
          type="button" role="switch" aria-checked={autoPrint}
          onClick={() => toggleAutoPrint(!autoPrint)}
          className={`flex items-center gap-2 rounded-full border-2 px-4 py-2.5 text-sm font-black transition ${autoPrint ? 'border-[#C9A227] bg-[#FAF3DC] dark:bg-stone-800' : 'border-stone-300 text-stone-500 dark:border-stone-700'}`}
        >
          <span className={`h-3.5 w-3.5 rounded-full ${autoPrint ? 'bg-emerald-600' : 'bg-stone-400'}`} />
          {autoPrint ? t(language, 'مفعّلة', 'On') : t(language, 'مطفأة', 'Off')}
        </button>
      </div>

      {lowStock.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200" role="alert">
          <AlertTriangle className="h-4 w-4" />
          <span className="font-black">{t(language, 'تنبيه مخزون:', 'Stock alert:')}</span>
          {lowStock.slice(0, 8).map((p) => (
            <span key={p.id} className="rounded-full bg-white/70 px-2 py-0.5 text-xs font-bold dark:bg-stone-900">
              {p.name}: {isOutOfStock(p.description) ? t(language, 'نفد', 'out') : productStock(p.description)}
            </span>
          ))}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <div className={`${cardClass} space-y-3`}>
          <div className="flex flex-wrap gap-2">
            <select className={`${inputClass} max-w-52`} value={branch?.id ?? ''} onChange={(e) => setBranchId(e.target.value)} aria-label="الفرع">
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <div className="relative min-w-56 flex-1">
              <Search className="pointer-events-none absolute start-3 top-3 h-4 w-4 text-stone-400" />
              <input
                ref={searchRef}
                className={`${inputClass} ps-9`}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onSearchEnter(); } }}
                placeholder={t(language, `ابحث بالاسم أو امسح باركود ${terms.itemAr} ثم Enter`, 'Search or scan a barcode, then Enter')}
                autoFocus
              />
            </div>
            <button type="button" onClick={scanning ? stopScan : startScan} className="flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-2 text-sm font-bold hover:border-[#C9A227] dark:border-stone-700">
              <Camera className="h-4 w-4" /> {scanning ? t(language, 'إيقاف الكاميرا', 'Stop') : t(language, 'مسح بالكاميرا', 'Scan')}
            </button>
          </div>
          {scanning && <video ref={videoRef} className="max-h-64 w-full rounded-xl bg-black object-cover" muted playsInline />}
          {!branch && <p className="text-sm text-rose-600">{t(language, 'لا يوجد فرع مفتوح مرتبط بحسابك.', 'No open branch.')}</p>}
          {categories.length > 0 && (
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="تصنيفات المنتجات">
              <button
                type="button" onClick={() => setCategoryId('all')}
                className={`rounded-full border-2 px-4 py-2 text-sm font-black transition ${categoryId === 'all' ? 'border-[#C9A227] bg-[#FAF3DC] dark:bg-stone-800' : 'border-stone-300 dark:border-stone-700'}`}
              >
                {t(language, 'الكل', 'All')}
              </button>
              {categories.map((c) => (
                <button
                  key={c.id} type="button" onClick={() => setCategoryId(c.id)}
                  className={`rounded-full border-2 px-4 py-2 text-sm font-black transition ${categoryId === c.id ? 'border-[#C9A227] bg-[#FAF3DC] dark:bg-stone-800' : 'border-stone-300 dark:border-stone-700'}`}
                >
                  {c.name}
                  <span className="ms-1.5 text-xs text-stone-500">
                    {products.filter((prod) => prod.categoryId === c.id).length}
                  </span>
                </button>
              ))}
            </div>
          )}
          <div className="grid max-h-[560px] grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3 xl:grid-cols-4">
            {matches.map((p) => {
              const stock = productStock(p.description);
              const unit = productUnit(p.description);
              const ok = availableInBranch(p);
              return (
                <button
                  key={p.id} type="button" disabled={!ok} onClick={() => addToCart(p)}
                  className="rounded-xl border border-stone-200 p-3 text-start transition hover:border-[#C9A227] disabled:opacity-40 dark:border-stone-700"
                >
                  {p.imageDataUrl ? (
                    <img
                      src={p.imageDataUrl} alt={p.name} loading="lazy"
                      className="mb-2 h-20 w-full rounded-lg object-cover"
                    />
                  ) : (
                    <span className="mb-2 flex h-20 w-full items-center justify-center rounded-lg bg-[#FAF7F0] text-stone-400 dark:bg-stone-800">
                      <ImageIcon className="h-7 w-7" />
                    </span>
                  )}
                  <span className="block truncate text-sm font-black">{p.name}</span>
                  <span className="mt-1 block text-sm font-bold text-[#8A6508]">
                    {formatCurrency(priceOf(p), org.currency, language)}
                    {unit && <span className="text-xs text-stone-500"> / {unitLabel(unit, language)}</span>}
                  </span>
                  <span className="mt-0.5 block text-[11px] text-stone-500">
                    {stock !== null
                      ? stock <= 0 ? t(language, 'نفد من المخزون', 'Out of stock') : `${t(language, 'المخزون', 'Stock')}: ${stock}`
                      : productBarcode(p.description) || ''}
                  </span>
                  {hasChoices(p) && (
                    <span className="mt-0.5 block text-[11px] font-bold text-[#8A6508]">
                      {[...optionGroupsOf(p), ...addonGroupsOf(p)].map((g) => g.name).join(' · ')}
                    </span>
                  )}
                  <span className="mt-2 inline-flex items-center gap-1 rounded-lg bg-[#C9A227] px-2 py-1 text-xs font-black text-[#171512]">
                    <Plus className="h-3.5 w-3.5" /> {hasChoices(p) ? t(language, 'اختر وأضف', 'Choose & add') : t(language, 'أضف', 'Add')}
                  </span>
                </button>
              );
            })}
            {matches.length === 0 && (
              <p className="col-span-full py-8 text-center text-sm text-stone-500">
                {t(language, 'لا نتائج؛ جرّب كلمة أخرى أو امسح الباركود.', 'No results.')}
              </p>
            )}
          </div>
        </div>

        <div className={`${cardClass} space-y-3`}>
          <h3 className="flex items-center gap-2 font-black">
            <ShoppingCart className="h-4 w-4 text-[#C9A227]" /> {t(language, 'سلة البيع', 'Sale cart')}
          </h3>
          {exchangeLink && (
            <div className="rounded-xl border border-[#C9A227] bg-[#FAF3DC] p-3 text-sm dark:bg-stone-800" role="status">
              <p className="font-black">
                {t(language,
                  `استبدال عن مرتجع ${exchangeLink.returnOrderNumber} (فاتورة ${exchangeLink.originalNumber}) بقيمة ${formatCurrency(exchangeLink.amount, org.currency, language)}`,
                  `Exchange for return ${exchangeLink.returnOrderNumber}`)}
              </p>
              <p className="mt-0.5 font-bold text-stone-600 dark:text-stone-300">
                {cartDetailed.length > 0
                  ? exchangeDifferenceLabelAr(exchangeLink.amount, grandTotal)
                  : t(language, 'اختر المنتج البديل من قائمة المنتجات ثم أتمم البيع.', 'Pick the replacement item, then complete the sale.')}
              </p>
              <button type="button" onClick={() => setExchangeLink(null)}
                className="mt-2 rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-black dark:border-stone-600">
                {t(language, 'إلغاء ربط الاستبدال (يبقى المرتجع كما هو)', 'Unlink exchange (return stays)')}
              </button>
            </div>
          )}
          {cartDetailed.length === 0 && (
            <p className="py-6 text-center text-sm text-stone-500">{t(language, 'امسح أو اختر منتجاً لبدء البيع.', 'Scan or pick an item.')}</p>
          )}
          {cartDetailed.map(({ line, product }) => (
            <div key={line.key} className="flex flex-wrap items-center gap-2 border-b border-dashed border-stone-200 pb-2 dark:border-stone-700">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold">{product.name}</p>
                {line.selectionLabels.length > 0 && (
                  <p className="text-xs font-semibold text-[#8A6508]">{line.selectionLabels.join(' · ')}</p>
                )}
                <p className="text-xs text-stone-500">{formatCurrency(line.unitPrice * line.qty, org.currency, language)}</p>
              </div>
              <button type="button" aria-label="إنقاص" className="rounded-lg border p-1.5 dark:border-stone-700" onClick={() => setCart((prev) => prev.map((l) => l.key === line.key ? { ...l, qty: l.qty - 1 } : l).filter((l) => l.qty > 0))}><Minus className="h-3.5 w-3.5" /></button>
              <span className="w-8 text-center font-black">{line.qty}</span>
              <button type="button" aria-label="زيادة" className="rounded-lg border p-1.5 dark:border-stone-700" onClick={() => addLine(product, line.selectedOptionChoices, line.selectedAddonIds)}><Plus className="h-3.5 w-3.5" /></button>
              <button type="button" aria-label="حذف" className="rounded-lg p-1.5 text-rose-600" onClick={() => setCart((prev) => prev.filter((l) => l.key !== line.key))}><Trash2 className="h-4 w-4" /></button>
              <div className="flex w-full items-center gap-2">
                <label className="text-xs font-black text-stone-600 dark:text-stone-300">
                  {t(language, 'خصم هذا الصنف (ر.س)', 'Item discount')}
                </label>
                <input
                  className="w-24 rounded-lg border border-stone-300 px-2 py-1.5 text-sm outline-none focus:border-[#C9A227] dark:border-stone-700 dark:bg-stone-950"
                  value={line.itemDiscount} inputMode="decimal" placeholder="0"
                  aria-label={`خصم صنف ${product.name}`}
                  onChange={(e) => setCart((prev) => prev.map((l) => l.key === line.key ? { ...l, itemDiscount: e.target.value } : l))}
                />
                {(Number(line.itemDiscount) || 0) > 0 && (
                  <span className="text-xs font-bold text-emerald-700">
                    {t(language, 'بعد الخصم', 'After discount')}: {formatCurrency(Math.max(0, line.unitPrice * line.qty - (Number(line.itemDiscount) || 0)), org.currency, language)}
                  </span>
                )}
              </div>
              <div className="flex w-full flex-wrap items-center gap-2">
                {line.priceOverride !== undefined && line.priceOverride !== '' ? (
                  <>
                    <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-black text-amber-800 dark:bg-amber-950 dark:text-amber-200">
                      {t(language, `سعر معدّل يدوياً: ${formatCurrency(Number(line.priceOverride) || 0, org.currency, language)} للحبة`, 'Manual unit price')}
                    </span>
                    <button type="button"
                      onClick={() => setCart((prev) => prev.map((l) => l.key === line.key ? { ...l, priceOverride: '' } : l))}
                      className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-black dark:border-stone-700">
                      {t(language, 'رجوع لسعر الكتالوج', 'Back to catalog price')}
                    </button>
                  </>
                ) : priceEditKey === line.key ? (
                  <>
                    <label className="text-xs font-black">{t(language, 'السعر الجديد للحبة (ر.س)', 'New unit price')}</label>
                    <input className="w-24 rounded-lg border border-stone-300 px-2 py-1.5 text-sm outline-none focus:border-[#C9A227] dark:border-stone-700 dark:bg-stone-950"
                      value={priceEditValue} inputMode="decimal" placeholder={String(line.unitPrice)}
                      aria-label={`السعر الجديد لصنف ${product.name}`}
                      onChange={(e) => setPriceEditValue(e.target.value)} />
                    <button type="button"
                      onClick={() => {
                        const value = Number(priceEditValue);
                        if (!Number.isFinite(value) || value < 0) {
                          showToast(t(language, 'اكتب سعراً صحيحاً أكبر من أو يساوي صفر.', 'Enter a valid price.'), 'error');
                          return;
                        }
                        requirePin(`تعديل سعر «${product.name}» إلى ${value} ر.س`, () => {
                          setCart((prev) => prev.map((l) => l.key === line.key
                            ? { ...l, priceOverride: String(Math.round(value * 100) / 100) }
                            : l));
                          setPriceEditKey('');
                          setPriceEditValue('');
                        });
                      }}
                      className="rounded-lg bg-[#C9A227] px-4 py-2 text-sm font-black text-[#171512]">
                      {t(language, 'اعتماد السعر', 'Apply price')}
                    </button>
                    <button type="button" onClick={() => setPriceEditKey('')}
                      className="rounded-lg border border-stone-300 px-3 py-2 text-sm font-black dark:border-stone-700">
                      {t(language, 'إلغاء', 'Cancel')}
                    </button>
                  </>
                ) : (
                  <button type="button"
                    onClick={() => { setPriceEditKey(line.key); setPriceEditValue(String(line.unitPrice)); }}
                    className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-black dark:border-stone-700">
                    {t(language, 'تعديل سعر الحبة', 'Edit unit price')}
                    {!isManager && <span className="text-stone-500"> ({t(language, 'برمز المدير', 'manager PIN')})</span>}
                  </button>
                )}
              </div>
            </div>
          ))}
          <div>
            <p className={labelClass}>{t(language, 'نوع الطلب', 'Order type')}</p>
            <div className="grid grid-cols-3 gap-2">
              {orderTypeOptions.map((option) => (
                <button
                  key={option.id} type="button" onClick={() => setOrderType(option.id)}
                  aria-pressed={orderType === option.id}
                  className={`rounded-xl border-2 px-3 py-3 text-base font-black transition ${orderType === option.id ? 'border-[#C9A227] bg-[#FAF3DC] dark:bg-stone-800' : 'border-stone-300 dark:border-stone-700'}`}
                >
                  {language === 'ar' ? option.ar : option.en}
                </button>
              ))}
            </div>
            {orderType === 'dinein' && (
              <div className="mt-2">
                <label className={labelClass}>{t(language, 'رقم الطاولة', 'Table number')}</label>
                <input className={inputClass} value={tableNo} onChange={(e) => setTableNo(e.target.value)} inputMode="numeric" placeholder="5" />
              </div>
            )}
            {orderType === 'delivery' && (
              <div className="mt-2">
                <label className={labelClass}>{t(language, 'عنوان التوصيل', 'Delivery address')}</label>
                <input className={inputClass} value={deliveryAddress} onChange={(e) => setDeliveryAddress(e.target.value)} placeholder={t(language, 'الحي والشارع', 'District and street')} />
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelClass}>{t(language, `اسم ${terms.customerAr} (اختياري)`, 'Customer (optional)')}</label>
              <input className={inputClass} value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
            </div>
            <div>
              <label className={labelClass}>{t(language, 'الجوال (اختياري)', 'Phone (optional)')}</label>
              <input className={inputClass} value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} inputMode="tel" />
            </div>
            <div className="col-span-2">
              <label className={labelClass}>{t(language, 'اختر عميلاً محفوظاً (اختياري)', 'Pick a saved customer (optional)')}</label>
              <select
                className={inputClass} value=""
                aria-label="اختر عميلاً محفوظاً"
                onChange={(e) => {
                  const found = db.customers.find((c) => c.id === e.target.value);
                  if (found) { setCustomerName(found.name); setCustomerPhone(found.phone); }
                }}
              >
                <option value="">{t(language, '— عميل جديد / زبون عابر —', '— New / walk-in customer —')}</option>
                {db.customers.filter((c) => c.orgId === org.id)
                  .sort((a, b) => a.name.localeCompare(b.name, 'ar'))
                  .map((c) => (
                    <option key={c.id} value={c.id}>{c.name} — {c.phone}</option>
                  ))}
              </select>
              {phoneKey(customerPhone).length >= 9 && posSettings.loyaltyEnabled && (
                <p className="mt-1 text-xs font-black text-[#8A6508]">
                  {t(language,
                    `نقاط هذا العميل: ${customerLoyalty.balance} نقطة${customerLoyalty.pendingEarn > 0 ? ` (+${customerLoyalty.pendingEarn} بانتظار اكتمال فواتيرها)` : ''}${earnPreview > 0 ? ` · سيكسب ${earnPreview} نقطة من هذه الفاتورة` : ''}`,
                    `Customer points: ${customerLoyalty.balance}`)}
                </p>
              )}
            </div>
            <div>
              <label className={labelClass}>{t(language, 'خصم على الفاتورة كلها (ر.س)', 'Whole-invoice discount')}</label>
              <input className={inputClass} value={discount} onChange={(e) => setDiscount(e.target.value)} inputMode="decimal" placeholder="0" />
            </div>
            <div>
              <label className={labelClass}>{t(language, 'المستلم نقداً', 'Cash tendered')}</label>
              <input className={inputClass} value={tendered} onChange={(e) => setTendered(e.target.value)} inputMode="decimal" disabled={payment !== 'cash'} placeholder="0" />
            </div>
          </div>
          <div className="grid grid-cols-4 gap-2">
            <button type="button" onClick={() => setPayment('cash')} className={`flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-3 font-black ${payment === 'cash' ? 'border-[#C9A227] bg-[#FAF3DC] dark:bg-stone-800' : 'border-stone-300 dark:border-stone-700'}`}>
              <Banknote className="h-4 w-4" /> {t(language, 'نقدي', 'Cash')}
            </button>
            <button type="button" onClick={() => setPayment('card')} className={`flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-3 font-black ${payment === 'card' ? 'border-[#C9A227] bg-[#FAF3DC] dark:bg-stone-800' : 'border-stone-300 dark:border-stone-700'}`}>
              <CreditCard className="h-4 w-4" /> {t(language, 'شبكة', 'Card')}
            </button>
            <button type="button" onClick={() => setPayment('mixed')} className={`flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-3 font-black ${payment === 'mixed' ? 'border-[#C9A227] bg-[#FAF3DC] dark:bg-stone-800' : 'border-stone-300 dark:border-stone-700'}`}>
              <Wallet className="h-4 w-4" /> {t(language, 'مختلط', 'Mixed')}
            </button>
            <button type="button" onClick={() => setPayment('credit')} className={`flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-3 font-black ${payment === 'credit' ? 'border-amber-500 bg-amber-50 dark:bg-stone-800' : 'border-stone-300 dark:border-stone-700'}`}>
              <HandCoins className="h-4 w-4" /> {t(language, 'آجل', 'Credit')}
            </button>
          </div>
          {payment === 'credit' && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/40">
              <label className={labelClass}>{t(language, 'تاريخ الاستحقاق (اختياري)', 'Due date (optional)')}</label>
              <input className={inputClass} type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              <p className="mt-1 text-xs font-bold text-amber-800 dark:text-amber-200">
                {t(language, 'يأخذ العميل بضاعته الآن ويدفع لاحقاً؛ ينقص المخزون فوراً وتظهر الفاتورة في «فواتير آجلة غير مدفوعة» حتى تُسدد. اكتب اسم العميل وجواله أعلاه.', 'Customer takes the goods now and pays later; stock decrements now and the invoice waits in unpaid credit until settled. Enter name + mobile above.')}
              </p>
            </div>
          )}
          {payment === 'mixed' && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={labelClass}>{t(language, 'مبلغ الكاش (ر.س)', 'Cash amount')}</label>
                <input
                  className={inputClass} value={cashAmount} inputMode="decimal" placeholder="0"
                  onChange={(e) => {
                    setCashAmount(e.target.value);
                    const rest = Math.max(0, Math.round((grandTotal - (Number(e.target.value) || 0)) * 100) / 100);
                    setCardAmount(rest > 0 ? String(rest) : '');
                  }}
                />
              </div>
              <div>
                <label className={labelClass}>{t(language, 'مبلغ الشبكة (ر.س)', 'Card amount')}</label>
                <input
                  className={inputClass} value={cardAmount} inputMode="decimal" placeholder="0"
                  onChange={(e) => {
                    setCardAmount(e.target.value);
                    const rest = Math.max(0, Math.round((grandTotal - (Number(e.target.value) || 0)) * 100) / 100);
                    setCashAmount(rest > 0 ? String(rest) : '');
                  }}
                />
              </div>
              <p className="col-span-2 text-xs font-bold text-stone-500">
                {t(language, 'اكتب أحد المبلغين ويُحسب الثاني تلقائياً ليكمل الإجمالي.', 'Type one amount; the other completes the total.')}
              </p>
            </div>
          )}
          <div className="space-y-2 rounded-xl border border-dashed border-[#C9A227] p-3">
            <p className="flex items-center gap-2 text-sm font-black">
              <TicketPercent className="h-4 w-4 text-[#C9A227]" />
              {t(language, 'كوبون ونقاط ولاء', 'Coupon & loyalty points')}
            </p>
            {appliedCoupon ? (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="rounded-full bg-emerald-100 px-3 py-1.5 font-black text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                  {appliedCoupon.coupon.label}: -{formatCurrency(appliedCoupon.discount, org.currency, language)}
                </span>
                <button type="button" onClick={() => { setAppliedCoupon(null); setCouponCode(''); }}
                  className="rounded-lg border border-rose-300 px-3 py-1.5 font-black text-rose-700">
                  {t(language, 'إزالة الكوبون', 'Remove coupon')}
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <input className={inputClass} value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value)}
                  placeholder={t(language, 'كود الكوبون', 'Coupon code')}
                  aria-label="كود الكوبون" />
                <button type="button" onClick={() => void applyCoupon()}
                  className="shrink-0 rounded-xl bg-[#171512] px-5 py-2.5 font-black text-white dark:bg-[#C9A227] dark:text-[#171512]">
                  {t(language, 'تطبيق', 'Apply')}
                </button>
              </div>
            )}
            {posSettings.loyaltyEnabled && (
              appliedRedeem ? (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1.5 font-black text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                    <Gift className="h-4 w-4" />
                    {t(language,
                      `استُبدلت ${appliedRedeem.points} نقطة: -${formatCurrency(appliedRedeem.discount, org.currency, language)}`,
                      `Redeemed ${appliedRedeem.points} points`)}
                  </span>
                  <button type="button" onClick={() => { setAppliedRedeem(null); setRedeemPointsInput(''); }}
                    className="rounded-lg border border-rose-300 px-3 py-1.5 font-black text-rose-700">
                    {t(language, 'إلغاء الاستبدال', 'Cancel redeem')}
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <input className={inputClass} value={redeemPointsInput} inputMode="numeric"
                    onChange={(e) => setRedeemPointsInput(e.target.value)}
                    placeholder={t(language, 'نقاط للاستبدال (فارغ = الكل)', 'Points to redeem (empty = all)')}
                    aria-label="نقاط للاستبدال" />
                  <button type="button" onClick={applyRedeem}
                    className="flex shrink-0 items-center gap-1.5 rounded-xl border-2 border-[#C9A227] px-4 py-2.5 font-black">
                    <Gift className="h-4 w-4" /> {t(language, 'استبدال النقاط', 'Redeem')}
                  </button>
                </div>
              )
            )}
          </div>
          <div className="space-y-1 text-sm">
            <p className="flex justify-between"><span>{t(language, 'المجموع', 'Subtotal')}</span><b>{formatCurrency(subtotal, org.currency, language)}</b></p>
            {totalsCalc.offerDiscount > 0 && <p className="flex justify-between text-emerald-700"><span>{t(language, 'خصم العروض', 'Offer discount')}</span><b>-{formatCurrency(totalsCalc.offerDiscount, org.currency, language)}</b></p>}
            {totalsCalc.itemDiscountTotal > 0 && <p className="flex justify-between text-emerald-700"><span>{t(language, 'خصم الأصناف', 'Item discounts')}</span><b>-{formatCurrency(totalsCalc.itemDiscountTotal, org.currency, language)}</b></p>}
            {manualDiscount > 0 && <p className="flex justify-between text-emerald-700"><span>{t(language, 'خصم الفاتورة', 'Invoice discount')}</span><b>-{formatCurrency(Math.min(manualDiscount, discountValue), org.currency, language)}</b></p>}
            {couponDiscount > 0 && <p className="flex justify-between text-emerald-700"><span>{t(language, 'خصم الكوبون', 'Coupon discount')}</span><b>-{formatCurrency(couponDiscount, org.currency, language)}</b></p>}
            {loyaltyDiscount > 0 && <p className="flex justify-between text-emerald-700"><span>{t(language, 'خصم النقاط', 'Points discount')}</span><b>-{formatCurrency(loyaltyDiscount, org.currency, language)}</b></p>}
            {totalsCalc.taxAmount > 0 && (
              <>
                <p className="flex justify-between"><span>{t(language, 'المجموع قبل الضريبة', 'Before tax')}</span><b>{formatCurrency(totalsCalc.netBeforeTax, org.currency, language)}</b></p>
                <p className="flex justify-between"><span>{t(language, `الضريبة (${totalsCalc.taxPercent}٪)`, `Tax (${totalsCalc.taxPercent}%)`)}</span><b>{formatCurrency(totalsCalc.taxAmount, org.currency, language)}</b></p>
              </>
            )}
            <p className="flex justify-between text-lg font-black"><span>{t(language, 'الإجمالي', 'Total')}</span><span>{formatCurrency(grandTotal, org.currency, language)}</span></p>
            {change !== null && <p className="flex justify-between font-bold text-emerald-700"><span>{t(language, 'الباقي للعميل', 'Change')}</span><span>{formatCurrency(change, org.currency, language)}</span></p>}
          </div>
          <button type="button" disabled={selling || cartDetailed.length === 0 || !branch} onClick={sell}
            className="w-full rounded-xl bg-[#C9A227] px-4 py-3 font-black text-[#171512] disabled:opacity-40">
            {selling ? t(language, 'جارٍ البيع…', 'Selling…')
              : payment === 'credit'
                ? `${t(language, 'حفظ بيع آجل', 'Save credit sale')} — ${formatCurrency(grandTotal, org.currency, language)}`
                : exchangeLink
                  ? `${t(language, 'إتمام بيع الاستبدال', 'Complete exchange sale')} — ${formatCurrency(grandTotal, org.currency, language)}`
                  : `${terms.sellAr} — ${formatCurrency(grandTotal, org.currency, language)}`}
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={cartDetailed.length === 0} onClick={holdInvoice}
              className="flex items-center justify-center gap-2 rounded-xl border-2 border-stone-300 px-3 py-3 font-black disabled:opacity-40 dark:border-stone-700">
              <PauseCircle className="h-4 w-4" /> {t(language, 'تعليق الفاتورة', 'Hold invoice')}
            </button>
            <button type="button" disabled={cartDetailed.length === 0} onClick={clearCart}
              className="flex items-center justify-center gap-2 rounded-xl border-2 border-stone-300 px-3 py-3 font-black text-rose-700 disabled:opacity-40 dark:border-stone-700">
              <Trash2 className="h-4 w-4" /> {t(language, 'إفراغ السلة', 'Clear cart')}
            </button>
          </div>
          {lastSale && (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => printSale(lastSale)} className="flex items-center justify-center gap-2 rounded-xl border border-stone-300 px-3 py-3 font-black dark:border-stone-700">
                <Printer className="h-4 w-4" /> {t(language, `طباعة / PDF ${lastSale.orderNumber}`, 'Print / PDF')}
              </button>
              <a href={invoiceWhatsAppUrl(lastSale, store.name, (n) => formatCurrency(n, org.currency, language))}
                target="_blank" rel="noreferrer"
                className="flex items-center justify-center gap-2 rounded-xl border border-emerald-600 px-3 py-3 font-black text-emerald-700 dark:text-emerald-300">
                <MessageCircle className="h-4 w-4" /> {t(language, 'إرسال واتساب', 'Send WhatsApp')}
              </a>
            </div>
          )}
        </div>
      </div>

      {held.length > 0 && (
        <div className={cardClass}>
          <h3 className="mb-2 flex items-center gap-2 font-black">
            <Clock className="h-4 w-4 text-[#C9A227]" />
            {t(language, `الفواتير المعلقة على هذا الجهاز (${held.length})`, `Held invoices on this device (${held.length})`)}
          </h3>
          <div className="space-y-2">
            {held.map((invoice) => (
              <div key={invoice.id} className="flex flex-wrap items-center gap-2 text-sm">
                <b>{invoice.customerName || t(language, 'زبون الكاشير', 'POS customer')}</b>
                {invoice.orderType === 'dinein' && invoice.tableNo && (
                  <span className="rounded-full bg-[#FAF3DC] px-2 py-0.5 text-xs font-black dark:bg-stone-800">
                    {t(language, `محلي — طاولة ${invoice.tableNo}`, `Dine-in — table ${invoice.tableNo}`)}
                  </span>
                )}
                <span className="text-stone-500">
                  {invoice.cart.reduce((n, l) => n + l.qty, 0)} {t(language, 'صنف', 'items')} · {new Date(invoice.heldAt).toLocaleTimeString('ar-SA')}
                </span>
                <b className="ms-auto">{formatCurrency(invoice.grandTotal, org.currency, language)}</b>
                <button type="button" onClick={() => restoreHeld(invoice)}
                  className="rounded-lg bg-[#C9A227] px-4 py-2 font-black text-[#171512]">
                  {t(language, 'استرجاع', 'Restore')}
                </button>
                <button type="button" aria-label="حذف الفاتورة المعلقة"
                  onClick={() => saveHeld(held.filter((h) => h.id !== invoice.id))}
                  className="rounded-lg border border-rose-300 px-3 py-2 font-bold text-rose-700">
                  {t(language, 'حذف', 'Delete')}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className={cardClass}>
          <h3 className="mb-2 font-black">{t(language, 'الوردية والدرج النقدي', 'Shift & cash drawer')}</h3>
          {!shift ? (
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-44 flex-1">
                <label className={labelClass}>{t(language, 'عهدة الدرج عند الفتح (ر.س)', 'Opening cash')}</label>
                <input className={inputClass} value={openingCash} onChange={(e) => setOpeningCash(e.target.value)} inputMode="decimal" placeholder="0" />
              </div>
              <button type="button" onClick={openShift} className="rounded-xl bg-[#171512] px-4 py-2.5 font-black text-white dark:bg-[#C9A227] dark:text-[#171512]">
                {t(language, 'فتح وردية', 'Open shift')}
              </button>
            </div>
          ) : (
            <div className="space-y-1 text-sm">
              <p>{t(language, 'الكاشير', 'Cashier')}: <b>{shift.cashier}</b> · {t(language, 'فواتير', 'Invoices')}: <b>{totals?.count ?? 0}</b></p>
              <p>{t(language, 'مبيعات الوردية', 'Shift sales')}: <b>{formatCurrency(totals?.sales ?? 0, org.currency, language)}</b>
                {' '}({t(language, 'نقدي', 'cash')} {formatCurrency(totals?.cash ?? 0, org.currency, language)} · {t(language, 'بطاقة', 'card')} {formatCurrency(totals?.card ?? 0, org.currency, language)})</p>
              {(totals?.returns ?? 0) > 0 && <p>{t(language, 'مرتجعات الوردية', 'Shift returns')}: <b>{formatCurrency(totals?.returns ?? 0, org.currency, language)}</b></p>}
              {(totals?.creditPending ?? 0) > 0 && <p className="font-bold text-amber-700">{t(language, 'آجل غير مسدد في هذه الوردية', 'Unpaid credit this shift')}: <b>{formatCurrency(totals?.creditPending ?? 0, org.currency, language)}</b></p>}
              <p>{t(language, 'المتوقع في الدرج نقداً', 'Expected cash in drawer')}: <b>{formatCurrency(expectedDrawer, org.currency, language)}</b>
                {' '}· {t(language, 'المتوقع شبكة', 'Expected card')}: <b>{formatCurrency(expectedCardTotal, org.currency, language)}</b></p>
              <div className="mt-3 rounded-xl border border-dashed border-stone-300 p-3 dark:border-stone-700">
                <p className="mb-2 font-black">{t(language, 'مصروفات الدرج أثناء الوردية (نثريات)', 'Drawer expenses during the shift')}</p>
                {shiftExpenses.length > 0 && (
                  <ul className="mb-2 space-y-1.5">
                    {shiftExpenses.map((expense) => (
                      <li key={expense.id} className="flex flex-wrap items-center gap-2">
                        <b>{expense.reason}</b>
                        <span className="text-stone-500">{new Date(expense.at).toLocaleTimeString('ar-SA')} · {expense.byName}</span>
                        <b className="ms-auto">{formatCurrency(expense.amount, org.currency, language)}</b>
                        <button type="button" onClick={() => removeExpense(expense.id)}
                          className="rounded-lg border border-rose-300 px-2.5 py-1 text-xs font-black text-rose-700">
                          {t(language, 'حذف', 'Delete')}
                        </button>
                      </li>
                    ))}
                    <li className="flex justify-between border-t border-dashed border-stone-200 pt-1.5 font-black dark:border-stone-700">
                      <span>{t(language, 'إجمالي المصروفات', 'Total expenses')}</span>
                      <span>{formatCurrency(shiftExpensesTotal, org.currency, language)}</span>
                    </li>
                  </ul>
                )}
                <div className="flex flex-wrap gap-2">
                  <input className={`${inputClass} max-w-32`} value={expenseAmount} inputMode="decimal"
                    onChange={(e) => setExpenseAmount(e.target.value)}
                    placeholder={t(language, 'المبلغ', 'Amount')} aria-label="مبلغ المصروف" />
                  <input className={`${inputClass} min-w-40 flex-1`} value={expenseReason}
                    onChange={(e) => setExpenseReason(e.target.value)}
                    placeholder={t(language, 'السبب: نثريات / توصيل / صيانة…', 'Reason')}
                    aria-label="سبب المصروف" />
                  <button type="button" onClick={addExpense}
                    className="flex items-center gap-1.5 rounded-xl bg-[#171512] px-4 py-2.5 font-black text-white dark:bg-[#C9A227] dark:text-[#171512]">
                    <Plus className="h-4 w-4" /> {t(language, 'تسجيل مصروف', 'Add expense')}
                  </button>
                </div>
              </div>
              <div className="mt-3 rounded-xl border border-[#C9A227] bg-[#FAF7F0] p-3 dark:bg-stone-950">
                <p className="mb-2 font-black">{t(language, 'تقفيل Z — عدّ الدرج والشبكة ثم أغلق', 'Z closing — count cash & card, then close')}</p>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className={labelClass}>{t(language, 'النقدي الفعلي في الدرج (ر.س)', 'Counted cash')}</label>
                    <input className={inputClass} value={countedCash} inputMode="decimal"
                      onChange={(e) => setCountedCash(e.target.value)} placeholder="0" />
                    {countedCash.trim() !== '' && (
                      <p className={`mt-1 text-xs font-black ${Math.abs((Number(countedCash) || 0) - expectedDrawer) < 0.005 ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {varianceLabelAr(Math.round(((Number(countedCash) || 0) - expectedDrawer) * 100) / 100,
                          (n) => formatCurrency(n, org.currency, language))}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className={labelClass}>{t(language, 'الشبكة الفعلية (ر.س)', 'Counted card')}</label>
                    <input className={inputClass} value={countedCard} inputMode="decimal"
                      onChange={(e) => setCountedCard(e.target.value)} placeholder="0" />
                    {countedCard.trim() !== '' && (
                      <p className={`mt-1 text-xs font-black ${Math.abs((Number(countedCard) || 0) - expectedCardTotal) < 0.005 ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {varianceLabelAr(Math.round(((Number(countedCard) || 0) - expectedCardTotal) * 100) / 100,
                          (n) => formatCurrency(n, org.currency, language))}
                      </p>
                    )}
                  </div>
                </div>
                <button type="button" onClick={() => void closeShift()}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#C9A227] px-4 py-3 font-black text-[#171512]">
                  <Printer className="h-4 w-4" /> {t(language, 'تقفيل Z وطباعة التقرير وإغلاق الوردية', 'Z close, print & end shift')}
                </button>
              </div>
            </div>
          )}
        </div>

        <CreditInvoicesCard
          org={org} store={store}
          onPrint={printSale}
          onSettle={settleCredit}
          onCancel={cancelCredit}
          busyId={settling}
        />
      </div>

      <PosCustomersCard
        org={org} store={store} settings={posSettings}
        onPrint={printSale}
        onSettle={settleCredit}
        busyId={settling}
        onPick={(name, phone) => { setCustomerName(name); setCustomerPhone(phone); searchRef.current?.focus(); }}
      />

      <InvoiceSearchCard
        org={org} store={store}
        onPrint={printSale}
        onReturn={doReturnLines}
        onDeleteInvoice={deleteInvoice}
        busyId={returning}
      />

      {isManager && (
        <PosSettingsCard
          org={org} store={store} settings={posSettings}
          pinSource={pinSource}
          onPinSaved={(hash, source) => { setPinHash(hash); setPinSource(source); }}
          pinDeviceKey={pinDeviceKey}
          saveSettings={async (next) => {
            await updateStoreProfile(org.id, {
              palette: { ...store.palette, posJson: encodePosSettings(next) },
            });
          }}
        />
      )}

      {pinPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3" role="dialog" aria-modal="true" aria-label="رمز المدير">
          <div className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl dark:bg-stone-900">
            <h3 className="flex items-center gap-2 text-lg font-black">
              <KeyRound className="h-5 w-5 text-[#C9A227]" />
              {t(language, 'رمز المدير مطلوب', 'Manager PIN required')}
            </h3>
            <p className="mt-1 text-sm font-bold text-stone-600 dark:text-stone-300">{pinPrompt.label}</p>
            <label className={`${labelClass} mt-4`}>{t(language, 'أدخل رمز المدير', 'Enter manager PIN')}</label>
            <input
              className={`${inputClass} text-center text-2xl tracking-[0.4em]`}
              value={pinInput} inputMode="numeric" type="password" autoFocus
              onChange={(e) => setPinInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 12))}
              onKeyDown={(e) => { if (e.key === 'Enter') void confirmPin(); }}
              aria-label="رمز المدير"
            />
            <div className="mt-4 flex gap-2">
              <button type="button" disabled={pinBusy || pinInput.length < 6} onClick={() => void confirmPin()}
                className="flex-1 rounded-xl bg-[#C9A227] px-4 py-3 font-black text-[#171512] disabled:opacity-40">
                {pinBusy ? '…' : t(language, 'اعتماد', 'Approve')}
              </button>
              <button type="button" onClick={() => { setPinPrompt(null); setPinInput(''); }}
                className="rounded-xl border border-stone-300 px-4 py-3 font-black dark:border-stone-700">
                {t(language, 'إلغاء', 'Cancel')}
              </button>
            </div>
          </div>
        </div>
      )}

      {!isCashierOnly(session?.role, session?.permissions ?? []) && (
        <SuppliersPurchasesCard org={org} branchId={branch?.id ?? ''} branchName={branch?.name ?? ''} />
      )}


      {pendingProduct && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-3 sm:items-center" role="dialog" aria-modal="true" aria-label={`اختيار خيارات ${pendingProduct.name}`}>
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl dark:bg-stone-900">
            <div className="mb-1 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-black">{pendingProduct.name}</h3>
                <p className="text-sm text-stone-500">
                  {t(language, 'اختر الحجم والخيارات ثم أضف إلى سلة البيع.', 'Choose size/options, then add to the sale cart.')}
                </p>
              </div>
              <button type="button" aria-label="إغلاق" onClick={() => setPendingProduct(null)}
                className="rounded-full border border-stone-300 p-2 dark:border-stone-700">
                <X className="h-4 w-4" />
              </button>
            </div>
            {optionGroupsOf(pendingProduct).map((group) => {
              const bounds = optionGroupBounds(group);
              const missing = (pendingOptions[group.id]?.length ?? 0) < bounds.minSelect;
              return (
                <fieldset key={group.id} className="mt-4">
                  <legend className="text-sm font-black">
                    {group.name}
                    {bounds.minSelect > 0 && (
                      <span className={missing ? 'text-rose-600' : 'text-emerald-700'}>
                        {' '}({t(language, 'إلزامي', 'required')})
                      </span>
                    )}
                  </legend>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {group.choices.map((choice) => {
                      const active = (pendingOptions[group.id] ?? []).includes(choice.id);
                      return (
                        <button key={choice.id} type="button" aria-pressed={active}
                          onClick={() => togglePending('option', group.id, choice.id, bounds.maxSelect)}
                          className={`rounded-2xl border-2 px-3 py-3 text-start transition ${active ? 'border-[#C9A227] bg-[#FAF3DC] dark:bg-stone-800' : 'border-stone-200 hover:border-[#C9A227] dark:border-stone-700'}`}>
                          <span className="flex items-center justify-between gap-1 text-sm font-black">
                            {choice.label}
                            {active && <Check className="h-4 w-4 text-[#8A6508]" />}
                          </span>
                          <span className="mt-1 block text-xs font-bold text-[#8A6508]">
                            {choice.priceDelta > 0
                              ? `+${formatCurrency(choice.priceDelta, org.currency, language)}`
                              : choice.priceDelta < 0
                                ? formatCurrency(choice.priceDelta, org.currency, language)
                                : t(language, 'بلا زيادة', 'No extra')}
                          </span>
                          <span className="block text-[11px] text-stone-500">
                            {t(language, 'الإجمالي', 'Total')}: {formatCurrency(priceOf(pendingProduct) + choice.priceDelta, org.currency, language)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              );
            })}
            {addonGroupsOf(pendingProduct).map((group) => {
              const bounds = addonGroupBounds(group);
              const missing = (pendingAddons[group.id]?.length ?? 0) < bounds.minSelect;
              return (
                <fieldset key={group.id} className="mt-4">
                  <legend className="text-sm font-black">
                    {group.name}
                    {bounds.minSelect > 0 && (
                      <span className={missing ? 'text-rose-600' : 'text-emerald-700'}>
                        {' '}({t(language, 'إلزامي', 'required')})
                      </span>
                    )}
                  </legend>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {group.items.map((item) => {
                      const active = (pendingAddons[group.id] ?? []).includes(item.id);
                      return (
                        <button key={item.id} type="button" aria-pressed={active}
                          onClick={() => togglePending('addon', group.id, item.id, bounds.maxSelect)}
                          className={`rounded-2xl border-2 px-3 py-3 text-start transition ${active ? 'border-[#C9A227] bg-[#FAF3DC] dark:bg-stone-800' : 'border-stone-200 hover:border-[#C9A227] dark:border-stone-700'}`}>
                          <span className="flex items-center justify-between gap-1 text-sm font-black">
                            {item.label}
                            {active && <Check className="h-4 w-4 text-[#8A6508]" />}
                          </span>
                          <span className="mt-1 block text-xs font-bold text-[#8A6508]">
                            {item.price > 0 ? `+${formatCurrency(item.price, org.currency, language)}` : t(language, 'بلا زيادة', 'No extra')}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              );
            })}
            {pendingMissing.length > 0 && (
              <p className="mt-4 rounded-xl bg-rose-50 px-3 py-2 text-sm font-bold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300" role="alert">
                {t(language,
                  `اختر ${pendingMissing.map((n) => `«${n}»`).join(' و')} أولاً.`,
                  'Choose the required options first.')}
              </p>
            )}
            <div className="mt-5 flex gap-2">
              <button type="button" onClick={confirmPending} disabled={pendingMissing.length > 0}
                className="flex-1 rounded-xl bg-[#C9A227] px-4 py-3 font-black text-[#171512] disabled:opacity-40">
                {t(language, 'أضف إلى سلة البيع', 'Add to sale cart')} — {formatCurrency(priceOf(pendingProduct) + pendingExtras, org.currency, language)}
              </button>
              <button type="button" onClick={() => setPendingProduct(null)}
                className="rounded-xl border border-stone-300 px-4 py-3 font-bold dark:border-stone-700">
                {t(language, 'إلغاء', 'Cancel')}
              </button>
            </div>
          </div>
        </div>
      )}

      {!isCashierOnly(session?.role, session?.permissions ?? []) && (
        <GroceryTools org={org} store={store} />
      )}
    </div>
  );
};

/**
 * Phase 2 cards (محمد 2026-12-29): unpaid credit follow-up, invoice
 * search with reprint/WhatsApp/PDF + single-item return/exchange,
 * and suppliers/purchases. Big Arabic buttons; every action is a
 * real order/record — nothing here fakes a save.
 */
const CreditInvoicesCard: React.FC<{
  org: Organization;
  store: StoreProfile;
  onPrint: (order: Order) => void;
  onSettle: (order: Order, method: 'cash' | 'card') => void;
  onCancel: (order: Order) => void;
  busyId: string;
}> = ({ org, store, onPrint, onSettle, onCancel, busyId }) => {
  const { language } = useTheme();
  const { db } = usePlatform();
  const todayKey = new Date().toISOString().slice(0, 10);
  const summary = creditSummary(db.orders, org.id, todayKey);
  const money = (n: number) => formatCurrency(n, org.currency, language);
  return (
    <div className={cardClass}>
      <h3 className="mb-1 flex items-center gap-2 font-black">
        <HandCoins className="h-5 w-5 text-amber-600" />
        {t(language, 'فواتير آجلة غير مدفوعة', 'Unpaid credit invoices')}
        {summary.pending.length > 0 && (
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-black text-amber-800 dark:bg-amber-950 dark:text-amber-200">
            {summary.pending.length} · {money(summary.pendingTotal)}
          </span>
        )}
      </h3>
      {summary.pending.length === 0 && (
        <p className="text-sm text-stone-500">
          {t(language, 'لا فواتير آجلة معلقة. البيع الآجل من زر «آجل» في سلة البيع.', 'No unpaid credit invoices. Use the Credit button in the sale cart.')}
        </p>
      )}
      <div className="space-y-3">
        {summary.pending.map((order) => {
          const marker = parsePosMarker(order.notes);
          const overdue = summary.overdue.some((o) => o.id === order.id);
          return (
            <div key={order.id} className="rounded-xl border border-amber-200 p-3 dark:border-amber-900">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <b>{order.orderNumber}</b>
                <span className="font-bold">{order.customerName}</span>
                <span className="text-stone-500" dir="ltr">{order.customerPhone}</span>
                {marker?.dueDate && (
                  <span className={`rounded-full px-2 py-0.5 text-xs font-black ${overdue ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300' : 'bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300'}`}>
                    {overdue ? t(language, 'متأخرة — استحقت', 'Overdue — due') : t(language, 'تستحق', 'Due')} {marker.dueDate}
                  </span>
                )}
                <b className="ms-auto text-base">{money(order.grandTotal)}</b>
              </div>
              <p className="mt-0.5 text-xs text-stone-500">
                {order.items.map((i) => `${i.productName} ×${i.quantity}`).join('، ')}
                {' · '}{new Date(order.createdAt).toLocaleString('ar-SA')}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" disabled={busyId === order.id} onClick={() => onSettle(order, 'cash')}
                  className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 font-black text-white disabled:opacity-40">
                  <Banknote className="h-4 w-4" /> {t(language, 'سداد نقدي', 'Settle cash')}
                </button>
                <button type="button" disabled={busyId === order.id} onClick={() => onSettle(order, 'card')}
                  className="flex items-center gap-1.5 rounded-xl bg-[#171512] px-4 py-2.5 font-black text-white disabled:opacity-40 dark:bg-[#C9A227] dark:text-[#171512]">
                  <CreditCard className="h-4 w-4" /> {t(language, 'سداد شبكة', 'Settle card')}
                </button>
                <a href={creditReminderWhatsAppUrl(order, store.name, money)} target="_blank" rel="noreferrer"
                  className="flex items-center gap-1.5 rounded-xl border border-emerald-600 px-4 py-2.5 font-black text-emerald-700 dark:text-emerald-300">
                  <MessageCircle className="h-4 w-4" /> {t(language, 'تذكير واتساب', 'WhatsApp reminder')}
                </a>
                <button type="button" onClick={() => onPrint(order)}
                  className="flex items-center gap-1.5 rounded-xl border border-stone-300 px-4 py-2.5 font-black dark:border-stone-700">
                  <Printer className="h-4 w-4" /> {t(language, 'طباعة / PDF', 'Print / PDF')}
                </button>
                <button type="button" disabled={busyId === order.id} onClick={() => onCancel(order)}
                  className="rounded-xl border border-rose-300 px-4 py-2.5 font-black text-rose-700 disabled:opacity-40">
                  {t(language, 'إلغاء وإعادة للمخزون', 'Cancel & restock')}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const InvoiceSearchCard: React.FC<{
  org: Organization;
  store: StoreProfile;
  onPrint: (order: Order) => void;
  onReturn: (order: Order, lines: ReturnLineRequest[], payment: 'cash' | 'card', exchange: boolean) => void;
  onDeleteInvoice?: (order: Order) => void;
  busyId: string;
}> = ({ org, store, onPrint, onReturn, onDeleteInvoice, busyId }) => {
  const { language } = useTheme();
  const { db } = usePlatform();
  const [filters, setFilters] = useState(EMPTY_INVOICE_FILTERS);
  const queryInputRef = useRef<HTMLInputElement>(null);
  const [expandedId, setExpandedId] = useState('');
  const [refundPayment, setRefundPayment] = useState<'cash' | 'card'>('cash');
  const [returnQtys, setReturnQtys] = useState<Record<string, string>>({});
  const money = (n: number) => formatCurrency(n, org.currency, language);
  const orgOrders = useMemo(() => db.orders.filter((o) => o.orgId === org.id), [db.orders, org.id]);
  const cashiers = useMemo(() => cashierNames(orgOrders), [orgOrders]);
  const results = useMemo(
    () => searchInvoices(db.orders, org.id, filters, 50),
    [db.orders, org.id, filters]
  );
  const set = (patch: Partial<typeof filters>) => setFilters((prev) => ({ ...prev, ...patch }));

  return (
    <div className={cardClass}>
      <h3 className="mb-1 flex items-center gap-2 font-black">
        <FileText className="h-5 w-5 text-[#C9A227]" />
        {t(language, 'بحث الفواتير — إعادة طباعة ومرتجع واستبدال', 'Invoice search — reprint, return, exchange')}
      </h3>
      <p className="mb-3 text-xs text-stone-500">
        {t(language, 'ابحث برقم الفاتورة أو اسم العميل أو جواله، وصفِّ بالتاريخ واسم الكاشير. زر الطباعة يفتح نافذة الطباعة ومنها «حفظ PDF».', 'Search by invoice number, customer or phone; filter by date and cashier. Print opens the dialog where you can save PDF.')}
      </p>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <div className="lg:col-span-2">
          <label className={labelClass}>{t(language, 'رقم الفاتورة / العميل / الجوال', 'Invoice no. / customer / phone')}</label>
          {/* Uncontrolled on purpose: a controlled value here could
              refuse text replacement after the first entry when the
              live orders subscription re-rendered mid-typing
              (manual live test 2026-12-29). The DOM owns the text;
              state only mirrors it for filtering. */}
          <div className="flex gap-2">
            <input ref={queryInputRef} className={inputClass} defaultValue=""
              onChange={(e) => set({ query: e.target.value })}
              placeholder="MJ-…" />
            <button type="button"
              onClick={() => {
                if (queryInputRef.current) queryInputRef.current.value = '';
                set({ query: '' });
                queryInputRef.current?.focus();
              }}
              className="shrink-0 rounded-xl border border-stone-300 px-3 py-2.5 font-black dark:border-stone-700">
              {t(language, 'مسح', 'Clear')}
            </button>
          </div>
        </div>
        <div>
          <label className={labelClass}>{t(language, 'من تاريخ', 'From')}</label>
          <input className={inputClass} type="date" value={filters.dateFrom}
            onChange={(e) => set({ dateFrom: e.target.value })} />
        </div>
        <div>
          <label className={labelClass}>{t(language, 'إلى تاريخ', 'To')}</label>
          <input className={inputClass} type="date" value={filters.dateTo}
            onChange={(e) => set({ dateTo: e.target.value })} />
        </div>
        <div>
          <label className={labelClass}>{t(language, 'الكاشير', 'Cashier')}</label>
          <select className={inputClass} value={filters.cashier}
            onChange={(e) => set({ cashier: e.target.value })}>
            <option value="">{t(language, 'كل الكاشير', 'All cashiers')}</option>
            {cashiers.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-2" role="tablist" aria-label="نوع الفاتورة">
        {([
          ['all', 'الكل'], ['pos_sale', 'بيع كاشير'], ['pos_return', 'مرتجع'],
          ['credit_pending', 'آجل غير مدفوعة'], ['website', 'طلبات الموقع'],
        ] as Array<[InvoiceKindFilter, string]>).map(([kind, label]) => (
          <button key={kind} type="button" onClick={() => set({ kind })}
            aria-pressed={filters.kind === kind}
            className={`rounded-full border-2 px-4 py-2 text-sm font-black transition ${filters.kind === kind ? 'border-[#C9A227] bg-[#FAF3DC] dark:bg-stone-800' : 'border-stone-300 dark:border-stone-700'}`}>
            {label}
          </button>
        ))}
        <span className="ms-auto self-center text-xs font-bold text-stone-500">
          {t(language, `${results.length} فاتورة`, `${results.length} invoices`)}
        </span>
      </div>

      <div className="mt-3 space-y-2">
        {results.length === 0 && (
          <p className="py-6 text-center text-sm text-stone-500">
            {t(language, 'لا فواتير مطابقة؛ جرّب رقماً آخر أو وسّع التاريخ.', 'No matching invoices.')}
          </p>
        )}
        {results.map((order) => {
          const marker = parsePosMarker(order.notes);
          const expanded = expandedId === order.id;
          const canReturn = order.status === 'completed' && marker?.kind !== 'return';
          return (
            <div key={order.id} className="rounded-xl border border-stone-200 p-3 dark:border-stone-700">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <b>{order.orderNumber}</b>
                <span className="rounded-full bg-[#FAF3DC] px-2 py-0.5 text-xs font-black dark:bg-stone-800">
                  {invoiceKindLabelAr(order)}
                </span>
                <span className="font-bold">{order.customerName}</span>
                {marker?.cashier && (
                  <span className="text-xs text-stone-500">{t(language, 'الكاشير', 'Cashier')}: {marker.cashier}</span>
                )}
                <span className="text-xs text-stone-500">{new Date(order.createdAt).toLocaleString('ar-SA')}</span>
                <b className="ms-auto text-base">{money(order.grandTotal)}</b>
              </div>
              <p className="mt-0.5 truncate text-xs text-stone-500">
                {order.items.map((i) => `${i.productName} ×${i.quantity}`).join('، ')}
                {creditSettledLabelAr(order) ? ` · ${creditSettledLabelAr(order)}` : ''}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" onClick={() => onPrint(order)}
                  className="flex items-center gap-1.5 rounded-xl border border-stone-300 px-4 py-2.5 font-black dark:border-stone-700">
                  <Printer className="h-4 w-4" /> {t(language, 'إعادة طباعة / PDF', 'Reprint / PDF')}
                </button>
                <a href={invoiceWhatsAppUrl(order, store.name, money)} target="_blank" rel="noreferrer"
                  className="flex items-center gap-1.5 rounded-xl border border-emerald-600 px-4 py-2.5 font-black text-emerald-700 dark:text-emerald-300">
                  <MessageCircle className="h-4 w-4" /> {t(language, 'واتساب', 'WhatsApp')}
                </a>
                {onDeleteInvoice && order.status !== 'cancelled' && parsePosMarker(order.notes)?.kind !== 'return' && (
                  <button type="button" onClick={() => onDeleteInvoice(order)}
                    className="flex items-center gap-1.5 rounded-xl border border-rose-300 px-4 py-2.5 font-black text-rose-700">
                    <Trash2 className="h-4 w-4" />
                    {order.status === 'completed'
                      ? t(language, 'حذف من المبيعات (مرتجع كامل)', 'Delete from sales (full return)')
                      : t(language, 'حذف/إلغاء الفاتورة', 'Delete/cancel invoice')}
                  </button>
                )}
                <button type="button" onClick={() => setExpandedId(expanded ? '' : order.id)}
                  aria-expanded={expanded}
                  className="flex items-center gap-1.5 rounded-xl bg-[#171512] px-4 py-2.5 font-black text-white dark:bg-[#C9A227] dark:text-[#171512]">
                  <RotateCcw className="h-4 w-4" />
                  {expanded ? t(language, 'إغلاق التفاصيل', 'Close details') : t(language, 'الأصناف والمرتجع', 'Items & return')}
                </button>
              </div>
              {expanded && (
                <div className="mt-3 space-y-2 border-t border-dashed border-stone-200 pt-3 dark:border-stone-700">
                  {!canReturn && (
                    <p className="text-xs font-bold text-amber-700">
                      {isCreditPending(order)
                        ? t(language, 'فاتورة آجلة غير مسددة: سدّدها أو ألغها من بطاقة الآجل قبل أي مرتجع.', 'Unpaid credit: settle or cancel it before any return.')
                        : marker?.kind === 'return'
                          ? t(language, 'هذه فاتورة مرتجع؛ لا مرتجع عليها.', 'This is a return invoice.')
                          : t(language, 'المرتجع للفواتير المكتملة فقط.', 'Returns are for completed invoices only.')}
                    </p>
                  )}
                  {order.items.map((item, index) => {
                    const remaining = returnableQty(order, orgOrders, item);
                    const qtyKey = `${order.id}:${index}`;
                    const qty = Math.max(0, Math.floor(Number(returnQtys[qtyKey] ?? '1') || 0));
                    const refundShare = item.quantity > 0
                      ? Math.round(((item.lineTotal * Math.min(qty, remaining)) / item.quantity) * 100) / 100
                      : 0;
                    return (
                      <div key={qtyKey} className="flex flex-wrap items-center gap-2 text-sm">
                        <div className="min-w-40 flex-1">
                          <b>{item.productName}</b>
                          <span className="block text-xs text-stone-500">
                            {t(language, `بيع ×${item.quantity} بـ ${money(item.lineTotal)}`, `Sold ×${item.quantity}`)}
                            {remaining < item.quantity
                              ? ` · ${t(language, `أُرجع ${item.quantity - remaining}، المتبقي ${remaining}`, `returned ${item.quantity - remaining}, left ${remaining}`)}`
                              : ''}
                          </span>
                        </div>
                        {canReturn && remaining > 0 && (
                          <>
                            <label className="text-xs font-black">{t(language, 'كمية المرتجع', 'Return qty')}</label>
                            <input className="w-20 rounded-lg border border-stone-300 px-2 py-2 text-center font-black dark:border-stone-700 dark:bg-stone-950"
                              inputMode="numeric" value={returnQtys[qtyKey] ?? '1'}
                              aria-label={`كمية مرتجع ${item.productName}`}
                              onChange={(e) => setReturnQtys((prev) => ({ ...prev, [qtyKey]: e.target.value }))} />
                            <span className="text-xs font-bold text-stone-500">{money(refundShare)}</span>
                            <button type="button" disabled={busyId === order.id || qty < 1 || qty > remaining}
                              onClick={() => onReturn(order, [{ item, qty }], refundPayment, false)}
                              className="rounded-xl border border-rose-300 px-4 py-2.5 font-black text-rose-700 disabled:opacity-40">
                              {t(language, 'مرتجع هذا الصنف', 'Return item')}
                            </button>
                            <button type="button" disabled={busyId === order.id || qty < 1 || qty > remaining}
                              onClick={() => onReturn(order, [{ item, qty }], refundPayment, true)}
                              className="flex items-center gap-1.5 rounded-xl border border-[#C9A227] px-4 py-2.5 font-black disabled:opacity-40">
                              <ArrowLeftRight className="h-4 w-4" /> {t(language, 'استبدال', 'Exchange')}
                            </button>
                          </>
                        )}
                        {canReturn && remaining === 0 && (
                          <span className="text-xs font-black text-stone-400">{t(language, 'أُرجع بالكامل', 'Fully returned')}</span>
                        )}
                      </div>
                    );
                  })}
                  {canReturn && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <span className="text-xs font-black">{t(language, 'استرجاع المبلغ:', 'Refund via:')}</span>
                      {(['cash', 'card'] as const).map((method) => (
                        <button key={method} type="button" onClick={() => setRefundPayment(method)}
                          aria-pressed={refundPayment === method}
                          className={`rounded-full border-2 px-4 py-1.5 text-sm font-black ${refundPayment === method ? 'border-[#C9A227] bg-[#FAF3DC] dark:bg-stone-800' : 'border-stone-300 dark:border-stone-700'}`}>
                          {method === 'cash' ? t(language, 'نقدي', 'Cash') : t(language, 'شبكة', 'Card')}
                        </button>
                      ))}
                      <button type="button" disabled={busyId === order.id}
                        onClick={() => onReturn(
                          order,
                          order.items
                            .map((item) => ({ item, qty: returnableQty(order, orgOrders, item) }))
                            .filter((line) => line.qty > 0),
                          refundPayment,
                          false
                        )}
                        className="ms-auto rounded-xl bg-rose-600 px-4 py-2.5 font-black text-white disabled:opacity-40">
                        {busyId === order.id ? '…' : t(language, 'مرتجع كامل للفاتورة', 'Full invoice return')}
                      </button>
                    </div>
                  )}
                  <p className="text-[11px] text-stone-400">
                    {t(language, 'قيمة المرتجع بسعر ما دفعه العميل في هذه الفاتورة (بعد الخصومات والضريبة)، ويعود الصنف للمخزون المتتبع فوراً. مرتجعات قديمة سُجلت قبل هذه المرحلة لا تظهر في «المتبقي»؛ تحقق قبل تكرار مرتجع فاتورة قديمة.', 'Refund is at the price actually paid on this invoice; stock is restored immediately.')}
                  </p>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

const SuppliersPurchasesCard: React.FC<{
  org: Organization;
  branchId: string;
  branchName: string;
}> = ({ org, branchId, branchName }) => {
  const { language } = useTheme();
  const { db, session } = usePlatform();
  const { showToast } = useToast();
  const canManage = session?.role === 'organization_manager' ||
    (session?.permissions ?? []).includes('inventory.manage');
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [rulesPending, setRulesPending] = useState(false);
  const [supplierName, setSupplierName] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [savingSupplier, setSavingSupplier] = useState(false);
  const [purchaseSupplierId, setPurchaseSupplierId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [lines, setLines] = useState<Array<{ productId: string; quantity: string; unitCost: string }>>([
    { productId: '', quantity: '1', unitCost: '' },
  ]);
  const [savingPurchase, setSavingPurchase] = useState(false);
  const money = (n: number) => formatCurrency(n, org.currency, language);
  const products = useMemo(
    () => db.products.filter((p) => p.orgId === org.id).sort((a, b) => a.name.localeCompare(b.name, 'ar')),
    [db.products, org.id]
  );

  useEffect(() => {
    if (!canManage) return undefined;
    let unsubs: Array<() => void> = [];
    try {
      unsubs = [
        subscribeSuppliers(org.id, (items) => { setSuppliers(items); setRulesPending(false); },
          () => setRulesPending(true)),
        subscribePurchases(org.id, (items) => setPurchases(
          [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        ), () => setRulesPending(true)),
      ];
    } catch {
      setRulesPending(true);
    }
    return () => unsubs.forEach((u) => u());
  }, [org.id, canManage]);

  if (!canManage) {
    return (
      <div className={cardClass}>
        <h3 className="flex items-center gap-2 font-black">
          <Building2 className="h-5 w-5 text-[#C9A227]" />
          {t(language, 'المشتريات والموردون', 'Purchases & suppliers')}
        </h3>
        <p className="mt-1 text-sm text-stone-500">
          {t(language, 'هذا القسم لمدير المؤسسة أو من لديه صلاحية إدارة المخزون.', 'For the organization manager or inventory permission holders.')}
        </p>
      </div>
    );
  }

  const rulesDeniedToast = () => showToast(t(language,
    'لم يُحفظ شيء: المشتريات والموردون يحتاجان اعتماد قواعد Firestore الجديدة من صاحب المنصة أولاً. القواعد مجهّزة بانتظار موافقته، ولم يتغير المخزون.',
    'Nothing saved: suppliers/purchases need the prepared Firestore rules approved by the platform owner first.'), 'error');

  const addSupplier = async () => {
    const error = supplierError(supplierName, supplierPhone);
    if (error) { showToast(error, 'error'); return; }
    setSavingSupplier(true);
    try {
      const supplier: Supplier = {
        id: generateId('sup'), orgId: org.id,
        name: supplierName.trim(), phone: supplierPhone.trim(), notes: '',
        createdAt: new Date().toISOString(),
      };
      await saveSupplierDoc(supplier);
      setSuppliers((prev) => [...prev.filter((x) => x.id !== supplier.id), supplier]);
      setPurchaseSupplierId(supplier.id);
      setSupplierName(''); setSupplierPhone('');
      showToast(t(language, `أُضيف المورد «${supplier.name}».`, 'Supplier added.'), 'success');
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code.includes('permission-denied')) { setRulesPending(true); rulesDeniedToast(); }
      else showToast(mapFirebaseErrorToArabic(err, 'تعذر حفظ المورد؛ حاول مجدداً.'), 'error');
    } finally {
      setSavingSupplier(false);
    }
  };

  const purchaseLines: PurchaseLine[] = lines
    .filter((l) => l.productId)
    .map((l) => ({
      productId: l.productId,
      productName: products.find((p) => p.id === l.productId)?.name ?? '',
      quantity: Number(l.quantity) || 0,
      unitCost: Number(l.unitCost) || 0,
    }));

  const savePurchase = async () => {
    const error = purchaseError({ supplierId: purchaseSupplierId, lines: purchaseLines });
    if (error) { showToast(error, 'error'); return; }
    const supplier = suppliers.find((x) => x.id === purchaseSupplierId);
    if (!supplier) { showToast(t(language, 'اختر المورد أولاً.', 'Choose the supplier first.'), 'error'); return; }
    setSavingPurchase(true);
    try {
      const purchase: Purchase = {
        id: generateId('pur'), orgId: org.id,
        supplierId: supplier.id, supplierName: supplier.name,
        invoiceNumber: invoiceNumber.trim(),
        date: purchaseDate,
        branchId,
        lines: purchaseLines,
        total: purchaseTotal(purchaseLines),
        notes: '',
        createdByName: session?.name ?? '',
        createdAt: new Date().toISOString(),
      };
      // Purchase record first: if the prepared rules are not yet
      // approved, nothing is saved and stock never moves alone.
      await savePurchaseDoc(purchase);
      // Then stock up (+ latest cost) per product. Untracked
      // products start tracking at the purchased quantity.
      const failures: string[] = [];
      for (const [productId, qty] of purchaseStockDeltas(purchaseLines)) {
        const product = products.find((p) => p.id === productId);
        if (!product) continue;
        const line = purchaseLines.find((l) => l.productId === productId);
        const adjusted = adjustStockDescription(product.description, qty);
        const stocked = adjusted.changed
          ? adjusted.description
          : withStockMarkers(product.description, qty, 5);
        const description = withCostTaxMarkers(stocked, line?.unitCost ?? undefined, undefined);
        try {
          await saveProductDoc({ ...product, description, isAvailable: true });
        } catch {
          failures.push(product.name);
        }
      }
      setPurchases((prev) => [purchase, ...prev.filter((x) => x.id !== purchase.id)]);
      setLines([{ productId: '', quantity: '1', unitCost: '' }]);
      setInvoiceNumber('');
      showToast(t(language,
        failures.length === 0
          ? `حُفظت فاتورة الشراء ${purchase.invoiceNumber || ''} بقيمة ${money(purchase.total)} وزاد المخزون تلقائياً.`
          : `حُفظت فاتورة الشراء، لكن تعذر تحديث مخزون: ${failures.join('، ')} — حدّثه يدوياً من قسم المنتجات.`,
        'Purchase saved and stock increased.'),
      failures.length === 0 ? 'success' : 'error');
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code.includes('permission-denied')) { setRulesPending(true); rulesDeniedToast(); }
      else showToast(mapFirebaseErrorToArabic(err, 'تعذر حفظ فاتورة الشراء؛ حاول مجدداً.'), 'error');
    } finally {
      setSavingPurchase(false);
    }
  };

  return (
    <div className={cardClass}>
      <h3 className="mb-1 flex items-center gap-2 font-black">
        <Building2 className="h-5 w-5 text-[#C9A227]" />
        {t(language, 'المشتريات والموردون', 'Purchases & suppliers')}
      </h3>
      <p className="mb-3 text-xs text-stone-500">
        {t(language, 'سجّل مورداً وفاتورة شراء بأصنافها وكمياتها؛ يزيد المخزون المتتبع تلقائياً ويُحدَّث سعر تكلفة كل صنف. صنف بلا تتبع مخزون يبدأ التتبع بكمية الشراء.', 'Record a supplier and purchase invoice; tracked stock increases automatically and cost prices update.')}
      </p>
      {rulesPending && (
        <p className="mb-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm font-bold text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200" role="alert">
          {t(language, 'بانتظار اعتماد قواعد Firestore: هذا القسم مجهّز بالكامل، لكن حفظ الموردين والمشتريات يبدأ بعد موافقة صاحب المنصة على نشر القواعد الجديدة. حتى ذلك الحين لن يُحفظ شيء ولن يتغير المخزون.', 'Waiting for Firestore rules approval: this section is ready, but saving starts after the platform owner approves publishing the new rules.')}
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          <h4 className="mb-2 font-black">{t(language, 'مورد جديد', 'New supplier')}</h4>
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <label className={labelClass}>{t(language, 'اسم المورد *', 'Supplier name *')}</label>
              <input className={inputClass} value={supplierName} onChange={(e) => setSupplierName(e.target.value)}
                placeholder={t(language, 'مثال: شركة الأغذية المتحدة', 'Supplier name')} />
            </div>
            <div>
              <label className={labelClass}>{t(language, 'جوال المورد', 'Supplier mobile')}</label>
              <input className={inputClass} value={supplierPhone} inputMode="tel"
                onChange={(e) => setSupplierPhone(e.target.value)} placeholder="05xxxxxxxx" />
            </div>
          </div>
          <button type="button" disabled={savingSupplier} onClick={() => void addSupplier()}
            className="mt-2 flex items-center gap-2 rounded-xl bg-[#171512] px-5 py-3 font-black text-white disabled:opacity-40 dark:bg-[#C9A227] dark:text-[#171512]">
            <Plus className="h-4 w-4" /> {savingSupplier ? '…' : t(language, 'إضافة مورد', 'Add supplier')}
          </button>
          {suppliers.length > 0 && (
            <ul className="mt-3 space-y-1.5 text-sm">
              {suppliers.map((supplier) => (
                <li key={supplier.id} className="flex flex-wrap items-center gap-2">
                  <b>{supplier.name}</b>
                  {supplier.phone && <span className="text-stone-500" dir="ltr">{supplier.phone}</span>}
                  <span className="ms-auto text-xs text-stone-500">
                    {purchases.filter((x) => x.supplierId === supplier.id).length} {t(language, 'فاتورة شراء', 'purchases')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <h4 className="mb-2 flex items-center gap-2 font-black">
            <PackagePlus className="h-4 w-4 text-[#C9A227]" />
            {t(language, 'فاتورة شراء جديدة', 'New purchase invoice')}
            {branchName && <span className="text-xs font-bold text-stone-500">({branchName})</span>}
          </h4>
          <div className="grid gap-2 sm:grid-cols-3">
            <div>
              <label className={labelClass}>{t(language, 'المورد *', 'Supplier *')}</label>
              <select className={inputClass} value={purchaseSupplierId}
                onChange={(e) => setPurchaseSupplierId(e.target.value)}>
                <option value="">{t(language, 'اختر المورد', 'Choose supplier')}</option>
                {suppliers.map((supplier) => (
                  <option key={supplier.id} value={supplier.id}>{supplier.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>{t(language, 'رقم فاتورة المورد', 'Supplier invoice no.')}</label>
              <input className={inputClass} value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)} placeholder="INV-123" />
            </div>
            <div>
              <label className={labelClass}>{t(language, 'التاريخ', 'Date')}</label>
              <input className={inputClass} type="date" value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)} />
            </div>
          </div>
          <div className="mt-2 space-y-2">
            {lines.map((line, index) => (
              <div key={index} className="grid grid-cols-[1fr_84px_104px_40px] items-end gap-2">
                <div>
                  {index === 0 && <label className={labelClass}>{t(language, 'الصنف', 'Item')}</label>}
                  <select className={inputClass} value={line.productId}
                    aria-label="صنف الشراء"
                    onChange={(e) => {
                      const product = products.find((p) => p.id === e.target.value);
                      setLines((prev) => prev.map((l, i) => i === index
                        ? { ...l, productId: e.target.value, unitCost: product && productCost(product.description) !== null ? String(productCost(product.description)) : l.unitCost }
                        : l));
                    }}>
                    <option value="">{t(language, 'اختر منتجاً', 'Choose product')}</option>
                    {products.map((product) => (
                      <option key={product.id} value={product.id}>{product.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  {index === 0 && <label className={labelClass}>{t(language, 'الكمية', 'Qty')}</label>}
                  <input className={inputClass} inputMode="decimal" value={line.quantity}
                    aria-label="كمية الشراء"
                    onChange={(e) => setLines((prev) => prev.map((l, i) => i === index ? { ...l, quantity: e.target.value } : l))} />
                </div>
                <div>
                  {index === 0 && <label className={labelClass}>{t(language, 'تكلفة الوحدة', 'Unit cost')}</label>}
                  <input className={inputClass} inputMode="decimal" value={line.unitCost}
                    aria-label="تكلفة وحدة الشراء" placeholder="0"
                    onChange={(e) => setLines((prev) => prev.map((l, i) => i === index ? { ...l, unitCost: e.target.value } : l))} />
                </div>
                <button type="button" aria-label="حذف سطر الشراء"
                  disabled={lines.length === 1}
                  onClick={() => setLines((prev) => prev.filter((_, i) => i !== index))}
                  className="rounded-xl border border-rose-300 p-2.5 text-rose-700 disabled:opacity-30">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button"
              onClick={() => setLines((prev) => [...prev, { productId: '', quantity: '1', unitCost: '' }])}
              className="flex items-center gap-1.5 rounded-xl border-2 border-stone-300 px-4 py-2.5 font-black dark:border-stone-700">
              <Plus className="h-4 w-4" /> {t(language, 'صنف آخر', 'Another item')}
            </button>
            <b className="ms-auto">{t(language, 'الإجمالي', 'Total')}: {money(purchaseTotal(purchaseLines))}</b>
          </div>
          <button type="button" disabled={savingPurchase} onClick={() => void savePurchase()}
            className="mt-2 w-full rounded-xl bg-[#C9A227] px-4 py-3 font-black text-[#171512] disabled:opacity-40">
            {savingPurchase ? '…' : t(language, 'حفظ فاتورة الشراء وزيادة المخزون', 'Save purchase & increase stock')}
          </button>
        </div>
      </div>
      {purchases.length > 0 && (
        <div className="mt-4 border-t border-dashed border-stone-200 pt-3 dark:border-stone-700">
          <h4 className="mb-2 font-black">{t(language, 'آخر فواتير الشراء', 'Recent purchases')}</h4>
          <div className="space-y-1.5 text-sm">
            {purchases.slice(0, 10).map((purchase) => (
              <div key={purchase.id} className="flex flex-wrap items-center gap-2">
                <b>{purchase.supplierName}</b>
                {purchase.invoiceNumber && <span className="text-stone-500">{purchase.invoiceNumber}</span>}
                <span className="text-stone-500">{purchase.date}</span>
                <span className="truncate text-xs text-stone-500">
                  {purchase.lines.map((l) => `${l.productName} ×${l.quantity}`).join('، ')}
                </span>
                <b className="ms-auto">{money(purchase.total)}</b>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

/**
 * Phase 3 customers card: add a customer manually, see each
 * customer's credit account (unpaid invoices grouped, settle from
 * here) and loyalty balance. Manual save rides the published
 * manager rule; a cashier employee needs the prepared rules
 * widening and is told so plainly on denial.
 */
const PosCustomersCard: React.FC<{
  org: Organization;
  store: StoreProfile;
  settings: PosSettings;
  onPrint: (order: Order) => void;
  onSettle: (order: Order, method: 'cash' | 'card') => void;
  busyId: string;
  onPick: (name: string, phone: string) => void;
}> = ({ org, store, settings, onPrint, onSettle, busyId, onPick }) => {
  const { language } = useTheme();
  const { db, session } = usePlatform();
  const { showToast } = useToast();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');
  const money = (n: number) => formatCurrency(n, org.currency, language);
  const orgOrders = useMemo(
    () => db.orders.filter((o) => o.orgId === org.id),
    [db.orders, org.id]
  );
  const accounts = useMemo(
    () => creditAccounts(db.orders, org.id, new Date().toISOString().slice(0, 10)),
    [db.orders, org.id]
  );
  const customers = useMemo(
    () => db.customers.filter((c) => c.orgId === org.id)
      .sort((a, b) => a.name.localeCompare(b.name, 'ar')),
    [db.customers, org.id]
  );
  const visibleCustomers = customers.filter((c) =>
    !query.trim() || smartSearchMatch(query, `${c.name} ${c.phone}`)
  ).slice(0, 20);

  const addCustomer = async () => {
    if (name.trim().length < 2) {
      showToast(t(language, 'اكتب اسم العميل.', 'Enter the customer name.'), 'error');
      return;
    }
    if (phone.replace(/[^0-9]/g, '').length < 9) {
      showToast(t(language, 'اكتب رقم جوال صحيحاً للعميل (9 أرقام على الأقل).', 'Enter a valid mobile.'), 'error');
      return;
    }
    const existing = customers.find((c) => phoneKey(c.phone) === phoneKey(phone));
    if (existing) {
      showToast(t(language,
        `هذا الجوال محفوظ أصلاً باسم «${existing.name}»؛ اختره من القائمة حتى لا يتكرر العميل.`,
        'This mobile is already saved.'), 'info');
      onPick(existing.name, existing.phone);
      return;
    }
    setSaving(true);
    try {
      const id = generateId('cust');
      await saveCustomerDoc({
        id, orgId: org.id, uid: id,
        name: name.trim(), phone: phone.trim(), lastAddress: address.trim(),
        ordersCount: 0, totalSpent: 0, lastOrderAt: new Date().toISOString(),
      });
      showToast(t(language, `أُضيف العميل «${name.trim()}» وحُفظ.`, 'Customer added.'), 'success');
      onPick(name.trim(), phone.trim());
      setName(''); setPhone(''); setAddress('');
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      showToast(code.includes('permission-denied')
        ? t(language,
            'لم يُحفظ العميل: إضافة عميل يدوياً بحساب موظف تحتاج اعتماد قواعد Firestore المجهّزة من صاحب المنصة. بحساب مدير المؤسسة تعمل الآن. يمكنك البيع بكتابة الاسم والجوال في السلة.',
            'Not saved: employee manual-customer needs the prepared rules; the manager account works now.')
        : mapFirebaseErrorToArabic(err, 'تعذر حفظ العميل؛ حاول مجدداً.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={cardClass}>
      <h3 className="mb-1 flex items-center gap-2 font-black">
        <Users className="h-5 w-5 text-[#C9A227]" />
        {t(language, 'العملاء والحسابات الآجلة والنقاط', 'Customers, credit accounts & points')}
      </h3>
      <p className="mb-3 text-xs text-stone-500">
        {t(language,
          'أضف عميلاً يدوياً، وتابع حساب كل عميل الآجل وسداده، ونقاط ولائه. النقاط والآجل يتبعان رقم الجوال في الفواتير الحقيقية.',
          'Add a customer manually; follow each credit account, settlement and loyalty points by mobile number.')}
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          <h4 className="mb-2 flex items-center gap-2 font-black">
            <UserPlus className="h-4 w-4 text-[#C9A227]" />
            {t(language, 'عميل جديد يدوياً', 'New customer manually')}
          </h4>
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <label className={labelClass}>{t(language, 'اسم العميل *', 'Customer name *')}</label>
              <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <label className={labelClass}>{t(language, 'الجوال *', 'Mobile *')}</label>
              <input className={inputClass} value={phone} inputMode="tel"
                onChange={(e) => setPhone(e.target.value)} placeholder="05xxxxxxxx" />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>{t(language, 'العنوان (اختياري)', 'Address (optional)')}</label>
              <input className={inputClass} value={address} onChange={(e) => setAddress(e.target.value)} />
            </div>
          </div>
          <button type="button" disabled={saving} onClick={() => void addCustomer()}
            className="mt-2 flex items-center gap-2 rounded-xl bg-[#171512] px-5 py-3 font-black text-white disabled:opacity-40 dark:bg-[#C9A227] dark:text-[#171512]">
            <UserPlus className="h-4 w-4" /> {saving ? '…' : t(language, 'إضافة العميل', 'Add customer')}
          </button>
          <div className="mt-4">
            <label className={labelClass}>{t(language, 'بحث في العملاء المحفوظين', 'Search saved customers')}</label>
            <input className={inputClass} value={query} onChange={(e) => setQuery(e.target.value)}
              placeholder={t(language, 'الاسم أو الجوال', 'Name or mobile')} />
          </div>
          <div className="mt-2 space-y-2">
            {visibleCustomers.length === 0 && (
              <p className="text-sm text-stone-500">
                {customers.length === 0
                  ? t(language, 'لا عملاء محفوظين بعد؛ أضف أول عميل من الأعلى. عملاء المتجر يظهرون هنا تلقائياً بعد طلباتهم.', 'No saved customers yet.')
                  : t(language, 'لا نتائج مطابقة.', 'No matches.')}
              </p>
            )}
            {visibleCustomers.map((customer) => {
              const balance = loyaltyBalance(orgOrders, customer.phone);
              const account = accounts.find((a) => a.phoneKey === phoneKey(customer.phone));
              return (
                <div key={customer.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-stone-200 p-3 text-sm dark:border-stone-700">
                  <div className="min-w-36 flex-1">
                    <b>{customer.name}</b>
                    <span className="block text-xs text-stone-500" dir="ltr">{customer.phone}</span>
                    <span className="block text-xs font-bold text-stone-500">
                      {settings.loyaltyEnabled
                        ? t(language, `النقاط: ${balance.balance}`, `Points: ${balance.balance}`)
                        : ''}
                      {account
                        ? ` · ${t(language, 'آجل غير مسدد', 'Unpaid credit')}: ${money(account.pendingTotal)} (${account.pending.length})`
                        : ''}
                    </span>
                  </div>
                  <button type="button" onClick={() => onPick(customer.name, customer.phone)}
                    className="rounded-xl bg-[#C9A227] px-4 py-2.5 font-black text-[#171512]">
                    {t(language, 'بيع لهذا العميل', 'Sell to this customer')}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
        <div>
          <h4 className="mb-2 flex items-center gap-2 font-black">
            <HandCoins className="h-4 w-4 text-amber-600" />
            {t(language, 'حسابات آجلة مفتوحة', 'Open credit accounts')}
            {accounts.length > 0 && (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-black text-amber-800 dark:bg-amber-950 dark:text-amber-200">
                {accounts.length} {t(language, 'عميل', 'customers')} · {money(accounts.reduce((sum, a) => sum + a.pendingTotal, 0))}
              </span>
            )}
          </h4>
          {accounts.length === 0 && (
            <p className="text-sm text-stone-500">
              {t(language, 'لا حسابات آجلة مفتوحة. البيع الآجل من زر «آجل» في سلة البيع، ويظهر حساب العميل هنا حتى يُسدد.', 'No open credit accounts.')}
            </p>
          )}
          <div className="space-y-3">
            {accounts.map((account) => (
              <div key={account.phoneKey} className="rounded-xl border border-amber-200 p-3 dark:border-amber-900">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <b>{account.customerName}</b>
                  <span className="text-stone-500" dir="ltr">{account.customerPhone}</span>
                  {account.overdueCount > 0 && (
                    <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-black text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                      {t(language, `${account.overdueCount} متأخرة`, `${account.overdueCount} overdue`)}
                    </span>
                  )}
                  <b className="ms-auto text-base">{money(account.pendingTotal)}</b>
                </div>
                <div className="mt-2 space-y-2">
                  {account.pending.map((order) => (
                    <div key={order.id} className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-bold">{order.orderNumber}</span>
                      <span className="text-xs text-stone-500">
                        {new Date(order.createdAt).toLocaleDateString('ar-SA')}
                        {parsePosMarker(order.notes)?.dueDate
                          ? ` · ${t(language, 'تستحق', 'due')} ${parsePosMarker(order.notes)!.dueDate}`
                          : ''}
                      </span>
                      <b className="ms-auto">{money(order.grandTotal)}</b>
                      <button type="button" disabled={busyId === order.id}
                        onClick={() => onSettle(order, 'cash')}
                        className="rounded-lg bg-emerald-600 px-3 py-2 font-black text-white disabled:opacity-40">
                        {t(language, 'سداد نقدي', 'Settle cash')}
                      </button>
                      <button type="button" disabled={busyId === order.id}
                        onClick={() => onSettle(order, 'card')}
                        className="rounded-lg bg-[#171512] px-3 py-2 font-black text-white disabled:opacity-40 dark:bg-[#C9A227] dark:text-[#171512]">
                        {t(language, 'سداد شبكة', 'Settle card')}
                      </button>
                      <a href={creditReminderWhatsAppUrl(order, store.name, money)} target="_blank" rel="noreferrer"
                        className="rounded-lg border border-emerald-600 px-3 py-2 font-black text-emerald-700 dark:text-emerald-300">
                        {t(language, 'تذكير', 'Remind')}
                      </a>
                      <button type="button" onClick={() => onPrint(order)}
                        className="rounded-lg border border-stone-300 px-3 py-2 font-black dark:border-stone-700">
                        {t(language, 'طباعة', 'Print')}
                      </button>
                    </div>
                  ))}
                </div>
                <p className="mt-1 text-[11px] text-stone-400">
                  {t(language, `باسم ${session?.name ?? ''} يُسجل السداد في ورديتك الحالية.`, 'Settlement records into your current shift.')}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * Phase 3 manager settings: invoice editor (VAT/CR, paper size,
 * QR/tax toggles, welcome + return policy, live preview), loyalty
 * rates, coupons, discount limit, manager PIN, UI scale. Public-
 * safe settings save into the store palette (published rules);
 * the PIN hash saves to the private doc with a device fallback.
 */
const PosSettingsCard: React.FC<{
  org: Organization;
  store: StoreProfile;
  settings: PosSettings;
  pinSource: 'cloud' | 'device' | 'none';
  pinDeviceKey: string;
  onPinSaved: (hash: string, source: 'cloud' | 'device') => void;
  saveSettings: (next: PosSettings) => Promise<void>;
}> = ({ org, store, settings, pinSource, pinDeviceKey, onPinSaved, saveSettings }) => {
  const { language } = useTheme();
  const { db } = usePlatform();
  const { showToast } = useToast();
  const [draft, setDraft] = useState<PosSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [newPin, setNewPin] = useState('');
  const [newPin2, setNewPin2] = useState('');
  const [savingPin, setSavingPin] = useState(false);
  const [couponLabel, setCouponLabel] = useState('');
  const [couponCodeInput, setCouponCodeInput] = useState('');
  const [couponType, setCouponType] = useState<'percent' | 'fixed'>('percent');
  const [couponValue, setCouponValue] = useState('');
  const [couponMin, setCouponMin] = useState('');
  const [couponMaxUses, setCouponMaxUses] = useState('');
  const [couponStart, setCouponStart] = useState('');
  const [couponEnd, setCouponEnd] = useState('');
  const money = (n: number) => formatCurrency(n, org.currency, language);
  useEffect(() => { setDraft(settings); }, [settings]);
  const set = (patch: Partial<PosSettings>) => setDraft((prev) => ({ ...prev, ...patch }));

  const save = async (next: PosSettings, messageAr: string) => {
    setSaving(true);
    try {
      await saveSettings(next);
      setDraft(next);
      showToast(messageAr, 'success');
    } catch (err) {
      showToast(mapFirebaseErrorToArabic(err, 'تعذر حفظ إعدادات الكاشير؛ حاول مجدداً.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const savePin = async () => {
    const error = pinFormatError(newPin);
    if (error) { showToast(error, 'error'); return; }
    if (newPin !== newPin2) {
      showToast(t(language, 'الرمزان غير متطابقين؛ أعد كتابتهما.', 'PINs do not match.'), 'error');
      return;
    }
    setSavingPin(true);
    try {
      const hash = await hashManagerPin(newPin);
      try {
        await savePosPrivateSettings(org.id, hash);
        onPinSaved(hash, 'cloud');
        showToast(t(language,
          'ضُبط رمز المدير وحُفظ في مكان خاص بمؤسستك (لا يظهر في المتجر). يُطلب من الموظفين لحذف فاتورة وتعديل سعر وخصم فوق الحد.',
          'Manager PIN set and stored privately.'), 'success');
      } catch {
        try { localStorage.setItem(pinDeviceKey, hash); } catch { /* ignore */ }
        onPinSaved(hash, 'device');
        showToast(t(language,
          'ضُبط رمز المدير على هذا الجهاز فقط: حفظه في السحابة يبدأ بعد اعتماد قواعد Firestore المجهّزة من صاحب المنصة. على أجهزة كاشير أخرى اضبطه من هناك أيضاً حتى ذلك الحين.',
          'Manager PIN set on this device only until the prepared rules are approved.'), 'info');
      }
      setNewPin(''); setNewPin2('');
    } finally {
      setSavingPin(false);
    }
  };

  const addCoupon = async () => {
    const value = Number(couponValue) || 0;
    const error = couponFormError({
      code: couponCodeInput, type: couponType, value,
      startDate: couponStart, endDate: couponEnd,
    });
    if (error) { showToast(error, 'error'); return; }
    if (couponLabel.trim().length < 2) {
      showToast(t(language, 'اكتب اسماً للكوبون يظهر في القائمة (مثال: خصم الافتتاح).', 'Name the coupon.'), 'error');
      return;
    }
    const codeHash = await hashCouponCode(couponCodeInput);
    if (draft.coupons.some((c) => c.codeHash === codeHash)) {
      showToast(t(language, 'هذا الكود موجود أصلاً؛ اختر كوداً آخر.', 'This code already exists.'), 'error');
      return;
    }
    const coupon: PosCoupon = {
      id: generateId('cpn'),
      label: couponLabel.trim().slice(0, 80),
      codeHash,
      type: couponType,
      value,
      minSubtotal: Math.max(0, Number(couponMin) || 0),
      maxUses: Math.max(0, Math.floor(Number(couponMaxUses) || 0)),
      startDate: couponStart,
      endDate: couponEnd,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    await save(
      { ...draft, coupons: [coupon, ...draft.coupons] },
      t(language,
        `أُنشئ كوبون «${coupon.label}» بالكود ${couponCodeInput.trim().toUpperCase()} — احفظ الكود الآن، فهو لا يُحفظ عندنا بنصه ولا يمكن عرضه لاحقاً. يعمل في الكاشير والمتجر.`,
        'Coupon created; save the code now, it is not stored in plain text.')
    );
    setCouponLabel(''); setCouponCodeInput(''); setCouponValue('');
    setCouponMin(''); setCouponMaxUses(''); setCouponStart(''); setCouponEnd('');
  };

  const sampleOrder: Order = {
    id: 'sample', orderNumber: 'MJ-SAMPLE', idempotencyKey: 'sample',
    orgId: org.id, storeSlug: store.slug, branchId: '', branchName: '',
    customerId: '', customerUid: '', customerName: 'عميل تجريبي',
    customerPhone: '05xxxxxxxx', customerAddress: '', fulfillmentType: 'pickup',
    items: [{
      productId: 'sample', productName: 'منتج تجريبي', quantity: 2,
      unitBasePrice: 25, optionsTotal: 0, addonsTotal: 0,
      discountPerUnit: 0, lineTotal: 57.5, selectedOptions: [], selectedAddons: [],
    }],
    subtotal: 57.5, discountTotal: 0, deliveryFee: 0, grandTotal: 57.5,
    status: 'completed', paymentStatus: 'unpaid_cod',
    paymentMethod: 'cash_on_delivery',
    notes: posNotes({
      payment: 'cash', shiftId: 'sample', kind: 'sale', ofOrder: '',
      cashier: 'الكاشير', taxPercent: 15, taxAmount: 7.5,
    }),
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    timeline: [],
  };
  const previewLines = orderReceiptLines(sampleOrder, money, { settings: draft, storeName: store.name });
  const previewWidth = draft.invoiceSize === 'a4' ? '100%' : draft.invoiceSize === '58' ? 220 : 300;

  return (
    <div className={cardClass}>
      <h3 className="mb-1 flex items-center gap-2 font-black">
        <Settings2 className="h-5 w-5 text-[#C9A227]" />
        {t(language, 'إعدادات الكاشير والفاتورة (للمدير)', 'Cashier & invoice settings (manager)')}
      </h3>
      <p className="mb-4 text-xs text-stone-500">
        {t(language,
          'الرقم الضريبي والسجل التجاري وشكل الفاتورة ونقاط الولاء والكوبونات وحد الخصم ورمز المدير وحجم الخط والأزرار. تُحفظ وتظهر على كل أجهزة مؤسستك.',
          'VAT/CR numbers, invoice shape, loyalty, coupons, discount limit, manager PIN and UI scale.')}
      </p>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-4">
          <div>
            <h4 className="mb-2 font-black">{t(language, 'بيانات المؤسسة في الفاتورة', 'Organization data on the invoice')}</h4>
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <label className={labelClass}>{t(language, 'الرقم الضريبي', 'VAT number')}</label>
                <input className={inputClass} value={draft.vatNumber}
                  onChange={(e) => set({ vatNumber: e.target.value })} placeholder="3xxxxxxxxxxxxxx" />
              </div>
              <div>
                <label className={labelClass}>{t(language, 'السجل التجاري', 'Commercial registration')}</label>
                <input className={inputClass} value={draft.crNumber}
                  onChange={(e) => set({ crNumber: e.target.value })} placeholder="10xxxxxxxx" />
              </div>
            </div>
          </div>
          <div>
            <h4 className="mb-2 font-black">{t(language, 'محرر الفاتورة', 'Invoice editor')}</h4>
            <p className={labelClass}>{t(language, 'مقاس الطباعة', 'Paper size')}</p>
            <div className="grid grid-cols-3 gap-2">
              {([
                ['58', 'حراري 58مم'], ['80', 'حراري 80مم'], ['a4', 'A4'],
              ] as Array<[InvoicePaperSize, string]>).map(([size, label]) => (
                <button key={size} type="button" onClick={() => set({ invoiceSize: size })}
                  aria-pressed={draft.invoiceSize === size}
                  className={`rounded-xl border-2 px-3 py-3 font-black ${draft.invoiceSize === size ? 'border-[#C9A227] bg-[#FAF3DC] dark:bg-stone-800' : 'border-stone-300 dark:border-stone-700'}`}>
                  {label}
                </button>
              ))}
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button type="button" role="switch" aria-checked={draft.showQr}
                onClick={() => set({ showQr: !draft.showQr })}
                className={`rounded-xl border-2 px-3 py-3 font-black ${draft.showQr ? 'border-[#C9A227] bg-[#FAF3DC] dark:bg-stone-800' : 'border-stone-300 text-stone-500 dark:border-stone-700'}`}>
                {t(language, 'رمز QR', 'QR code')}: {draft.showQr ? t(language, 'يظهر', 'shown') : t(language, 'مخفي', 'hidden')}
              </button>
              <button type="button" role="switch" aria-checked={draft.showTax}
                onClick={() => set({ showTax: !draft.showTax })}
                className={`rounded-xl border-2 px-3 py-3 font-black ${draft.showTax ? 'border-[#C9A227] bg-[#FAF3DC] dark:bg-stone-800' : 'border-stone-300 text-stone-500 dark:border-stone-700'}`}>
                {t(language, 'سطر الضريبة', 'Tax line')}: {draft.showTax ? t(language, 'يظهر', 'shown') : t(language, 'مخفي', 'hidden')}
              </button>
            </div>
            <div className="mt-2 space-y-2">
              <div>
                <label className={labelClass}>{t(language, 'رسالة الترحيب أسفل الفاتورة', 'Welcome message')}</label>
                <input className={inputClass} value={draft.welcomeMessage}
                  onChange={(e) => set({ welcomeMessage: e.target.value })}
                  placeholder="شكراً لزيارتكم" />
              </div>
              <div>
                <label className={labelClass}>{t(language, 'سياسة الاسترجاع', 'Return policy')}</label>
                <textarea className={inputClass} rows={2} value={draft.returnPolicy}
                  onChange={(e) => set({ returnPolicy: e.target.value })}
                  placeholder={t(language, 'مثال: الاسترجاع خلال 7 أيام مع الفاتورة الأصلية', 'e.g. Returns within 7 days with the original invoice')} />
              </div>
            </div>
          </div>
          <div>
            <h4 className="mb-2 font-black">{t(language, 'حجم خط وأزرار الكاشير', 'Cashier font & button size')}</h4>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={labelClass}>
                  {t(language, `حجم الخط: ${Math.round(draft.uiFontScale * 100)}٪`, `Font size: ${Math.round(draft.uiFontScale * 100)}%`)}
                </label>
                <input type="range" min={0.85} max={1.4} step={0.05} value={draft.uiFontScale}
                  onChange={(e) => set({ uiFontScale: Number(e.target.value) })}
                  className="w-full accent-[#C9A227]" aria-label="حجم الخط" />
              </div>
              <div>
                <label className={labelClass}>
                  {t(language, `حجم الأزرار: ${Math.round(draft.uiButtonScale * 100)}٪`, `Button size: ${Math.round(draft.uiButtonScale * 100)}%`)}
                </label>
                <input type="range" min={0.85} max={1.4} step={0.05} value={draft.uiButtonScale}
                  onChange={(e) => set({ uiButtonScale: Number(e.target.value) })}
                  className="w-full accent-[#C9A227]" aria-label="حجم الأزرار" />
              </div>
            </div>
          </div>
          <button type="button" disabled={saving}
            onClick={() => void save(draft, t(language, 'حُفظت إعدادات الكاشير والفاتورة.', 'Cashier settings saved.'))}
            className="w-full rounded-xl bg-[#C9A227] px-4 py-3 font-black text-[#171512] disabled:opacity-40">
            {saving ? '…' : t(language, 'حفظ الإعدادات', 'Save settings')}
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <h4 className="mb-2 font-black">{t(language, 'معاينة الفاتورة مباشرة', 'Live invoice preview')}</h4>
            <div className="rounded-xl border border-stone-200 bg-[#FAF7F0] p-3 dark:border-stone-700 dark:bg-stone-950">
              <div className="mx-auto rounded-lg bg-white p-3 shadow-sm dark:bg-stone-900"
                style={{ width: previewWidth, maxWidth: '100%' }}>
                <p className="text-center font-black">{store.name} — فاتورة {sampleOrder.orderNumber}</p>
                <table className="mt-2 w-full text-sm">
                  <tbody>
                    {previewLines.map((line, index) => (
                      <tr key={index} className="border-b border-dashed border-stone-200 dark:border-stone-700">
                        <td className="py-1">{line}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {draft.showQr && (
                  <p className="mt-2 text-center text-xs font-black text-stone-500">
                    [ QR {t(language, 'يُطبع هنا ببيانات الفاتورة', 'prints here with invoice data')} ]
                  </p>
                )}
              </div>
            </div>
            <button type="button"
              onClick={() => void printOrderReceipt({
                order: sampleOrder, storeName: store.name, money, settings: draft,
              })}
              className="mt-2 flex items-center gap-2 rounded-xl border border-stone-300 px-4 py-2.5 font-black dark:border-stone-700">
              <Printer className="h-4 w-4" /> {t(language, 'طباعة تجريبية بالمقاس المختار', 'Test print at chosen size')}
            </button>
          </div>

          <div className="rounded-xl border border-stone-200 p-3 dark:border-stone-700">
            <h4 className="mb-1 flex items-center gap-2 font-black">
              <KeyRound className="h-4 w-4 text-[#C9A227]" />
              {t(language, 'رمز المدير وحد خصم الكاشير', 'Manager PIN & cashier discount limit')}
            </h4>
            <p className="mb-2 text-xs text-stone-500">
              {pinSource === 'cloud'
                ? t(language, 'رمز المدير مضبوط ومحفوظ في مكان خاص بمؤسستك. يُطلب من الموظف لحذف فاتورة وتعديل سعر وخصم فوق الحد.', 'Manager PIN is set and stored privately.')
                : pinSource === 'device'
                  ? t(language, 'رمز المدير مضبوط على هذا الجهاز فقط حتى اعتماد قواعد Firestore المجهّزة؛ اضبطه على كل جهاز كاشير.', 'Manager PIN is set on this device only until the prepared rules are approved.')
                  : t(language, 'لا رمز مدير بعد؛ بدونه لا يستطيع الموظف حذف فاتورة أو تعديل سعر أو تجاوز حد الخصم.', 'No manager PIN yet.')}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <label className={labelClass}>{t(language, 'رمز مدير جديد (6 أرقام فأكثر)', 'New manager PIN (6+ digits)')}</label>
                <input className={inputClass} type="password" inputMode="numeric" value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/[^0-9]/g, '').slice(0, 12))} />
              </div>
              <div>
                <label className={labelClass}>{t(language, 'أعد كتابة الرمز', 'Repeat the PIN')}</label>
                <input className={inputClass} type="password" inputMode="numeric" value={newPin2}
                  onChange={(e) => setNewPin2(e.target.value.replace(/[^0-9]/g, '').slice(0, 12))} />
              </div>
              <div>
                <label className={labelClass}>{t(language, 'حد خصم الكاشير اليدوي (٪ من الصافي)', 'Cashier manual-discount limit (% of net)')}</label>
                <input className={inputClass} inputMode="decimal" value={draft.discountLimitPercent}
                  onChange={(e) => set({ discountLimitPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })} />
                <p className="mt-1 text-[11px] text-stone-500">
                  {t(language, 'فوق هذا الحد يُطلب رمز المدير. خصم الكوبون والنقاط لا يدخل في الحد. يُحفظ الحد مع زر «حفظ الإعدادات».', 'Above this, the manager PIN is required. Coupon/points discounts are excluded. Saved with the Save settings button.')}
                </p>
              </div>
            </div>
            <button type="button" disabled={savingPin} onClick={() => void savePin()}
              className="mt-2 rounded-xl bg-[#171512] px-5 py-3 font-black text-white disabled:opacity-40 dark:bg-[#C9A227] dark:text-[#171512]">
              {savingPin ? '…' : t(language, 'ضبط رمز المدير', 'Set manager PIN')}
            </button>
          </div>

          <div className="rounded-xl border border-stone-200 p-3 dark:border-stone-700">
            <h4 className="mb-2 flex items-center gap-2 font-black">
              <Gift className="h-4 w-4 text-[#C9A227]" />
              {t(language, 'نقاط الولاء', 'Loyalty points')}
            </h4>
            <button type="button" role="switch" aria-checked={draft.loyaltyEnabled}
              onClick={() => set({ loyaltyEnabled: !draft.loyaltyEnabled })}
              className={`mb-2 rounded-xl border-2 px-4 py-2.5 font-black ${draft.loyaltyEnabled ? 'border-[#C9A227] bg-[#FAF3DC] dark:bg-stone-800' : 'border-stone-300 text-stone-500 dark:border-stone-700'}`}>
              {draft.loyaltyEnabled ? t(language, 'مفعّلة', 'On') : t(language, 'مطفأة', 'Off')}
            </button>
            <div className="grid gap-2 sm:grid-cols-3">
              <div>
                <label className={labelClass}>{t(language, 'نقاط لكل 1 ر.س مدفوع', 'Points per 1 SAR paid')}</label>
                <input className={inputClass} inputMode="decimal" value={draft.loyaltyEarnPerSar}
                  onChange={(e) => set({ loyaltyEarnPerSar: Math.max(0, Number(e.target.value) || 0) })} />
              </div>
              <div>
                <label className={labelClass}>{t(language, 'قيمة النقطة عند الاستبدال (ر.س)', 'Point value when redeemed (SAR)')}</label>
                <input className={inputClass} inputMode="decimal" value={draft.loyaltyRedeemSarPerPoint}
                  onChange={(e) => set({ loyaltyRedeemSarPerPoint: Math.max(0, Number(e.target.value) || 0) })} />
              </div>
              <div>
                <label className={labelClass}>{t(language, 'أقل نقاط للاستبدال', 'Minimum points to redeem')}</label>
                <input className={inputClass} inputMode="numeric" value={draft.loyaltyMinRedeemPoints}
                  onChange={(e) => set({ loyaltyMinRedeemPoints: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} />
              </div>
            </div>
            <p className="mt-1 text-[11px] text-stone-500">
              {t(language, 'يكسب العميل عند اكتمال فاتورته (الآجل عند سداده)، ويستبدل خصماً في الكاشير برقم جواله. احفظ الإعدادات بعد التعديل.', 'Points earn when the invoice completes (credit when settled) and redeem as a cashier discount by mobile. Save settings after editing.')}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-5 rounded-xl border border-stone-200 p-3 dark:border-stone-700">
        <h4 className="mb-1 flex items-center gap-2 font-black">
          <TicketPercent className="h-4 w-4 text-[#C9A227]" />
          {t(language, 'الكوبونات — تعمل في الكاشير والمتجر', 'Coupons — work at the cashier and the store')}
        </h4>
        <p className="mb-3 text-xs text-stone-500">
          {t(language, 'الكود نفسه لا يُحفظ عندنا بنصه (يُحفظ بصمته فقط) حتى لا يقرأه زوار المتجر؛ احفظه عند إنشائه. مرات الاستخدام تُعد من الفواتير الحقيقية.', 'The code itself is never stored in plain text (only its hash); save it when creating. Uses count from real invoices.')}
        </p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className={labelClass}>{t(language, 'اسم الكوبون *', 'Coupon name *')}</label>
            <input className={inputClass} value={couponLabel} onChange={(e) => setCouponLabel(e.target.value)}
              placeholder="خصم الافتتاح" />
          </div>
          <div>
            <label className={labelClass}>{t(language, 'الكود *', 'Code *')}</label>
            <div className="flex gap-1.5">
              <input className={inputClass} value={couponCodeInput}
                onChange={(e) => setCouponCodeInput(e.target.value.toUpperCase())}
                placeholder="WELCOME10" dir="ltr" />
              <button type="button" onClick={() => setCouponCodeInput(generateCouponCode())}
                className="shrink-0 rounded-xl border border-stone-300 px-3 font-black dark:border-stone-700">
                {t(language, 'ولّد', 'Generate')}
              </button>
            </div>
          </div>
          <div>
            <label className={labelClass}>{t(language, 'نوع الخصم', 'Discount type')}</label>
            <select className={inputClass} value={couponType}
              onChange={(e) => setCouponType(e.target.value as 'percent' | 'fixed')}>
              <option value="percent">{t(language, 'نسبة ٪', 'Percent %')}</option>
              <option value="fixed">{t(language, 'مبلغ ثابت ر.س', 'Fixed SAR')}</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>{couponType === 'percent' ? t(language, 'النسبة ٪ *', 'Percent *') : t(language, 'المبلغ ر.س *', 'Amount *')}</label>
            <input className={inputClass} inputMode="decimal" value={couponValue}
              onChange={(e) => setCouponValue(e.target.value)} placeholder="10" />
          </div>
          <div>
            <label className={labelClass}>{t(language, 'أقل مشتريات (ر.س)', 'Minimum purchase (SAR)')}</label>
            <input className={inputClass} inputMode="decimal" value={couponMin}
              onChange={(e) => setCouponMin(e.target.value)} placeholder="0" />
          </div>
          <div>
            <label className={labelClass}>{t(language, 'أقصى مرات استخدام (0 = بلا حد)', 'Max uses (0 = unlimited)')}</label>
            <input className={inputClass} inputMode="numeric" value={couponMaxUses}
              onChange={(e) => setCouponMaxUses(e.target.value)} placeholder="0" />
          </div>
          <div>
            <label className={labelClass}>{t(language, 'يبدأ من', 'Starts')}</label>
            <input className={inputClass} type="date" value={couponStart}
              onChange={(e) => setCouponStart(e.target.value)} />
          </div>
          <div>
            <label className={labelClass}>{t(language, 'ينتهي في', 'Ends')}</label>
            <input className={inputClass} type="date" value={couponEnd}
              onChange={(e) => setCouponEnd(e.target.value)} />
          </div>
        </div>
        <button type="button" disabled={saving} onClick={() => void addCoupon()}
          className="mt-3 flex items-center gap-2 rounded-xl bg-[#C9A227] px-5 py-3 font-black text-[#171512] disabled:opacity-40">
          <Plus className="h-4 w-4" /> {t(language, 'إنشاء الكوبون', 'Create coupon')}
        </button>
        {draft.coupons.length > 0 && (
          <div className="mt-3 space-y-2">
            {draft.coupons.map((coupon) => {
              const uses = couponUses(db.orders.filter((o) => o.orgId === org.id), coupon.id);
              return (
                <div key={coupon.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-stone-200 p-3 text-sm dark:border-stone-700">
                  <b>{coupon.label}</b>
                  <span className="rounded-full bg-[#FAF3DC] px-2.5 py-0.5 text-xs font-black dark:bg-stone-800">
                    {coupon.type === 'percent' ? `${coupon.value}٪` : money(coupon.value)}
                  </span>
                  <span className="text-xs text-stone-500">
                    {t(language, `استُخدم ${uses}${coupon.maxUses > 0 ? ` من ${coupon.maxUses}` : ''} مرة`, `Used ${uses} times`)}
                    {coupon.minSubtotal > 0 ? ` · ${t(language, 'أقل مشتريات', 'min')} ${money(coupon.minSubtotal)}` : ''}
                    {coupon.startDate ? ` · ${coupon.startDate}` : ''}
                    {coupon.endDate ? ` ← ${coupon.endDate}` : ''}
                    {!coupon.isActive ? ` · ${t(language, 'موقوف', 'paused')}` : ''}
                  </span>
                  <span className="ms-auto flex gap-2">
                    <button type="button"
                      onClick={() => void save(
                        { ...draft, coupons: draft.coupons.map((c) => c.id === coupon.id ? { ...c, isActive: !c.isActive } : c) },
                        coupon.isActive
                          ? t(language, `أُوقف كوبون «${coupon.label}».`, 'Coupon paused.')
                          : t(language, `فُعّل كوبون «${coupon.label}».`, 'Coupon activated.')
                      )}
                      className="rounded-lg border border-stone-300 px-3 py-2 font-black dark:border-stone-700">
                      {coupon.isActive ? t(language, 'إيقاف', 'Pause') : t(language, 'تفعيل', 'Activate')}
                    </button>
                    <button type="button"
                      onClick={() => void save(
                        { ...draft, coupons: draft.coupons.filter((c) => c.id !== coupon.id) },
                        t(language, `حُذف كوبون «${coupon.label}».`, 'Coupon deleted.')
                      )}
                      className="rounded-lg border border-rose-300 px-3 py-2 font-black text-rose-700">
                      {t(language, 'حذف', 'Delete')}
                    </button>
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

/** Hospital reception billing: invoice + record, no product sale. */
const HospitalBilling: React.FC<{
  org: Organization; store: StoreProfile;
  branches: Array<{ id: string; name: string; phone: string }>;
}> = ({ org, store, branches }) => {
  const { language } = useTheme();
  const { session } = usePlatform();
  const { showToast } = useToast();
  const [branchId, setBranchId] = useState('');
  const branch = branches.find((b) => b.id === branchId) ?? branches[0];
  const [patient, setPatient] = useState('');
  const [phone, setPhone] = useState('');
  const [service, setService] = useState('');
  const [amount, setAmount] = useState('');
  const [payment, setPayment] = useState<PosPayment>('cash');
  const [busy, setBusy] = useState(false);

  const issue = async () => {
    const value = Number(amount) || 0;
    if (!branch || patient.trim().length < 2 || !service.trim() || value <= 0) {
      showToast(t(language, 'اكتب اسم المريض والخدمة والمبلغ.', 'Patient, service and amount are required.'), 'error');
      return;
    }
    setBusy(true);
    try {
      await createAppointmentRequest({
        orgId: org.id, branchId: branch.id, branchName: branch.name,
        name: patient.trim(), email: '', phone: phone.trim() || branch.phone || '0500000000',
        doctor: `فاتورة استقبال — ${service.trim()}`,
        date: new Date().toISOString().slice(0, 10),
        time: new Date().toTimeString().slice(0, 5),
        message: `فاتورة ${value} ر.س (${payment === 'cash' ? 'نقدي' : 'بطاقة يدوي'}) — الاستقبال: ${session?.name ?? ''}`,
      });
      printReceipt(
        `${store.name} — فاتورة استقبال`,
        [`المريض: ${patient.trim()}`, `الخدمة: ${service.trim()}`,
         `الإجمالي: ${formatCurrency(value, org.currency, language)}`,
         payment === 'cash' ? 'الدفع: نقدي' : 'الدفع: بطاقة',
         new Date().toLocaleString('ar-SA')],
        'شكراً لزيارتكم — موقعي الإلكتروني'
      );
      setPatient(''); setPhone(''); setService(''); setAmount('');
      showToast(t(language, 'صُدرت الفاتورة وسُجلت في لوحتك.', 'Invoice issued and recorded.'), 'success');
    } catch (err) {
      showToast(mapFirebaseErrorToArabic(err, 'تعذر إصدار الفاتورة؛ حاول مجدداً.'), 'error');
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <ScanBarcode className="h-5 w-5 text-[#C9A227]" /> {t(language, 'استقبال وفوترة', 'Reception & billing')}
        </h2>
        <p className="text-xs text-stone-500">
          {t(language, 'فوترة كشف أو خدمة عند الاستقبال وتسجيلها في لوحتك؛ الحجز والمواعيد من قسم الطلبات. ربط نظام مستشفى خارجي (HIS) يحتاج اتفاقاً وAPI لاحقاً.',
            'Bill a visit/service at reception; booking lives in Orders. External HIS linking needs an agreement/API.')}
        </p>
      </div>
      <div className={`${cardClass} grid gap-3 sm:grid-cols-2`}>
        <div>
          <label className={labelClass}>{t(language, 'الفرع', 'Branch')}</label>
          <select className={inputClass} value={branch?.id ?? ''} onChange={(e) => setBranchId(e.target.value)}>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
        <div>
          <label className={labelClass}>{t(language, 'اسم المريض', 'Patient')}</label>
          <input className={inputClass} value={patient} onChange={(e) => setPatient(e.target.value)} />
        </div>
        <div>
          <label className={labelClass}>{t(language, 'الجوال (اختياري)', 'Phone')}</label>
          <input className={inputClass} value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
        </div>
        <div>
          <label className={labelClass}>{t(language, 'الخدمة / الكشف', 'Service')}</label>
          <input className={inputClass} value={service} onChange={(e) => setService(e.target.value)} placeholder="كشف باطنية" />
        </div>
        <div>
          <label className={labelClass}>{t(language, 'المبلغ (ر.س)', 'Amount')}</label>
          <input className={inputClass} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
        </div>
        <div>
          <label className={labelClass}>{t(language, 'الدفع', 'Payment')}</label>
          <select className={inputClass} value={payment} onChange={(e) => setPayment(e.target.value as PosPayment)}>
            <option value="cash">{t(language, 'نقدي', 'Cash')}</option>
            <option value="card">{t(language, 'بطاقة (يدوي)', 'Card (manual)')}</option>
          </select>
        </div>
        <button type="button" disabled={busy || !branch} onClick={issue}
          className="flex items-center justify-center gap-2 rounded-xl bg-[#C9A227] px-4 py-3 font-black text-[#171512] disabled:opacity-40 sm:col-span-2">
          <Printer className="h-4 w-4" /> {busy ? '…' : t(language, 'إصدار فاتورة وطباعتها', 'Issue & print invoice')}
        </button>
      </div>
      <GroceryTools org={org} store={store} hospital />
    </div>
  );
};



/**
 * Auto-print watcher (POS phase 1): mounted on the whole org
 * dashboard, so a new WEBSITE order prints once while any dashboard
 * page is open — only when the cashier-screen toggle is on for this
 * device. Existing orders are baselined as seen on mount and while
 * the toggle is off, so enabling it never prints a backlog, and an
 * order id is marked printed BEFORE printing so it can never print
 * twice on this device. POS sales print from the sale itself and
 * are excluded here by their marker.
 */
export const AutoPrintWatcher: React.FC<{ org: Organization; store: StoreProfile }> = ({ org, store }) => {
  const { language } = useTheme();
  const { db, session } = usePlatform();
  const baselinedRef = useRef(false);
  const mountedAtRef = useRef(Date.now());
  const [, setBaselineTick] = useState(0);
  useEffect(() => {
    const timer = window.setTimeout(() => setBaselineTick((n) => n + 1), 15_000);
    return () => window.clearTimeout(timer);
  }, []);
  const orders = db.orders.filter((o) => o.orgId === org.id);
  const ordersKey = orders.map((o) => `${o.id}:${o.status}`).join(',');

  useEffect(() => {
    const branchAllowed = (branchId: string) =>
      session?.role === 'organization_manager' ||
      !session?.branchIds.length ||
      session.branchIds.includes(branchId);
    const visible = orders.filter((o) => branchAllowed(o.branchId));
    let printed: string[] = [];
    try {
      printed = parsePrintedIds(localStorage.getItem(autoPrintedKey(org.id)));
    } catch { /* ignore */ }
    const printedSet = new Set(printed);
    const enabled = (() => {
      try { return localStorage.getItem(autoPrintKey(org.id)) === '1'; } catch { return false; }
    })();
    if (!baselinedRef.current && visible.length === 0 &&
        Date.now() - mountedAtRef.current < 15_000) {
      // Orders subscription has not delivered yet: wait for the
      // first real snapshot so a backlog is baselined, not printed.
      return;
    }
    if (!baselinedRef.current || !enabled) {
      // Baseline: everything currently here counts as seen.
      baselinedRef.current = true;
      const merged = [...new Set([...printed, ...visible.map((o) => o.id)])].slice(-300);
      try { localStorage.setItem(autoPrintedKey(org.id), JSON.stringify(merged)); } catch { /* ignore */ }
      return;
    }
    const toPrint = ordersToAutoPrint(visible, org.id, printedSet);
    if (toPrint.length === 0) return;
    const merged = [...new Set([...printed, ...toPrint])].slice(-300);
    try { localStorage.setItem(autoPrintedKey(org.id), JSON.stringify(merged)); } catch { /* ignore */ }
    for (const id of toPrint) {
      const order = visible.find((o) => o.id === id);
      if (!order) continue;
      void printOrderReceipt({
        order,
        storeName: store.name,
        money: (n) => formatCurrency(n, org.currency, language),
        settings: decodePosSettings(store.palette.posJson),
        titlePrefix: 'طلب موقع',
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ordersKey, org.id]);

  // Toggling on in the cashier screen baselines the current backlog
  // (the effect above already ran while off); nothing to do here
  // beyond re-checking on the next order arrival.
  return null;
};

/**
 * POS is a paid add-on (محمد 2026-12-28, 40 SAR/month): a new
 * organization requests it and it opens only after payment and the
 * platform owner's activation — no self-activation. Organizations
 * that already existed keep it open (grandfathered, with a notice)
 * so nobody is locked suddenly.
 */
export const PosSection: React.FC<{ org: Organization; store: StoreProfile }> = ({ org, store }) => {
  const { language } = useTheme();
  const { db, session } = usePlatform();
  const { showToast } = useToast();
  const [requests, setRequests] = useState<ServiceRequest[] | null>(null);
  const [sending, setSending] = useState(false);
  const fee = db.platformSettings.posFeeSarMonthly ?? 40;
  const isManager = session?.role === 'organization_manager';

  useEffect(() => {
    try {
      return subscribeOrgServiceRequests(org.id, setRequests, () => setRequests([]));
    } catch {
      setRequests([]);
      return undefined;
    }
  }, [org.id]);

  const access = posAccess(org.createdAt, requests ?? []);
  if (requests === null && access !== 'grandfathered') {
    return <div className={cardClass}>{t(language, 'جارٍ التحقق من تفعيل الكاشير…', 'Checking cashier activation…')}</div>;
  }
  if (access === 'activated' || access === 'grandfathered') {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-[#E8D9A8] bg-[#FBF6E3] px-4 py-3 text-sm font-bold text-[#6B5200] dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          {access === 'activated'
            ? t(language, `الكاشير POS مفعّل لمؤسستك (خدمة إضافية ${fee} ر.س شهرياً).`, `POS cashier is activated for your organization (add-on ${fee} SAR/month).`)
            : t(language, `الكاشير مفتوح لمؤسستك الحالية ولن يُقفل فجأة. للمؤسسات الجديدة هو خدمة إضافية مدفوعة ${fee} ر.س شهرياً تُفعَّل بطلب بعد الدفع.`, `The cashier stays open for your existing organization and will not lock suddenly. For new organizations it is a paid add-on at ${fee} SAR/month, activated on request after payment.`)}
        </div>
        <PosCashierInner org={org} store={store} />
      </div>
    );
  }

  const latest = (requests ?? []).find((r) => r.kind === 'pos_cashier');
  const requestPos = async () => {
    setSending(true);
    let recorded = true;
    try {
      await createServiceRequest({
        orgId: org.id, kind: 'pos_cashier', amountSar: fee,
        details: posRequestDetails(fee), createdByUid: session?.userId ?? '',
      });
    } catch { recorded = false; }
    setSending(false);
    showToast(recorded
      ? t(language, 'سُجّل طلبك: بانتظار الدفع ثم تفعيل صاحب المنصة. الكاشير لا يعمل قبل التفعيل.', 'Request recorded: awaiting payment, then owner activation. The cashier stays off until then.')
      : t(language, 'تعذر تسجيل الطلب في المنصة الآن؛ أرسله واتساب وسيُفعَّل بعد الدفع.', 'Could not record the request in the platform now; send it on WhatsApp and it activates after payment.'),
    recorded ? 'success' : 'error');
    window.open(posRequestUrl({ orgName: org.name, storeName: store.name, feeSar: fee }), '_blank', 'noopener');
  };

  return (
    <div className={`${cardClass} mx-auto max-w-xl space-y-4 text-center`}>
      <ScanBarcode className="mx-auto h-12 w-12 text-[#C9A227]" />
      <h2 className="text-xl font-black">{t(language, 'الكاشير POS خدمة إضافية مدفوعة', 'POS cashier is a paid add-on')}</h2>
      <p className="text-sm leading-relaxed text-stone-600 dark:text-stone-300">
        {t(language,
          `الكاشير والمزامنة اللحظية للمخزون ليستا ضمن باقتك. الرسوم ${fee} ر.س شهرياً، وتُفعَّل لمؤسستك بعد الدفع وتفعيل صاحب المنصة من لوحته — لا تفعيل ذاتياً.`,
          `The cashier and live stock sync are not in your plan. The fee is ${fee} SAR/month, activated for your organization after payment and owner activation — no self-activation.`)}
      </p>
      {latest && (
        <p className="rounded-xl bg-[#FAF7F0] px-4 py-3 text-sm font-black dark:bg-stone-950">
          {t(language, 'حالة طلبك:', 'Your request status:')} {posStatusLabelAr(latest.status)}
        </p>
      )}
      {isManager ? (
        <button type="button" disabled={sending || access === 'pending'} onClick={() => void requestPos()}
          className="w-full rounded-xl bg-[#C9A227] px-4 py-3 font-black text-[#171512] disabled:opacity-40">
          {access === 'pending'
            ? t(language, 'طلبك مسجل — بانتظار الدفع والتفعيل', 'Request recorded — awaiting payment & activation')
            : t(language, `اطلب تفعيل الكاشير (${fee} ر.س شهرياً)`, `Request cashier activation (${fee} SAR/month)`)}
        </button>
      ) : (
        <p className="text-sm font-bold">{t(language, 'اطلب من مدير مؤسستك طلب تفعيل الكاشير.', 'Ask your organization manager to request cashier activation.')}</p>
      )}
    </div>
  );
};
