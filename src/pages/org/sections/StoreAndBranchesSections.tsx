import React, { useState } from 'react';
import {
  Check,
  ExternalLink,
  GitBranch,
  Layers,
  MapPin,
  Package,
  Palette,
  Phone,
  Plus,
  RefreshCw,
  ShoppingBag,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { useTheme } from '../../../contexts/ThemeContext';
import { usePlatform } from '../../../contexts/PlatformContext';
import { useToast } from '../../../contexts/ToastContext';
import { StatCard } from '../../../components/common/StatCard';
import { EmptyState } from '../../../components/common/EmptyState';
import { Modal } from '../../../components/common/Modal';
import { Branch, Organization, StoreProfile, StoreThemePalette } from '../../../types/metjar';
import { extractPalettesFromLogo } from '../../../utils/colorExtractor';
import { formatCurrency, formatDateTime, t } from '../../../utils/i18n';
import { ORDER_STATUS_LABELS } from '../../../utils/i18n';

interface SectionCommonProps {
  org: Organization;
  store: StoreProfile;
  onNavigate: (section: string) => void;
  onOpenStorefront: (slug: string) => void;
}

export const OrgHomeSection: React.FC<SectionCommonProps> = ({
  org,
  store,
  onNavigate,
  onOpenStorefront,
}) => {
  const { language } = useTheme();
  const { db } = usePlatform();

  const branches = db.branches.filter((b) => b.orgId === org.id);
  const products = db.products.filter((p) => p.orgId === org.id);
  const orders = db.orders.filter((o) => o.orgId === org.id);
  const customers = db.customers.filter((c) => c.orgId === org.id);

  const totalSales = orders
    .filter((o) => o.status !== 'cancelled')
    .reduce((sum, o) => sum + o.grandTotal, 0);

  const checklist = [
    {
      done: Boolean(store.logoDataUrl),
      label: t(language, 'رفع شعار المؤسسة وتنسيق الهوية البصرية', 'Upload organization logo & brand colors'),
      target: 'store_profile',
    },
    {
      done: branches.length > 0,
      label: t(language, 'إضافة فرع واحد على الأقل لاستقبال الطلبات', 'Add at least one branch'),
      target: 'branches',
    },
    {
      done: products.length > 0,
      label: t(language, 'إضافة التصنيفات والمنتجات إلى الكتالوج', 'Add categories and products'),
      target: 'products',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label={t(language, 'إجمالي المبيعات', 'Gross Sales')}
          value={formatCurrency(totalSales, org.currency, language)}
          sublabel={`${orders.length} ${t(language, 'طلب مسجل', 'orders')}`}
          icon={ShoppingBag}
          tone="gold"
        />
        <StatCard
          label={t(language, 'الفروع', 'Branches')}
          value={branches.length}
          sublabel={`${branches.filter((b) => b.status === 'open').length} ${t(language, 'مفتوح الآن', 'open')}`}
          icon={GitBranch}
          tone="charcoal"
        />
        <StatCard
          label={t(language, 'المنتجات', 'Products')}
          value={products.length}
          sublabel={`${products.filter((p) => p.isVisibleInStore).length} ${t(language, 'ظاهر بالمتجر', 'visible')}`}
          icon={Package}
          tone="ink"
        />
        <StatCard
          label={t(language, 'العملاء', 'Customers')}
          value={customers.length}
          sublabel={t(language, 'مسجلون من الطلبات الفعلية', 'From real orders')}
          icon={Users}
          tone="amber"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold">{t(language, 'تجهيز المتجر', 'Store Launch Checklist')}</h2>
            <button
              type="button"
              onClick={() => onOpenStorefront(store.slug)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#8A6508] dark:text-[#C9A227] hover:underline"
            >
              <span>{t(language, 'معاينة', 'Preview')}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-2.5">
            {checklist.map((item) => (
              <button
                key={item.target}
                type="button"
                onClick={() => onNavigate(item.target)}
                className="w-full flex items-center justify-between gap-3 p-3 rounded-lg border border-stone-200 dark:border-stone-800 hover:border-[#C9A227] text-start transition-colors"
              >
                <span className="text-xs sm:text-sm font-medium">{item.label}</span>
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                    item.done ? 'bg-[#C9A227] text-[#171512]' : 'bg-stone-100 dark:bg-stone-800 text-stone-400'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <h2 className="text-base font-bold">{t(language, 'أحدث الطلبات', 'Recent Orders')}</h2>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="text-xs font-semibold text-[#8A6508] dark:text-[#C9A227] hover:underline"
            >
              {t(language, 'عرض جميع الطلبات', 'View all orders')}
            </button>
          </div>

          {orders.length === 0 ? (
            <EmptyState
              icon={ShoppingBag}
              title={t(language, 'لا توجد طلبات واردة بعد', 'No orders received yet')}
              description={t(
                language,
                'ستظهر طلبات العملاء هنا تلقائياً فور إرسالها من واجهة المتجر.',
                'Customer orders will appear here immediately once placed from the storefront.'
              )}
              actionLabel={t(language, 'فتح واجهة المتجر', 'Open Storefront')}
              onAction={() => onOpenStorefront(store.slug)}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-stone-200 dark:border-stone-800 text-xs text-stone-500">
                    <th className="py-2 px-3 text-start">{t(language, 'الطلب', 'Order')}</th>
                    <th className="py-2 px-3 text-start">{t(language, 'الفرع', 'Branch')}</th>
                    <th className="py-2 px-3 text-start">{t(language, 'العميل', 'Customer')}</th>
                    <th className="py-2 px-3 text-start">{t(language, 'الحالة', 'Status')}</th>
                    <th className="py-2 px-3 text-end">{t(language, 'الإجمالي', 'Total')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                  {orders.slice(0, 6).map((ord) => (
                    <tr key={ord.id}>
                      <td className="py-2.5 px-3 font-mono-num font-semibold">{ord.orderNumber}</td>
                      <td className="py-2.5 px-3">{ord.branchName}</td>
                      <td className="py-2.5 px-3">{ord.customerName}</td>
                      <td className="py-2.5 px-3 text-xs font-semibold text-[#8A6508] dark:text-[#C9A227]">
                        {ORDER_STATUS_LABELS[ord.status][language]}
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono-num font-semibold">
                        {formatCurrency(ord.grandTotal, org.currency, language)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const StoreProfileSection: React.FC<{
  org: Organization;
  store: StoreProfile;
  onOpenStorefront: (slug: string) => void;
}> = ({ store, onOpenStorefront }) => {
  const { language } = useTheme();
  const { updateStoreProfile } = usePlatform();
  const { showToast } = useToast();

  const [name, setName] = useState(store.name);
  const [slug, setSlug] = useState(store.slug);
  const [description, setDescription] = useState(store.description);
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(store.logoDataUrl);
  const [palette, setPalette] = useState<StoreThemePalette>(store.palette);
  const [suggestions, setSuggestions] = useState<StoreThemePalette[]>(store.suggestedPalettes);
  const [suggestionIdx, setSuggestionIdx] = useState<number>(store.activeSuggestionIndex);
  const [extracting, setExtracting] = useState(false);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const originalDataUrl = String(reader.result);
      // Preserve original uploaded logo file verbatim!
      setLogoDataUrl(originalDataUrl);
      setExtracting(true);
      const proposals = await extractPalettesFromLogo(originalDataUrl);
      setSuggestions(proposals);
      setSuggestionIdx(0);
      if (proposals[0]) {
        setPalette(proposals[0]);
      }
      setExtracting(false);
      showToast(
        t(
          language,
          'تم حفظ الشعار الأصلي واقتراح لوحة ألوان متناسقة منه.',
          'Original logo preserved and matching color palette suggested.'
        ),
        'success'
      );
    };
    reader.readAsDataURL(file);
  };

  const handleNextSuggestion = () => {
    if (suggestions.length === 0) return;
    const nextIdx = (suggestionIdx + 1) % suggestions.length;
    setSuggestionIdx(nextIdx);
    setPalette(suggestions[nextIdx]);
  };

  const handleAcceptSuggestion = async () => {
    const accepted = { ...palette, acceptedFromLogo: true };
    setPalette(accepted);
    try {
      await updateStoreProfile(store.orgId, {
      name,
      slug,
      description,
      logoDataUrl,
      palette: accepted,
      suggestedPalettes: suggestions,
      activeSuggestionIndex: suggestionIdx,
      });
      showToast(t(language, 'تم اعتماد لوحة الألوان وحفظ الهوية البصرية.', 'Palette accepted and saved.'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر الحفظ', 'error');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateStoreProfile(store.orgId, {
        name,
        slug,
        description,
        logoDataUrl,
        palette,
        suggestedPalettes: suggestions,
        activeSuggestionIndex: suggestionIdx,
      });
      showToast(t(language, 'تم حفظ بيانات المتجر والهوية البصرية.', 'Store profile saved.'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر الحفظ', 'error');
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
      <form
        onSubmit={handleSave}
        className="xl:col-span-7 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-5"
      >
        <div>
          <h2 className="text-lg font-bold">{t(language, 'بيانات المتجر والهوية البصرية الذكية', 'Store Details & Smart Identity')}</h2>
          <p className="mt-1 text-xs text-stone-500">
            {t(
              language,
              'ارفع شعار المؤسسة الأصلي وسنقترح لك ألواناً متناسقة دون تعديل ملف الشعار أو تشويهه.',
              'Upload your original logo to receive palette suggestions while keeping the original file intact.'
            )}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium mb-1">{t(language, 'اسم المتجر', 'Store Name')}</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">{t(language, 'الرابط الافتراضي', 'Store Slug')}</label>
            <input
              type="text"
              required
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm font-mono-num"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium mb-1">{t(language, 'وصف المتجر', 'Store Description')}</label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t(language, 'نبذة مختصرة تظهر في واجهة المتجر للعملاء...', 'Short store tagline for customers...')}
            className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
          />
        </div>

        {/* Original Logo Upload */}
        <div className="p-4 rounded-xl border border-stone-200 dark:border-stone-800 bg-[#FAF7F0] dark:bg-stone-950 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {logoDataUrl ? (
                <img
                  src={logoDataUrl}
                  alt={name}
                  referrerPolicy="no-referrer"
                  className="w-14 h-14 rounded-xl object-contain bg-white border border-stone-200 p-1"
                />
              ) : (
                <div className="w-14 h-14 rounded-xl bg-white dark:bg-stone-900 border border-dashed border-stone-300 dark:border-stone-700 flex items-center justify-center text-stone-400">
                  <Upload className="w-5 h-5" />
                </div>
              )}
              <div>
                <div className="text-sm font-semibold">{t(language, 'شعار المؤسسة (الملف الأصلي)', 'Organization Logo (Original)')}</div>
                <div className="text-xs text-stone-500">PNG / JPG / SVG / WebP</div>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#171512] hover:bg-[#8A6508] text-white text-xs font-semibold cursor-pointer transition-colors">
              <Upload className="w-4 h-4" />
              <span>{extracting ? t(language, 'جاري التحليل...', 'Analyzing...') : t(language, 'رفع الشعار', 'Upload Logo')}</span>
              <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
            </label>
          </div>

          {suggestions.length > 0 && (
            <div className="pt-3 border-t border-stone-200 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#8A6508] dark:text-[#C9A227] flex items-center gap-1.5">
                <Palette className="w-4 h-4" />
                {t(language, `اقتراح ألوان (${suggestionIdx + 1}/${suggestions.length})`, `Palette Proposal (${suggestionIdx + 1}/${suggestions.length})`)}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleNextSuggestion}
                  className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold hover:border-[#C9A227]"
                >
                  {t(language, 'اقتراح آخر', 'Another Suggestion')}
                </button>
                <button
                  type="button"
                  onClick={handleAcceptSuggestion}
                  className="px-3 py-1.5 rounded-lg bg-[#C9A227] text-[#171512] text-xs font-bold"
                >
                  {t(language, 'قبول الاقتراح', 'Accept Suggestion')}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Manual Palette Tweaking */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {(
            [
              ['primary', t(language, 'الرئيسي', 'Primary')],
              ['secondary', t(language, 'الثانوي', 'Secondary')],
              ['accent', t(language, 'التمييز', 'Accent')],
              ['surface', t(language, 'الخلفية', 'Surface')],
            ] as const
          ).map(([key, label]) => (
            <div key={key} className="rounded-lg border border-stone-200 dark:border-stone-800 p-2.5">
              <label className="block text-[11px] text-stone-500 mb-1.5">{label}</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={palette[key]}
                  onChange={(e) => setPalette({ ...palette, [key]: e.target.value, acceptedFromLogo: false })}
                  className="w-8 h-8 rounded border-0 cursor-pointer bg-transparent"
                />
                <span className="text-xs font-mono-num uppercase">{palette[key]}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={() => onOpenStorefront(store.slug)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold"
          >
            <ExternalLink className="w-4 h-4" />
            <span>{t(language, 'فتح صفحة المتجر الحية', 'Open Live Storefront')}</span>
          </button>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-lg bg-[#C9A227] hover:bg-[#A67F1A] text-[#171512] text-sm font-semibold"
          >
            {t(language, 'حفظ التغييرات', 'Save Changes')}
          </button>
        </div>
      </form>

      {/* Live Storefront Preview Card */}
      <div className="xl:col-span-5 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
        <h3 className="text-base font-bold">{t(language, 'معاينة شكل المتجر بالهوية المختارة', 'Live Storefront Preview')}</h3>
        <div
          className="rounded-xl overflow-hidden border border-stone-200 dark:border-stone-700"
          style={{ backgroundColor: palette.surface }}
        >
          <div
            className="px-4 py-3.5 flex items-center justify-between text-white"
            style={{ backgroundColor: palette.primary }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {logoDataUrl ? (
                <img
                  src={logoDataUrl}
                  alt={name}
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-lg object-contain bg-white p-0.5 shrink-0"
                />
              ) : (
                <div
                  className="w-9 h-9 rounded-lg flex items-center justify-center font-bold text-sm shrink-0"
                  style={{ backgroundColor: palette.secondary }}
                >
                  {name.slice(0, 1)}
                </div>
              )}
              <span className="font-bold text-sm truncate">{name}</span>
            </div>
            <span
              className="px-2.5 py-1 rounded text-[11px] font-bold"
              style={{ backgroundColor: palette.accent, color: '#171512' }}
            >
              {t(language, 'السلة (0)', 'Cart (0)')}
            </span>
          </div>

          <div className="p-4 space-y-3">
            <div
              className="rounded-lg p-4 text-white"
              style={{ backgroundColor: palette.secondary }}
            >
              <div className="text-sm font-bold">{name}</div>
              <div className="text-xs opacity-90 mt-1">
                {description || t(language, 'وصف المتجر الترحيبي للعملاء', 'Welcome description for customers')}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg bg-white p-3 border border-stone-200 text-[#171512]">
                <div className="h-16 rounded bg-stone-100 mb-2" />
                <div className="text-xs font-bold">{t(language, 'بطاقة منتج', 'Product Card')}</div>
                <div className="text-[11px] mt-1 font-bold" style={{ color: palette.secondary }}>
                  0.00
                </div>
              </div>
              <div className="rounded-lg bg-white p-3 border border-stone-200 text-[#171512]">
                <div className="h-16 rounded bg-stone-100 mb-2" />
                <div className="text-xs font-bold">{t(language, 'زر الطلب', 'Primary CTA')}</div>
                <div
                  className="mt-2 py-1 rounded text-center text-[11px] text-white font-semibold"
                  style={{ backgroundColor: palette.primary }}
                >
                  {t(language, 'أضف للسلة', 'Add to Cart')}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const BranchesSection: React.FC<{ org: Organization }> = ({ org }) => {
  const { language } = useTheme();
  const { db, saveBranch, deleteBranch } = usePlatform();
  const { showToast } = useToast();

  const branches = db.branches.filter((b) => b.orgId === org.id);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Branch | null>(null);

  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [workingHours, setWorkingHours] = useState('09:00 - 23:00');
  const [status, setStatus] = useState<Branch['status']>('open');
  const [supportsPickup, setSupportsPickup] = useState(true);
  const [supportsDelivery, setSupportsDelivery] = useState(true);
  const [deliveryFee, setDeliveryFee] = useState(String(org.defaultDeliveryFee || 0));

  const openNew = () => {
    setEditing(null);
    setName('');
    setAddress('');
    setPhone('');
    setWorkingHours('09:00 - 23:00');
    setStatus('open');
    setSupportsPickup(true);
    setSupportsDelivery(true);
    setDeliveryFee(String(org.defaultDeliveryFee || 0));
    setModalOpen(true);
  };

  const openEdit = (br: Branch) => {
    setEditing(br);
    setName(br.name);
    setAddress(br.address);
    setPhone(br.phone);
    setWorkingHours(br.workingHours);
    setStatus(br.status);
    setSupportsPickup(br.supportsPickup);
    setSupportsDelivery(br.supportsDelivery);
    setDeliveryFee(String(br.deliveryFee));
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saveBranch(org.id, {
      id: editing?.id,
      name,
      address,
      phone,
      workingHours,
      status,
      supportsPickup,
      supportsDelivery,
      deliveryFee: Number(deliveryFee) || 0,
      });
      showToast(t(language, 'تم حفظ بيانات الفرع.', 'Branch saved.'), 'success');
      setModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر الحفظ', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{t(language, 'إدارة الفروع', 'Branches Management')}</h2>
          <p className="text-xs text-stone-500">
            {t(language, 'أضف فروع المؤسسة وحدد ساعات العمل وخيارات الاستلام والتوصيل لكل فرع.', 'Add organization branches with hours and pickup/delivery rules.')}
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C9A227] hover:bg-[#A67F1A] text-[#171512] text-sm font-semibold"
        >
          <Plus className="w-4 h-4" />
          <span>{t(language, 'إضافة فرع', 'Add Branch')}</span>
        </button>
      </div>

      {branches.length === 0 ? (
        <EmptyState
          icon={GitBranch}
          title={t(language, 'لا توجد فروع مضافة بعد', 'No branches added yet')}
          description={t(language, 'أضف فرعك الأول ليتمكن العملاء من اختياره وإرسال الطلبات.', 'Add your first branch so customers can select it and place orders.')}
          actionLabel={t(language, 'إضافة فرع', 'Add Branch')}
          onAction={openNew}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {branches.map((br) => (
            <div key={br.id} className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-base font-bold">{br.name}</h3>
                <span
                  className={`text-xs font-semibold ${
                    br.status === 'open'
                      ? 'text-emerald-600'
                      : br.status === 'closed'
                        ? 'text-amber-600'
                        : 'text-rose-600'
                  }`}
                >
                  {br.status === 'open'
                    ? t(language, 'مفتوح', 'Open')
                    : br.status === 'closed'
                      ? t(language, 'مغلق مؤقتاً', 'Closed')
                      : t(language, 'معطل', 'Inactive')}
                </span>
              </div>
              <div className="text-xs text-stone-600 dark:text-stone-400 space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span>{br.address || '-'}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 shrink-0" />
                  <span className="font-mono-num">{br.phone || '-'}</span>
                </div>
                <div>{t(language, 'ساعات العمل:', 'Hours:')} {br.workingHours}</div>
                <div>
                  {br.supportsPickup ? t(language, 'استلام من الفرع', 'Pickup') : ''}{' '}
                  {br.supportsPickup && br.supportsDelivery ? '·' : ''}{' '}
                  {br.supportsDelivery
                    ? `${t(language, 'توصيل', 'Delivery')} (${formatCurrency(br.deliveryFee, org.currency, language)})`
                    : ''}
                </div>
              </div>
              <div className="pt-2 flex items-center gap-2 border-t border-stone-100 dark:border-stone-800">
                <button
                  type="button"
                  onClick={() => openEdit(br)}
                  className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold hover:border-[#C9A227]"
                >
                  {t(language, 'تعديل', 'Edit')}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await deleteBranch(org.id, br.id);
                      showToast(t(language, 'تم حذف الفرع.', 'Branch deleted.'), 'info');
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'تعذر الحذف', 'error');
                    }
                  }}
                  className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                  aria-label="Delete branch"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? t(language, 'تعديل بيانات الفرع', 'Edit Branch') : t(language, 'إضافة فرع جديد', 'Add Branch')}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">{t(language, 'اسم الفرع *', 'Branch Name *')}</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">{t(language, 'العنوان', 'Address')}</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">{t(language, 'رقم التواصل', 'Contact Phone')}</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{t(language, 'ساعات العمل', 'Working Hours')}</label>
              <input
                type="text"
                value={workingHours}
                onChange={(e) => setWorkingHours(e.target.value)}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">{t(language, 'حالة الفرع', 'Status')}</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as Branch['status'])}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
              >
                <option value="open">{t(language, 'مفتوح ويستقبل الطلبات', 'Open')}</option>
                <option value="closed">{t(language, 'مغلق مؤقتاً', 'Temporarily Closed')}</option>
                <option value="inactive">{t(language, 'غير نشط', 'Inactive')}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{t(language, 'رسوم التوصيل', 'Delivery Fee')}</label>
              <input
                type="number"
                min="0"
                step="0.5"
                value={deliveryFee}
                onChange={(e) => setDeliveryFee(e.target.value)}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm font-mono-num"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-4 pt-1">
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={supportsPickup}
                onChange={(e) => setSupportsPickup(e.target.checked)}
              />
              <span>{t(language, 'يدعم الاستلام من الفرع', 'Supports Pickup')}</span>
            </label>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={supportsDelivery}
                onChange={(e) => setSupportsDelivery(e.target.checked)}
              />
              <span>{t(language, 'يدعم التوصيل', 'Supports Delivery')}</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-sm"
            >
              {t(language, 'إلغاء', 'Cancel')}
            </button>
            <button type="submit" className="px-5 py-2 rounded-lg bg-[#C9A227] text-[#171512] text-sm font-semibold">
              {t(language, 'حفظ الفرع', 'Save Branch')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export const BranchSyncSection: React.FC<{ org: Organization }> = ({ org }) => {
  const { language } = useTheme();
  const {
    db,
    session,
    syncAllProductsToBranch,
    syncAllProductsToAllBranches,
    upsertBranchOverride,
  } = usePlatform();
  const { showToast } = useToast();

  const branches = db.branches.filter((b) => {
    if (b.orgId !== org.id) return false;
    if (session?.role === 'employee' && session.branchIds.length > 0) {
      return session.branchIds.includes(b.id);
    }
    return true;
  });
  const products = db.products.filter((p) => p.orgId === org.id);
  const [selectedBranchId, setSelectedBranchId] = useState<string>(branches[0]?.id ?? '');
  // Branch price edits are drafts until blur/Enter, so typing never
  // writes to Firestore on every keystroke.
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});

  const currentBranchId = branches.some((b) => b.id === selectedBranchId)
    ? selectedBranchId
    : branches[0]?.id ?? '';

  if (branches.length === 0 || products.length === 0) {
    return (
      <EmptyState
        icon={Layers}
        title={t(language, 'أضف الفروع والمنتجات أولاً للمزامنة', 'Add branches and products first')}
        description={t(
          language,
          'تتيح لك مزامنة الفروع التحكم بتوفر كل منتج وسعره الخاص في كل فرع بشكل مستقل.',
          'Branch sync lets you control product availability and custom pricing independently per branch.'
        )}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold">{t(language, 'مزامنة الفروع والتسعير المخصص', 'Branch Sync & Custom Pricing')}</h2>
          <p className="text-xs text-stone-500">
            {t(
              language,
              'يمكنك إيقاف منتج في فرع أو تعديل سعره دون التأثير على بقية الفروع، أو مزامنة الكل.',
              'Disable or override prices per branch without affecting others, or sync everything.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void syncAllProductsToBranch(org.id, currentBranchId)
                .then((count) =>
                  showToast(
                    t(language, `تمت مزامنة ${count} منتج مع الفرع المحدد.`, `Synced ${count} products to selected branch.`),
                    'success'
                  )
                )
                .catch((err) => showToast(err instanceof Error ? err.message : 'Error', 'error'));
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold hover:border-[#C9A227]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{t(language, 'مزامنة الفرع المحدد', 'Sync Selected Branch')}</span>
          </button>

          {session?.role === 'organization_manager' && (
            <button
              type="button"
              onClick={() => {
                void syncAllProductsToAllBranches(org.id)
                  .then((count) =>
                    showToast(
                      t(language, `تمت مزامنة ${count} سجل عبر جميع الفروع.`, `Synced ${count} product-branch entries.`),
                      'success'
                    )
                  )
                  .catch((err) => showToast(err instanceof Error ? err.message : 'Error', 'error'));
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#C9A227] text-[#171512] text-xs font-semibold"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{t(language, 'مزامنة جميع المنتجات لكل الفروع', 'Sync All to All Branches')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Branch Selector Tabs */}
      <div className="flex flex-wrap gap-2">
        {branches.map((br) => (
          <button
            key={br.id}
            type="button"
            onClick={() => setSelectedBranchId(br.id)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold border transition-colors ${
              currentBranchId === br.id
                ? 'bg-[#171512] text-white border-[#171512]'
                : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-800 hover:border-[#C9A227]'
            }`}
          >
            {br.name}
          </button>
        ))}
      </div>

      {/* Products Matrix for Selected Branch */}
      <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-stone-200 dark:border-stone-800 text-xs text-stone-500">
              <th className="py-3 px-4 text-start">{t(language, 'المنتج', 'Product')}</th>
              <th className="py-3 px-4 text-start">{t(language, 'السعر الأساسي', 'Base Price')}</th>
              <th className="py-3 px-4 text-start">{t(language, 'سعر خاص بالفرع', 'Branch Custom Price')}</th>
              <th className="py-3 px-4 text-start">{t(language, 'التوفر بهذا الفرع', 'Branch Availability')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
            {products.map((prod) => {
              const override = db.branchOverrides.find(
                (o) => o.orgId === org.id && o.branchId === currentBranchId && o.productId === prod.id
              );
              const isAvail = override ? override.isAvailable : prod.isAvailable;
              const savedPriceValue = override?.customPrice !== null && override?.customPrice !== undefined ? String(override.customPrice) : '';
              const draftKey = `${currentBranchId}:${prod.id}`;
              const customPriceValue = priceDrafts[draftKey] ?? savedPriceValue;
              const commitPriceDraft = () => {
                const draft = priceDrafts[draftKey];
                if (draft === undefined || draft === savedPriceValue) {
                  if (draft !== undefined) {
                    setPriceDrafts((prev) => {
                      const next = { ...prev };
                      delete next[draftKey];
                      return next;
                    });
                  }
                  return;
                }
                const parsed = draft.trim() === '' ? null : Number(draft);
                if (parsed !== null && (!Number.isFinite(parsed) || parsed < 0)) {
                  showToast(t(language, 'سعر الفرع يجب أن يكون رقماً غير سالب.', 'Branch price must be a non-negative number.'), 'error');
                  setPriceDrafts((prev) => {
                    const next = { ...prev };
                    delete next[draftKey];
                    return next;
                  });
                  return;
                }
                void upsertBranchOverride(org.id, currentBranchId, prod.id, {
                  isAvailable: isAvail,
                  customPrice: parsed,
                })
                  .then(() => {
                    setPriceDrafts((prev) => {
                      const next = { ...prev };
                      delete next[draftKey];
                      return next;
                    });
                  })
                  .catch((err) => {
                    // Revert the draft to the last saved value on failure.
                    setPriceDrafts((prev) => {
                      const next = { ...prev };
                      delete next[draftKey];
                      return next;
                    });
                    showToast(err instanceof Error ? err.message : 'Error', 'error');
                  });
              };

              return (
                <tr key={prod.id}>
                  <td className="py-3 px-4 font-semibold">{prod.name}</td>
                  <td className="py-3 px-4 font-mono-num">
                    {formatCurrency(prod.basePrice, org.currency, language)}
                  </td>
                  <td className="py-3 px-4">
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      placeholder={t(language, 'الافتراضي', 'Default')}
                      value={customPriceValue}
                      onChange={(e) =>
                        setPriceDrafts((prev) => ({ ...prev, [draftKey]: e.target.value }))
                      }
                      onBlur={commitPriceDraft}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          (e.target as HTMLInputElement).blur();
                        }
                      }}
                      className="w-32 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2.5 py-1.5 text-xs font-mono-num"
                    />
                  </td>
                  <td className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => {
                        void upsertBranchOverride(org.id, currentBranchId, prod.id, {
                          isAvailable: !isAvail,
                          customPrice: override?.customPrice ?? null,
                        }).catch((err) =>
                          showToast(err instanceof Error ? err.message : 'Error', 'error')
                        );
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        isAvail
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                          : 'bg-rose-500/15 text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {isAvail ? t(language, 'متاح بالفرع', 'Available') : t(language, 'موقوف بالفرع', 'Unavailable')}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
