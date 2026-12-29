import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, Banknote, Camera, Check, Clock, CreditCard, Image as ImageIcon,
  Minus, PauseCircle, Plus, Printer, X,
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
  adjustStockDescription, changeDue, isLowStock, isOutOfStock, parsePosMarker,
  posNotes, posTerms, productStock, productUnit, shiftTotals, smartSearchMatch,
  stripGroceryMarkers, unitLabel, type PosOrderType, type PosPayment,
} from '../../../services/groceryPos';
import {
  autoPrintKey, autoPrintedKey, heldInvoicesKey, mixedPaymentError,
  orderReceiptLines, ordersToAutoPrint, parseHeldInvoices, parsePrintedIds,
  posCartTotals, posOrderTypeOptions, printReceipt, type HeldInvoice,
} from '../../../services/posCashier';
import { computeProductBranchPricing } from '../../../services/pricingEngine';
import { primaryBranchId } from '../../../services/branchAvailability';
import {
  createAppointmentRequest, createServiceRequest, subscribeOrgServiceRequests,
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

interface Shift { id: string; openedAt: string; openingCash: number; cashier: string }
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
}

const PosCashierInner: React.FC<{ org: Organization; store: StoreProfile }> = ({ org, store }) => {
  const { language } = useTheme();
  const { db, session, placeCustomerOrder, updateOrderStatus, saveProduct } = usePlatform();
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
  const [held, setHeld] = useState<Array<HeldInvoice<CartLine>>>([]);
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
  const totalsCalc = posCartTotals({
    lines: cartDetailed.map(({ line, product }) => ({
      unitPrice: line.unitPrice,
      discountedUnitPrice: computeProductBranchPricing({
        product,
        branchId: branch?.id ?? '',
        overrides: db.branchOverrides,
        offers: db.offers,
        extrasTotal: Math.round((line.unitPrice - priceOf(product)) * 100) / 100,
        branchIsPrimary,
      }).discountedPrice,
      qty: line.qty,
      itemDiscount: Number(line.itemDiscount) || 0,
    })),
    orderDiscount: Number(discount) || 0,
    taxPercent: org.taxPercent,
  });
  const subtotal = totalsCalc.subtotal;
  const discountValue = totalsCalc.orderDiscount;
  const grandTotal = totalsCalc.grandTotal;
  const change = payment === 'cash' && tendered !== '' ? changeDue(grandTotal, Number(tendered) || 0) : null;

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
  const closeShift = () => {
    if (!shift || !totals) return;
    printReceipt(
      `${store.name} — إغلاق وردية`,
      [
        `الكاشير: ${shift.cashier}`,
        `فُتحت: ${new Date(shift.openedAt).toLocaleString('ar-SA')}`,
        `عدد الفواتير: ${totals.count}`,
        `إجمالي المبيعات: ${formatCurrency(totals.sales, org.currency, language)}`,
        `نقدي: ${formatCurrency(totals.cash, org.currency, language)} · بطاقة: ${formatCurrency(totals.card, org.currency, language)}`,
        `عهدة بداية الوردية: ${formatCurrency(shift.openingCash, org.currency, language)}`,
        `المتوقع في الدرج: ${formatCurrency(shift.openingCash + totals.cash, org.currency, language)}`,
      ],
      'موقعي الإلكتروني — كاشير مدمج'
    );
    localStorage.removeItem(shiftKey);
    setShift(null);
  };

  const sell = async () => {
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
          payment, shiftId: activeShift.id, kind: 'sale', ofOrder: '',
          cashier: session?.name ?? '',
          orderType,
          tableNo: orderType === 'dinein' ? tableNo.trim() : '',
          taxPercent: totalsCalc.taxPercent,
          taxAmount: totalsCalc.taxAmount,
          cashAmount: payment === 'mixed' ? Number(cashAmount) || 0 : undefined,
          cardAmount: payment === 'mixed' ? Number(cardAmount) || 0 : undefined,
          itemDiscountTotal: totalsCalc.itemDiscountTotal,
        }, payment === 'cash'
          ? 'دفع نقدي عند الكاشير'
          : payment === 'card'
            ? 'دفع بطاقة عند الكاشير (يدوي)'
            : 'دفع مختلط عند الكاشير'),
        paymentMethod: 'cash_on_delivery',
        idempotencyKey: generateId('pos'),
        cartItems: cartDetailed.map((x) => ({
          productId: x.product.id, quantity: x.line.qty,
          selectedOptionChoices: x.line.selectedOptionChoices,
          selectedAddonIds: x.line.selectedAddonIds,
          itemDiscount: Number(x.line.itemDiscount) || 0,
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
      stageAr = 'إكمال البيع';
      current = await updateOrderStatus(org.id, order.id, 'completed', 'بيع كاشير — استلم العميل', current);
      setLastSale(order);
      setCart([]); setDiscount(''); setTendered(''); setCustomerName(''); setCustomerPhone('');
      setTableNo(''); setDeliveryAddress(''); setCashAmount(''); setCardAmount('');
      if (autoPrint) printSale(order);
      showToast(t(language, `تم البيع — فاتورة ${order.orderNumber}`, `Sale done — ${order.orderNumber}`), 'success');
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
    printReceipt(
      `${store.name} — فاتورة ${order.orderNumber}`,
      orderReceiptLines(order, (n) => formatCurrency(n, org.currency, language)),
      'شكراً لزيارتكم — موقعي الإلكتروني'
    );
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
  };

  // Returns: restock + a record in «مواعيد وحجز», never a fake sale.
  const recentSales = db.orders
    .filter((o) => o.orgId === org.id && o.status === 'completed' && parsePosMarker(o.notes)?.kind === 'sale')
    .slice(0, 8);
  const [returning, setReturning] = useState('');
  const doReturn = async (order: Order) => {
    if (!branch || returning) return;
    setReturning(order.id);
    try {
      for (const item of order.items) {
        const product = db.products.find((p) => p.id === item.productId && p.orgId === org.id);
        if (!product) continue;
        const result = adjustStockDescription(product.description, item.quantity);
        if (result.changed) {
          await saveProduct(org.id, {
            id: product.id, name: product.name, description: result.description,
            imageDataUrl: product.imageDataUrl, basePrice: product.basePrice,
            categoryId: product.categoryId, isAvailable: true,
            isVisibleInStore: product.isVisibleInStore,
            optionGroupIds: product.optionGroupIds, addonGroupIds: product.addonGroupIds,
          });
        }
      }
      await createAppointmentRequest({
        orgId: org.id, branchId: branch.id, branchName: branch.name,
        name: order.customerName, email: '', phone: order.customerPhone || '0500000000',
        doctor: `مرتجع كاشير — ${order.orderNumber}`,
        date: new Date().toISOString().slice(0, 10),
        time: new Date().toTimeString().slice(0, 5),
        message: `مرتجع بقيمة ${order.grandTotal} ر.س: ${order.items.map((i) => `${i.productName} ×${i.quantity}`).join('، ')} — أُعيد للمخزون المتتبع.`,
      }).catch(() => undefined);
      showToast(t(language, `تم المرتجع وأُعيد للمخزون — ${order.orderNumber}`, 'Return done and restocked.'), 'success');
    } catch (err) {
      showToast(mapFirebaseErrorToArabic(err, 'تعذر المرتجع؛ حاول مجدداً.'), 'error');
    } finally {
      setReturning('');
    }
  };

  const lowStock = products.filter((p) => isLowStock(p.description) || isOutOfStock(p.description));

  if (isHospital) {
    return <HospitalBilling org={org} store={store} branches={branches} />;
  }

  return (
    <div className="space-y-4">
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
            <div>
              <label className={labelClass}>{t(language, 'خصم على الفاتورة كلها (ر.س)', 'Whole-invoice discount')}</label>
              <input className={inputClass} value={discount} onChange={(e) => setDiscount(e.target.value)} inputMode="decimal" placeholder="0" />
            </div>
            <div>
              <label className={labelClass}>{t(language, 'المستلم نقداً', 'Cash tendered')}</label>
              <input className={inputClass} value={tendered} onChange={(e) => setTendered(e.target.value)} inputMode="decimal" disabled={payment !== 'cash'} placeholder="0" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button type="button" onClick={() => setPayment('cash')} className={`flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-3 font-black ${payment === 'cash' ? 'border-[#C9A227] bg-[#FAF3DC] dark:bg-stone-800' : 'border-stone-300 dark:border-stone-700'}`}>
              <Banknote className="h-4 w-4" /> {t(language, 'نقدي', 'Cash')}
            </button>
            <button type="button" onClick={() => setPayment('card')} className={`flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-3 font-black ${payment === 'card' ? 'border-[#C9A227] bg-[#FAF3DC] dark:bg-stone-800' : 'border-stone-300 dark:border-stone-700'}`}>
              <CreditCard className="h-4 w-4" /> {t(language, 'شبكة', 'Card')}
            </button>
            <button type="button" onClick={() => setPayment('mixed')} className={`flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-3 font-black ${payment === 'mixed' ? 'border-[#C9A227] bg-[#FAF3DC] dark:bg-stone-800' : 'border-stone-300 dark:border-stone-700'}`}>
              <Wallet className="h-4 w-4" /> {t(language, 'دفع مختلط', 'Mixed')}
            </button>
          </div>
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
          <div className="space-y-1 text-sm">
            <p className="flex justify-between"><span>{t(language, 'المجموع', 'Subtotal')}</span><b>{formatCurrency(subtotal, org.currency, language)}</b></p>
            {totalsCalc.offerDiscount > 0 && <p className="flex justify-between text-emerald-700"><span>{t(language, 'خصم العروض', 'Offer discount')}</span><b>-{formatCurrency(totalsCalc.offerDiscount, org.currency, language)}</b></p>}
            {totalsCalc.itemDiscountTotal > 0 && <p className="flex justify-between text-emerald-700"><span>{t(language, 'خصم الأصناف', 'Item discounts')}</span><b>-{formatCurrency(totalsCalc.itemDiscountTotal, org.currency, language)}</b></p>}
            {discountValue > 0 && <p className="flex justify-between text-emerald-700"><span>{t(language, 'خصم الفاتورة', 'Invoice discount')}</span><b>-{formatCurrency(discountValue, org.currency, language)}</b></p>}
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
            {selling ? t(language, 'جارٍ البيع…', 'Selling…') : `${terms.sellAr} — ${formatCurrency(grandTotal, org.currency, language)}`}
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
            <button type="button" onClick={() => printSale(lastSale)} className="flex w-full items-center justify-center gap-2 rounded-xl border border-stone-300 px-4 py-2.5 font-bold dark:border-stone-700">
              <Printer className="h-4 w-4" /> {t(language, `طباعة فاتورة ${lastSale.orderNumber}`, 'Print invoice')}
            </button>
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
              <p>{t(language, 'المتوقع في الدرج', 'Expected in drawer')}: <b>{formatCurrency(shift.openingCash + (totals?.cash ?? 0), org.currency, language)}</b></p>
              <button type="button" onClick={closeShift} className="mt-2 flex items-center gap-2 rounded-xl border border-stone-300 px-4 py-2 font-bold dark:border-stone-700">
                <Printer className="h-4 w-4" /> {t(language, 'إغلاق الوردية وطباعة الملخص', 'Close shift & print')}
              </button>
            </div>
          )}
        </div>

        <div className={cardClass}>
          <h3 className="mb-2 flex items-center gap-2 font-black">
            <RotateCcw className="h-4 w-4 text-[#C9A227]" /> {t(language, 'مرتجع من فاتورة كاشير', 'POS return')}
          </h3>
          {recentSales.length === 0 && <p className="text-sm text-stone-500">{t(language, 'لا فواتير كاشير بعد.', 'No POS invoices yet.')}</p>}
          <div className="space-y-2">
            {recentSales.map((order) => (
              <div key={order.id} className="flex flex-wrap items-center gap-2 text-sm">
                <b>{order.orderNumber}</b>
                <span className="text-stone-500">{order.items.map((i) => `${i.productName} ×${i.quantity}`).join('، ')}</span>
                <b className="ms-auto">{formatCurrency(order.grandTotal, org.currency, language)}</b>
                <button type="button" onClick={() => printSale(order)}
                  className="flex items-center gap-1 rounded-lg border border-stone-300 px-3 py-1.5 font-bold dark:border-stone-700">
                  <Printer className="h-3.5 w-3.5" /> {t(language, 'طباعة', 'Print')}
                </button>
                <button type="button" disabled={returning === order.id} onClick={() => doReturn(order)}
                  className="rounded-lg border border-rose-300 px-3 py-1.5 font-bold text-rose-700 disabled:opacity-40">
                  {returning === order.id ? '…' : t(language, 'مرتجع كامل', 'Full return')}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>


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

      <GroceryTools org={org} store={store} />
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
      printReceipt(
        `${store.name} — طلب موقع ${order.orderNumber}`,
        orderReceiptLines(order, (n) => formatCurrency(n, org.currency, language)),
        'طلب جديد من الموقع — موقعي الإلكتروني'
      );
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
