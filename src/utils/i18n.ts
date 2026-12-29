import { Language, OrderStatus, PaymentStatus, StaffPermissionKey } from '../types/metjar';

export const ORDER_STATUS_LABELS: Record<OrderStatus, { ar: string; en: string }> = {
  new: { ar: 'جديد', en: 'New' },
  confirming: { ar: 'قيد التأكيد', en: 'Confirming' },
  preparing: { ar: 'قيد التحضير', en: 'Preparing' },
  ready_for_pickup: { ar: 'جاهز للاستلام', en: 'Ready for Pickup' },
  out_for_delivery: { ar: 'خرج للتوصيل', en: 'Out for Delivery' },
  completed: { ar: 'مكتمل', en: 'Completed' },
  cancelled: { ar: 'ملغي', en: 'Cancelled' },
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, { ar: string; en: string }> = {
  unpaid_cod: { ar: 'الدفع عند الاستلام (غير مدفوع)', en: 'Cash on Delivery (Unpaid)' },
  pending_gateway: { ar: 'بانتظار الدفع', en: 'Awaiting Payment' },
  paid_test: { ar: 'مدفوع اختبارياً (لا خصم حقيقي)', en: 'Paid in Test Mode (no real charge)' },
  paid_verified: { ar: 'مدفوع ومؤكد', en: 'Paid & Verified' },
  failed: { ar: 'فشل الدفع الإلكتروني', en: 'Electronic Payment Failed' },
  refunded: { ar: 'مسترجع كاملاً', en: 'Fully Refunded' },
  partially_refunded: { ar: 'مسترجع جزئياً', en: 'Partially Refunded' },
};

export const PERMISSION_LABELS: Record<
  StaffPermissionKey,
  { ar: string; en: string; descAr: string; descEn: string }
> = {
  'orders.view': {
    ar: 'استقبال وعرض الطلبات',
    en: 'Receive & View Orders',
    descAr: 'الاطلاع على طلبات الفروع المرتبطة بالموظف وتفاصيلها.',
    descEn: 'View incoming orders for assigned branches.',
  },
  'orders.update_status': {
    ar: 'تغيير حالة الطلب',
    en: 'Update Order Status',
    descAr: 'تحويل الطلب بين مراحل التأكيد والتحضير والتوصيل.',
    descEn: 'Advance order workflow stages.',
  },
  'products.view': {
    ar: 'عرض المنتجات والتصنيفات',
    en: 'View Products & Categories',
    descAr: 'استعراض قائمة المنتجات وأسعارها.',
    descEn: 'Browse product catalog and prices.',
  },
  'products.manage': {
    ar: 'إدارة المنتجات',
    en: 'Manage Products',
    descAr: 'إضافة وتعديل المنتجات والظهور في المتجر.',
    descEn: 'Create and edit catalog items.',
  },
  'inventory.manage': {
    ar: 'إدارة التوفر والمخزون بالفروع',
    en: 'Manage Branch Stock & Availability',
    descAr: 'إيقاف وتفعيل المنتجات وتعديل أسعار الفروع.',
    descEn: 'Toggle branch product availability and branch pricing.',
  },
  'reports.view': {
    ar: 'عرض التقارير',
    en: 'View Reports',
    descAr: 'الاطلاع على إحصائيات المبيعات. يتطلب أيضاً صلاحية «استقبال وعرض الطلبات» لأن التقارير تُبنى من الطلبات.',
    descEn: 'Access sales analytics. Also requires the View Orders permission, since reports are built from orders.',
  },
  'pos.cashier': {
    ar: 'كاشير فقط',
    en: 'Cashier Only',
    descAr: 'يرى نقطة البيع والفواتير والوردية فقط، دون المنتجات والتقارير وإعدادات المتجر. تُفعَّل معها صلاحيتا عرض الطلبات وتغيير حالتها لأن البيع يحتاجهما.',
    descEn: 'Sees the POS, invoices and shift only — no products, reports or store setup. View/update orders come with it because selling needs them.',
  },
};

export function formatCurrency(amount: number, currency = 'SAR', lang: Language = 'ar'): string {
  const formatted = Number.isFinite(amount) ? amount.toFixed(2) : '0.00';
  if (lang === 'ar') {
    return `${formatted} ${currency === 'SAR' ? 'ر.س' : currency}`;
  }
  return `${currency} ${formatted}`;
}

export function formatDateTime(iso: string, lang: Language = 'ar'): string {
  try {
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/** Deterministic slug cleanup without the generated fallback. */
export function cleanSlugInput(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 100)
    .replace(/-$/g, '');
}

export function slugify(text: string): string {
  // Slugs double as Firestore document ids in the slug index collections,
  // whose rules only accept ASCII ids — keep slugs URL- and id-safe.
  // An Arabic-only store name therefore falls back to a generated slug
  // unless the admin supplies a Latin slug explicitly.
  const cleaned = cleanSlugInput(text);
  return cleaned.length >= 2 ? cleaned : `store-${Date.now().toString(36)}`;
}

export function t(lang: Language, ar: string, en: string): string {
  return lang === 'ar' ? ar : en;
}
