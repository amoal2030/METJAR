import React, { useState } from 'react';
import {
  FolderTree,
  History,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  Package,
  Plus,
  Tag,
  Trash2,
  Upload,
} from 'lucide-react';
import { useTheme } from '../../../contexts/ThemeContext';
import { usePlatform } from '../../../contexts/PlatformContext';
import { useToast } from '../../../contexts/ToastContext';
import { EmptyState } from '../../../components/common/EmptyState';
import { Modal } from '../../../components/common/Modal';
import {
  Banner,
  BannerTargetType,
  Category,
  Offer,
  OfferDiscountScope,
  OfferDiscountType,
  OfferScopeType,
  Organization,
  Product,
  ProductAddonItem,
  ProductOptionChoice,
} from '../../../types/metjar';
import { formatCurrency, formatDateTime, t } from '../../../utils/i18n';
import { generateId } from '../../../services/storageService';
import { MenuPdfImport } from './MenuPdfImport';
import { AutoProductImagesModal } from '../../../components/org/AutoProductImagesModal';
import { compressImageFile } from '../../../utils/imageCompression';
import {
  ConfirmDeleteModal,
  PendingDelete,
} from '../../../components/common/ConfirmDeleteModal';
import {
  catalogTerms,
  productBarcode,
  resolveBusinessType,
  stripBarcodeMarker,
  withBarcodeMarker,
} from '../../../services/businessTypes';
import { activeProductCount, orgLimits, orgPlanId, planUpgradeRequestUrl } from '../../../services/planLimits';
import { SUBSCRIPTION_PLANS } from '../../../services/firestoreDataService';
import {
  groupAddonGroups,
  groupOptionGroups,
  productAvailableBranchIds,
  productScopeFromAvailability,
  productScopeLabelAr,
  type ProductBranchScope,
} from '../../../services/productBranchScope';
import {
  doctorSpecialty,
  stripSpecialtyMarker,
  withSpecialtyMarker,
  doctorExtra,
  withDoctorExtras,
} from '../../../services/doctorCatalog';
import {
  ALLERGENS, allergenLabel, isFoodBusiness, productAllergens,
  stripAllergenMarker, withAllergenMarker,
} from '../../../services/restaurantPlan';
import {
  SALE_UNITS, productCost, productLowThreshold, productStock, productTaxPercent,
  productUnit, stripGroceryMarkers, withCostTaxMarkers, withStockMarkers,
  withUnitMarker, type SaleUnit,
} from '../../../services/groceryPos';

export const CategoriesSection: React.FC<{ org: Organization }> = ({ org }) => {
  const { language } = useTheme();
  const { db, saveCategory, deleteCategory } = usePlatform();
  // Hospital: categories ARE the departments (محمد 2026-12-26).
  const profile = resolveBusinessType(org.businessType);
  const terms = catalogTerms(profile);
  const isHospital = profile.appointments;
  const { showToast } = useToast();
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);

  const categories = db.categories.filter((c) => c.orgId === org.id);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [sortOrder, setSortOrder] = useState('1');
  const [isVisible, setIsVisible] = useState(true);

  const openModal = (cat?: Category) => {
    setEditing(cat ?? null);
    setName(cat?.name ?? '');
    setDescription(cat?.description ?? '');
    setSortOrder(String(cat?.sortOrder ?? categories.length + 1));
    setIsVisible(cat?.isVisible ?? true);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saveCategory(org.id, {
        id: editing?.id,
        name,
        description,
        sortOrder: Number(sortOrder) || 1,
        isVisible,
      });
      showToast(t(language, isHospital ? 'تم حفظ القسم.' : 'تم حفظ التصنيف.', isHospital ? 'Department saved.' : 'Category saved.'), 'success');
      setModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{t(language, terms.categoriesAr, terms.categoriesEn)}</h2>
          <p className="text-xs text-stone-500">
            {isHospital ? t(language, 'أقسام مستشفاك (مثل: الباطنية، الأطفال، الأسنان) ويرتبط كل طبيب بقسمه.', 'Your hospital departments (e.g. internal medicine, pediatrics, dental); each doctor belongs to a department.') : t(language, 'جمّع منتجاتك في مجموعات (مثل: مشروبات، حلويات) ليسهل على العميل تصفحها.', 'Group your products (e.g. drinks, desserts) so customers can browse easily.')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => openModal()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C9A227] text-[#171512] text-sm font-semibold"
        >
          <Plus className="w-4 h-4" />
          <span>{t(language, `إضافة ${terms.categoryAr}`, `Add ${terms.categoryEn}`)}</span>
        </button>
      </div>

      {categories.length === 0 ? (
        <EmptyState
          icon={FolderTree}
          title={t(language, isHospital ? 'لا أقسام بعد' : 'لا توجد تصنيفات بعد', isHospital ? 'No departments yet' : 'No categories yet')}
          description={isHospital ? t(language, 'أضف أول قسم مثل الباطنية، ثم أضف أطباءه من قسم الأطباء.', 'Add your first department, then add its doctors from Doctors.') : t(language, 'ستظهر تصنيفاتك هنا بعد إضافتها. ابدأ بأول تصنيف لتنظيم منتجاتك.', 'Your categories will appear here once you add them. Start with your first one to organize your products.')}
          actionLabel={t(language, `إضافة ${terms.categoryAr}`, `Add ${terms.categoryEn}`)}
          onAction={() => openModal()}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {categories.map((cat) => (
            <div key={cat.id} className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-bold">{cat.name}</h3>
                <span className={`text-xs font-semibold ${cat.isVisible ? 'text-emerald-600' : 'text-stone-400'}`}>
                  {cat.isVisible ? t(language, 'ظاهر', 'Visible') : t(language, 'مخفي', 'Hidden')}
                </span>
              </div>
              <p className="text-xs text-stone-500">{cat.description || '-'}</p>
              {isHospital && (
                <p className="text-xs font-bold text-[#8A6508] dark:text-[#C9A227]">
                  {db.products.filter((pr) => pr.orgId === org.id && pr.categoryId === cat.id).length}{' '}
                  {t(language, 'طبيب في هذا القسم', 'doctors in this department')}
                </p>
              )}
              <div className="pt-2 flex items-center justify-between border-t border-stone-100 dark:border-stone-800 text-xs">
                <span className="text-stone-400 tabular-nums">#{cat.sortOrder}</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openModal(cat)}
                    className="px-2.5 py-1 rounded border border-stone-200 dark:border-stone-700 font-semibold"
                  >
                    {t(language, 'تعديل', 'Edit')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPendingDelete({
                        title: cat.name,
                        description: isHospital
                          ? t(language, 'سيُحذف القسم نهائياً. أطباؤه لن يُحذفوا لكنهم سيبقون دون قسم حتى تنقلهم لقسم آخر.', 'The department will be permanently deleted. Its doctors stay, without a department, until you move them.')
                          : t(language, 'سيُحذف التصنيف نهائياً. منتجاته لن تُحذف لكنها ستبقى دون تصنيف حتى تنقلها لتصنيف آخر.', 'The category will be permanently deleted. Its products are not deleted but stay uncategorized until you move them.'),
                        run: () => deleteCategory(org.id, cat.id),
                        onDone: () =>
                          showToast(t(language, isHospital ? 'تم حذف القسم.' : 'تم حذف التصنيف.', isHospital ? 'Department deleted.' : 'Category deleted.'), 'info'),
                      })
                    }
                    className="p-1 text-rose-500"
                    aria-label="Delete category"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? t(language, `تعديل ال${terms.categoryAr}`, `Edit ${terms.categoryEn}`) : t(language, `إضافة ${terms.categoryAr}`, `Add ${terms.categoryEn}`)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">{t(language, isHospital ? 'اسم القسم *' : 'اسم التصنيف *', isHospital ? 'Department Name *' : 'Category Name *')}</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">{t(language, 'الوصف', 'Description')}</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">{t(language, 'الترتيب', 'Sort Order')}</label>
              <input
                type="number"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm font-mono-num"
              />
            </div>
            <label className="flex items-center gap-2 text-sm pt-5 cursor-pointer">
              <input type="checkbox" checked={isVisible} onChange={(e) => setIsVisible(e.target.checked)} />
              <span>{t(language, isHospital ? 'ظاهر في الموقع' : 'ظاهر في المتجر', isHospital ? 'Visible on site' : 'Visible in Store')}</span>
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-sm">
              {t(language, 'إلغاء', 'Cancel')}
            </button>
            <button type="submit" className="px-5 py-2 rounded-lg bg-[#C9A227] text-[#171512] text-sm font-semibold">
              {t(language, 'حفظ', 'Save')}
            </button>
          </div>
        </form>
      </Modal>
      <ConfirmDeleteModal
        pending={pendingDelete}
        onClose={() => setPendingDelete(null)}
        onError={(msg) => showToast(msg, 'error')}
      />
    </div>
  );
};

export const OptionsAddonsSection: React.FC<{ org: Organization }> = ({ org }) => {
  const { language } = useTheme();
  const { db, saveOptionGroup, deleteOptionGroup, saveAddonGroup, deleteAddonGroup } = usePlatform();
  const { showToast } = useToast();
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);

  const optionGroups = db.optionGroups.filter((g) => g.orgId === org.id);
  const addonGroups = db.addonGroups.filter((g) => g.orgId === org.id);

  // Option group builder state
  const [optName, setOptName] = useState('');
  const [optRequired, setOptRequired] = useState(true);
  const [optMinSelect, setOptMinSelect] = useState('1');
  const [optMaxSelect, setOptMaxSelect] = useState('1');
  const [optChoices, setOptChoices] = useState<ProductOptionChoice[]>([
    { id: generateId('ch'), label: '', priceDelta: 0 },
  ]);

  // Addon group builder state
  const [addName, setAddName] = useState('');
  const [addMinSelect, setAddMinSelect] = useState('0');
  const [addMaxSelect, setAddMaxSelect] = useState('3');
  const [addItems, setAddItems] = useState<ProductAddonItem[]>([
    { id: generateId('ad'), label: '', price: 0 },
  ]);

  const handleSaveOptionGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    const validChoices = optChoices.filter((c) => c.label.trim());
    if (!optName.trim() || validChoices.length === 0) {
      showToast(t(language, 'أدخل اسم المجموعة وخياراً واحداً على الأقل.', 'Enter group name and at least one choice.'), 'error');
      return;
    }
    const minSelect = Number(optMinSelect);
    const maxSelect = Number(optMaxSelect);
    if (
      !Number.isInteger(minSelect) || !Number.isInteger(maxSelect) ||
      minSelect < 0 || minSelect > 50 || maxSelect < 0 || maxSelect > 50 ||
      (maxSelect > 0 && minSelect > maxSelect) || minSelect > validChoices.length
    ) {
      showToast(
        t(language, 'حدود الاختيار غير صالحة: الأدنى لا يتجاوز الأقصى ولا عدد الخيارات، و0 في الأقصى يعني بلا حد.', 'Invalid selection bounds: min must not exceed max or the choice count; max 0 means unlimited.'),
        'error'
      );
      return;
    }
    try {
      await saveOptionGroup(org.id, {
        name: optName,
        required: minSelect > 0,
        minSelect,
        maxSelect,
        choices: validChoices,
      });
      setOptName('');
      setOptChoices([{ id: generateId('ch'), label: '', priceDelta: 0 }]);
      showToast(t(language, 'تم حفظ مجموعة الخيارات.', 'Option group saved.'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error', 'error');
    }
  };

  const handleSaveAddonGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    const validItems = addItems.filter((i) => i.label.trim());
    if (!addName.trim() || validItems.length === 0) {
      showToast(t(language, 'أدخل اسم مجموعة الإضافات وإضافة واحدة على الأقل.', 'Enter addon group name and at least one item.'), 'error');
      return;
    }
    const minSelect = Number(addMinSelect);
    const maxSelect = Number(addMaxSelect);
    if (
      !Number.isInteger(minSelect) || !Number.isInteger(maxSelect) ||
      minSelect < 0 || minSelect > 50 || maxSelect < 0 || maxSelect > 50 ||
      (maxSelect > 0 && minSelect > maxSelect) || minSelect > validItems.length
    ) {
      showToast(
        t(language, 'حدود الاختيار غير صالحة: الأدنى لا يتجاوز الأقصى ولا عدد الإضافات، و0 في الأقصى يعني بلا حد.', 'Invalid selection bounds: min must not exceed max or the item count; max 0 means unlimited.'),
        'error'
      );
      return;
    }
    try {
      await saveAddonGroup(org.id, { name: addName, minSelect, maxSelect, items: validItems });
      setAddName('');
      setAddItems([{ id: generateId('ad'), label: '', price: 0 }]);
      showToast(t(language, 'تم حفظ مجموعة الإضافات.', 'Addon group saved.'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error', 'error');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Option Groups (Sizes / Variants) */}
      <div className="space-y-4">
        <form onSubmit={handleSaveOptionGroup} className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold">{t(language, 'الخيارات', 'Options')}</h2>
            <p className="text-xs text-stone-500 mt-0.5">
              {t(language, 'اختيارات يختار منها العميل عند الطلب، مثل الحجم: صغير أو كبير.', 'Choices the customer picks when ordering, like size: small or large.')}
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              placeholder={t(language, 'اسم المجموعة (مثلاً: الحجم)', 'Group Name (e.g. Size)')}
              value={optName}
              onChange={(e) => setOptName(e.target.value)}
              className="rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
            />
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={optRequired}
                onChange={(e) => {
                  setOptRequired(e.target.checked);
                  setOptMinSelect(e.target.checked ? '1' : '0');
                }}
              />
              <span>{t(language, 'اختيار إجباري للعميل', 'Required choice')}</span>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">{t(language, 'أدنى عدد للاختيار', 'Min Select')}</label>
              <input
                type="number"
                min="0"
                max="50"
                value={optMinSelect}
                onChange={(e) => {
                  setOptMinSelect(e.target.value);
                  setOptRequired(Number(e.target.value) > 0);
                }}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{t(language, 'أقصى عدد للاختيار (0 = بلا حد)', 'Max Select (0 = unlimited)')}</label>
              <input
                type="number"
                min="0"
                max="50"
                value={optMaxSelect}
                onChange={(e) => setOptMaxSelect(e.target.value)}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm font-mono-num"
              />
            </div>
          </div>
          <div className="space-y-2">
            {optChoices.map((ch, idx) => (
              <div key={ch.id} className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder={t(language, 'الاختيار (مثل: كبير)', 'Choice label')}
                  value={ch.label}
                  onChange={(e) => {
                    const next = [...optChoices];
                    next[idx] = { ...ch, label: e.target.value };
                    setOptChoices(next);
                  }}
                  className="flex-1 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-1.5 text-xs"
                />
                <input
                  type="number"
                  step="0.5"
                  placeholder={t(language, 'فرق السعر', 'Price +/-')}
                  value={ch.priceDelta}
                  onChange={(e) => {
                    const next = [...optChoices];
                    next[idx] = { ...ch, priceDelta: Number(e.target.value) || 0 };
                    setOptChoices(next);
                  }}
                  className="w-24 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2.5 py-1.5 text-xs font-mono-num"
                />
              </div>
            ))}
            <button
              type="button"
              onClick={() => setOptChoices([...optChoices, { id: generateId('ch'), label: '', priceDelta: 0 }])}
              className="text-xs font-semibold text-[#8A6508] dark:text-[#C9A227] hover:underline"
            >
              {t(language, '+ إضافة خيار فرعي', '+ Add choice')}
            </button>
          </div>
          <button type="submit" className="px-4 py-2 rounded-lg bg-[#C9A227] text-[#171512] text-xs font-semibold">
            {t(language, 'حفظ مجموعة الخيارات', 'Save Option Group')}
          </button>
        </form>

        {optionGroups.length === 0 ? (
          <EmptyState
            icon={Layers}
            title={t(language, 'لا توجد خيارات بعد', 'No options yet')}
            description={t(language, 'ستظهر مجموعات الخيارات التي تنشئها هنا، لتختار منها عند إضافة منتج. املأ النموذج بالأعلى ثم اضغط «حفظ».', 'Option groups you create will appear here, ready to attach to a product. Fill in the form above and press Save.')}
          />
        ) : (
        <div className="space-y-2">
          {optionGroups.map((g) => (
            <div key={g.id} className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 flex items-start justify-between gap-3">
              <div>
                <div className="font-bold text-sm">
                  {g.name} · <span className="text-xs font-normal text-stone-500">{g.required ? t(language, 'إجباري', 'Required') : t(language, 'اختياري', 'Optional')} · {t(language, `اختيار ${g.minSelect}–${g.maxSelect > 0 ? g.maxSelect : '∞'}`, `Select ${g.minSelect}–${g.maxSelect > 0 ? g.maxSelect : '∞'}`)}</span>
                </div>
                <div className="text-xs text-stone-500 mt-1">
                  {g.choices.map((c) => `${c.label} (+${c.priceDelta})`).join(' · ')}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setPendingDelete({
                    title: g.name,
                    description: t(
                      language,
                      'ستُحذف مجموعة الخيارات نهائياً وتُزال من كل منتج مرتبط بها.',
                      'The option group will be permanently deleted and removed from every linked product.'
                    ),
                    run: () => deleteOptionGroup(org.id, g.id),
                    onDone: () =>
                      showToast(t(language, 'تم حذف مجموعة الخيارات.', 'Option group deleted.'), 'success'),
                  })
                }
                className="text-rose-500 p-1"
                aria-label="Delete option group"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
        )}
      </div>

      {/* Addon Groups */}
      <div className="space-y-4">
        <form onSubmit={handleSaveAddonGroup} className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold">{t(language, 'الإضافات', 'Add-ons')}</h2>
            <p className="text-xs text-stone-500 mt-0.5">
              {t(language, 'أشياء إضافية يستطيع العميل إضافتها لطلبه، مثل جبن إضافي بسعر محدد.', 'Extras the customer can add to their order, like extra cheese for a set price.')}
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              placeholder={t(language, 'اسم المجموعة (مثلاً: إضافات)', 'Group Name')}
              value={addName}
              onChange={(e) => setAddName(e.target.value)}
              className="rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">{t(language, 'أدنى عدد للاختيار', 'Min Select')}</label>
                <input
                  type="number"
                  min="0"
                  max="50"
                  value={addMinSelect}
                  onChange={(e) => setAddMinSelect(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{t(language, 'أقصى عدد (0 = بلا حد)', 'Max Select (0 = unlimited)')}</label>
                <input
                  type="number"
                  min="0"
                  max="50"
                  value={addMaxSelect}
                  onChange={(e) => setAddMaxSelect(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm font-mono-num"
                />
              </div>
            </div>
          </div>
          <div className="space-y-2">
            {addItems.map((it, idx) => (
              <div key={it.id} className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder={t(language, 'اسم الإضافة', 'Addon label')}
                  value={it.label}
                  onChange={(e) => {
                    const next = [...addItems];
                    next[idx] = { ...it, label: e.target.value };
                    setAddItems(next);
                  }}
                  className="flex-1 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-1.5 text-xs"
                />
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  placeholder={t(language, 'السعر الإضافي', 'Extra price')}
                  value={it.price}
                  onChange={(e) => {
                    const next = [...addItems];
                    next[idx] = { ...it, price: Number(e.target.value) || 0 };
                    setAddItems(next);
                  }}
                  className="w-24 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2.5 py-1.5 text-xs font-mono-num"
                />
              </div>
            ))}
            <button
              type="button"
              onClick={() => setAddItems([...addItems, { id: generateId('ad'), label: '', price: 0 }])}
              className="text-xs font-semibold text-[#8A6508] dark:text-[#C9A227] hover:underline"
            >
              {t(language, '+ إضافة عنصر جديد', '+ Add item')}
            </button>
          </div>
          <button type="submit" className="px-4 py-2 rounded-lg bg-[#C9A227] text-[#171512] text-xs font-bold">
            {t(language, 'حفظ مجموعة الإضافات', 'Save Addon Group')}
          </button>
        </form>

        {addonGroups.length === 0 ? (
          <EmptyState
            icon={Plus}
            title={t(language, 'لا توجد إضافات بعد', 'No add-ons yet')}
            description={t(language, 'ستظهر مجموعات الإضافات التي تنشئها هنا، لتختار منها عند إضافة منتج. املأ النموذج بالأعلى ثم اضغط «حفظ».', 'Add-on groups you create will appear here, ready to attach to a product. Fill in the form above and press Save.')}
          />
        ) : (
        <div className="space-y-2">
          {addonGroups.map((g) => (
            <div key={g.id} className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 flex items-start justify-between gap-3">
              <div>
                <div className="font-bold text-sm">
                  {g.name} · <span className="text-xs font-normal text-stone-500">{t(language, `اختيار ${g.minSelect}–${g.maxSelect > 0 ? g.maxSelect : '∞'}`, `Select ${g.minSelect}–${g.maxSelect > 0 ? g.maxSelect : '∞'}`)}</span>
                </div>
                <div className="text-xs text-stone-500 mt-1">
                  {g.items.map((i) => `${i.label} (+${i.price})`).join(' · ')}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setPendingDelete({
                    title: g.name,
                    description: t(
                      language,
                      'ستُحذف مجموعة الإضافات نهائياً وتُزال من كل منتج مرتبط بها.',
                      'The add-on group will be permanently deleted and removed from every linked product.'
                    ),
                    run: () => deleteAddonGroup(org.id, g.id),
                    onDone: () =>
                      showToast(t(language, 'تم حذف مجموعة الإضافات.', 'Addon group deleted.'), 'success'),
                  })
                }
                className="text-rose-500 p-1"
                aria-label="Delete addon group"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
        )}
      </div>
      <ConfirmDeleteModal
        pending={pendingDelete}
        onClose={() => setPendingDelete(null)}
        onError={(msg) => showToast(msg, 'error')}
      />
    </div>
  );
};

export const ProductsSection: React.FC<{ org: Organization }> = ({ org }) => {
  const { language } = useTheme();
  const { db, session, hasPermission, saveProduct, saveProductImage, deleteProduct, deleteAllProducts } = usePlatform();
  const { showToast } = useToast();
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const [deletingAll, setDeletingAll] = useState(false);
  const [autoImagesOpen, setAutoImagesOpen] = useState(false);
  // products.view is read-only: no add/edit/delete/import affordances
  // for an employee who cannot actually perform them.
  const canManage =
    session?.role === 'organization_manager' || hasPermission('products.manage');

  // Activity shape: barcode only for grocery/pharmacy, catalog wording
  // per type (buffet menu vs grocery products vs doctors...).
  const profile = resolveBusinessType(org.businessType);
  const terms = catalogTerms(profile);
  // Hospital: products ARE the doctors, categories ARE departments.
  const isHospital = profile.appointments;
  const [doctorSearch, setDoctorSearch] = useState('');
  const allProducts = db.products.filter((p) => p.orgId === org.id);
  const products = isHospital && doctorSearch.trim()
    ? allProducts.filter((p) => {
        const dept = db.categories.find((c) => c.id === p.categoryId)?.name ?? '';
        return `${p.name} ${doctorSpecialty(p.description)} ${dept}`.toLowerCase()
          .includes(doctorSearch.trim().toLowerCase());
      })
    : allProducts;
  const categories = db.categories.filter((c) => c.orgId === org.id);
  const optionGroups = db.optionGroups.filter((g) => g.orgId === org.id);
  const addonGroups = db.addonGroups.filter((g) => g.orgId === org.id);
  const branches = db.branches.filter((b) => b.orgId === org.id);
  const [branchScope, setBranchScope] = useState<ProductBranchScope>('all');
  const [optionSearch, setOptionSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [barcode, setBarcode] = useState('');
  const [allergens, setAllergens] = useState<string[]>([]);
  const [saleUnit, setSaleUnit] = useState<SaleUnit | ''>('');
  const [stockQty, setStockQty] = useState('');
  const [lowQty, setLowQty] = useState('5');
  const [costPrice, setCostPrice] = useState('');
  const [productTax, setProductTax] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [doctorQual, setDoctorQual] = useState('');
  const [doctorExp, setDoctorExp] = useState('');
  const [doctorHours, setDoctorHours] = useState('');
  const [doctorLang, setDoctorLang] = useState('');
  const [basePrice, setBasePrice] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [isAvailable, setIsAvailable] = useState(true);
  const [isVisibleInStore, setIsVisibleInStore] = useState(true);
  const [selectedOptions, setSelectedOptions] = useState<string[]>([]);
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);

  const openModal = (prod?: Product) => {
    setEditing(prod ?? null);
    setName(prod?.name ?? '');
    // The barcode marker never shows in the description field.
    setDescription(isHospital ? stripSpecialtyMarker(prod?.description) : stripGroceryMarkers(stripAllergenMarker(stripBarcodeMarker(prod?.description))));
    setSpecialty(doctorSpecialty(prod?.description));
    setDoctorQual(doctorExtra(prod?.description, 'qualifications'));
    setDoctorExp(doctorExtra(prod?.description, 'experienceYears'));
    setDoctorHours(doctorExtra(prod?.description, 'clinicHours'));
    setDoctorLang(doctorExtra(prod?.description, 'languages'));
    setBarcode(productBarcode(prod?.description));
    setAllergens(productAllergens(prod?.description));
    setSaleUnit(productUnit(prod?.description));
    setStockQty(productStock(prod?.description) === null ? '' : String(productStock(prod?.description)));
    setLowQty(String(productLowThreshold(prod?.description)));
    setCostPrice(productCost(prod?.description) === null ? '' : String(productCost(prod?.description)));
    setProductTax(productTaxPercent(prod?.description) === null ? '' : String(productTaxPercent(prod?.description)));
    setBasePrice(prod ? String(prod.basePrice) : '');
    setCategoryId(prod?.categoryId ?? categories[0]?.id ?? '');
    setImageDataUrl(prod?.imageDataUrl ?? null);
    setIsAvailable(prod?.isAvailable ?? true);
    setIsVisibleInStore(prod?.isVisibleInStore ?? true);
    setSelectedOptions(prod?.optionGroupIds ?? []);
    setSelectedAddons(prod?.addonGroupIds ?? []);
    setOptionSearch('');
    setBranchScope(prod
      ? productScopeFromAvailability(
          productAvailableBranchIds({ product: prod, branches, overrides: db.branchOverrides }),
          branches)
      : 'all');
    setModalOpen(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      // Downscale/compress to fit the 500k-char Firestore image cap.
      setImageDataUrl(await compressImageFile(file, 'product'));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error', 'error');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saveProduct(org.id, {
        id: editing?.id,
        name,
        // Barcode rides in the description marker within current rules.
        // Types without a barcode field keep any existing marker intact.
        description: isHospital
          ? withDoctorExtras(withSpecialtyMarker(description, specialty), {
              qualifications: doctorQual, experienceYears: doctorExp,
              clinicHours: doctorHours, languages: doctorLang,
            })
          : withCostTaxMarkers(
              withStockMarkers(
                withUnitMarker(
                  profile.barcode
                    ? withBarcodeMarker(withAllergenMarker(description, allergens), barcode)
                    : withBarcodeMarker(
                        withAllergenMarker(description, isFoodBusiness(profile.id) ? allergens : productAllergens(editing?.description)),
                        productBarcode(editing?.description)),
                  saleUnit),
                stockQty.trim() === '' ? null : Math.max(0, Number(stockQty) || 0),
                lowQty.trim() === '' ? null : Math.max(0, Number(lowQty) || 0)),
              costPrice.trim() === '' ? null : Math.max(0, Number(costPrice) || 0),
              productTax.trim() === '' ? null : Math.min(100, Math.max(0, Number(productTax) || 0))),
        imageDataUrl,
        basePrice: isHospital ? 0 : Number(basePrice) || 0,
        categoryId,
        isAvailable,
        isVisibleInStore,
        optionGroupIds: selectedOptions,
        addonGroupIds: selectedAddons,
        branchScope,
      });
      showToast(t(language, isHospital ? 'تم حفظ الطبيب بنجاح.' : 'تم حفظ المنتج بنجاح.', isHospital ? 'Doctor saved.' : 'Product saved.'), 'success');
      setModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{t(language, isHospital ? terms.itemsAr : profile.catalogAr, isHospital ? terms.itemsEn : profile.catalogEn)}</h2>
          <p className="text-xs text-stone-500">
            {isHospital ? t(language, 'أطباء مستشفاك: أضف الطبيب بتخصصه وقسمه ونبذته وصورته، ويظهر في موقعك للحجز.', 'Your hospital doctors: add each doctor with specialty, department, bio and photo; they appear on your site for booking.') : t(language, 'كل ما تبيعه في متجرك: أضفه هنا مع سعره وصورته وتصنيفه.', 'Everything you sell in your store: add it here with its price, photo, and category.')}
          </p>
        </div>
        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            {!isHospital && products.length > 0 && (
              <button
                type="button"
                disabled={deletingAll}
                onClick={() =>
                  setPendingDelete({
                    title: t(
                      language,
                      `كل المنتجات (${products.length})`,
                      `all products (${products.length})`
                    ),
                    description:
                      session?.role === 'organization_manager'
                        ? t(
                            language,
                            `سيُحذف نهائياً كل منتجات مؤسستك وعددها ${products.length} منتجاً، مع أسعارها الخاصة بالفروع وإزالتها من العروض المرتبطة بها. الحذف نهائي ولا يمكن التراجع عنه. التصنيفات والخيارات والإضافات والطلبات السابقة لن تتأثر.`,
                            `All ${products.length} products of your organization will be permanently deleted, with their branch prices, and removed from linked offers. This cannot be undone. Categories, options, add-ons, and past orders are unaffected.`
                          )
                        : t(
                            language,
                            `سيُحذف نهائياً كل منتجات مؤسستك وعددها ${products.length} منتجاً. الحذف نهائي ولا يمكن التراجع عنه. التصنيفات والخيارات والإضافات والطلبات السابقة لن تتأثر.`,
                            `All ${products.length} products of your organization will be permanently deleted. This cannot be undone. Categories, options, add-ons, and past orders are unaffected.`
                          ),
                    confirmLabel: t(language, 'نعم، احذف الكل نهائياً', 'Yes, delete all permanently'),
                    busyLabel: t(language, 'جاري حذف كل المنتجات...', 'Deleting all products...'),
                    run: async () => {
                      setDeletingAll(true);
                      try {
                        await deleteAllProducts(org.id);
                      } finally {
                        setDeletingAll(false);
                      }
                    },
                    onDone: () =>
                      showToast(
                        t(language, 'تم حذف كل المنتجات.', 'All products deleted.'),
                        'success'
                      ),
                  })
                }
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-sm font-semibold disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                <span>
                  {deletingAll
                    ? t(language, 'جاري حذف كل المنتجات...', 'Deleting all products...')
                    : t(
                        language,
                        `حذف كل المنتجات (${products.length})`,
                        `Delete all products (${products.length})`
                      )}
                </span>
              </button>
            )}
            {!isHospital && products.length > 0 && (
              <button
                type="button"
                onClick={() => setAutoImagesOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#C9A227] text-[#8A6508] dark:text-[#C9A227] text-sm font-semibold"
              >
                <ImagePlus className="w-4 h-4" />
                <span>{t(language, 'إضافة صور للمنتجات تلقائياً', 'Add product photos automatically')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => openModal()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C9A227] text-[#171512] text-sm font-semibold"
            >
              <Plus className="w-4 h-4" />
              <span>{t(language, `إضافة ${profile.itemAr}`, `Add ${profile.itemEn}`)}</span>
            </button>
          </div>
        )}
      </div>

      {(() => {
        const limit = orgLimits(org).products;
        const active = activeProductCount(db.products, org.id);
        const plan = SUBSCRIPTION_PLANS.find((pl) => pl.id === orgPlanId(org));
        const atLimit = limit !== null && active >= limit;
        return (
          <div className={`rounded-xl border p-4 text-sm ${atLimit ? 'border-rose-300 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/30' : 'border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900'}`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>
                {t(language, `باقتك: ${plan?.nameAr ?? ''} · ${isHospital ? 'الأطباء النشطون' : 'المنتجات النشطة'} ${active}${limit !== null ? ` من ${limit}` : ' (بالاتفاق)'}`, `Plan: ${plan?.nameEn ?? ''} · Active ${isHospital ? 'doctors' : 'products'} ${active}${limit !== null ? ` of ${limit}` : ' (by agreement)'}`)}
                {atLimit && t(language, isHospital ? ' — بلغت الحد، إضافة طبيب نشط جديد متوقفة حتى الترقية أو إخفاء طبيب.' : ' — بلغت الحد، إضافة/تفعيل منتج نشط جديد متوقف حتى الترقية أو تعطيل منتج.', ' — limit reached; adding new active items is paused until upgrade or deactivation.')}
              </span>
              {atLimit && (
                <a href={planUpgradeRequestUrl({ orgName: org.name, currentPlanId: orgPlanId(org), activeProducts: active, limit })} target="_blank" rel="noreferrer" className="rounded-lg bg-[#C9A227] px-4 py-2 text-xs font-bold text-[#171512]">
                  {t(language, 'طلب ترقية باقة / زيادة منتجات', 'Request plan upgrade / more products')}
                </a>
              )}
            </div>
          </div>
        );
      })()}

      {canManage && !isHospital && <MenuPdfImport org={org} />}
      {isHospital && (
        <input type="search" value={doctorSearch} onChange={(e) => setDoctorSearch(e.target.value)}
          placeholder={t(language, 'ابحث عن طبيب بالاسم أو التخصص أو القسم…', 'Search a doctor by name, specialty or department…')}
          aria-label={t(language, 'بحث الأطباء', 'Search doctors')}
          className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-4 py-3 text-sm" />
      )}

      {products.length === 0 ? (
        <EmptyState
          icon={Package}
          title={t(language, isHospital ? (doctorSearch ? 'لا طبيب يطابق بحثك' : 'لا أطباء بعد') : 'لا توجد منتجات بعد', isHospital ? 'No doctors yet' : 'No products yet')}
          description={isHospital ? t(language, 'أضف أول طبيب بتخصصه وقسمه، وسيظهر في موقع المستشفى ليحجز المرضى عنده.', 'Add your first doctor with specialty and department; patients will see them on the hospital site.') : t(language, 'ستظهر منتجاتك هنا، ويراها عملاؤك في المتجر. أضف أول منتج للبدء.', 'Your products will appear here and customers will see them in your store. Add your first product to get started.')}
          actionLabel={canManage ? t(language, `إضافة ${profile.itemAr}`, `Add ${profile.itemEn}`) : undefined}
          onAction={canManage ? () => openModal() : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {products.map((prod) => {
            const cat = categories.find((c) => c.id === prod.categoryId);
            return (
              <div key={prod.id} className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 overflow-hidden flex flex-col">
                {prod.imageDataUrl ? (
                  <img
                    src={prod.imageDataUrl}
                    alt={prod.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-44 object-cover bg-stone-100"
                  />
                ) : (
                  <div className="w-full h-44 bg-[#FAF7F0] dark:bg-stone-800 flex items-center justify-center text-stone-400">
                    <Package className="w-10 h-10" />
                  </div>
                )}
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-xs text-stone-500">
                      {isHospital && doctorSpecialty(prod.description)
                        ? `${doctorSpecialty(prod.description)} · `
                        : ''}
                      {cat?.name ?? t(language, isHospital ? 'بدون قسم' : 'بدون تصنيف', isHospital ? 'No department' : 'Uncategorized')} ·{' '}
                      {prod.isAvailable
                        ? t(language, isHospital ? 'متاح للحجز' : 'متوفر', isHospital ? 'Available for booking' : 'Available')
                        : t(language, isHospital ? 'غير متاح للحجز' : 'غير متوفر', isHospital ? 'Not available' : 'Unavailable')}
                    </div>
                    <h3 className="mt-1 font-bold text-base">{prod.name}</h3>
                    <p className="mt-1 text-xs text-stone-500 line-clamp-2">{isHospital ? stripSpecialtyMarker(prod.description) : stripGroceryMarkers(stripAllergenMarker(stripBarcodeMarker(prod.description)))}</p>
                    <span className="mt-1.5 me-1.5 inline-block rounded-full bg-[#C9A227]/15 text-[#8A6508] dark:text-[#C9A227] px-2 py-0.5 text-[11px] font-bold">
                      {productScopeLabelAr({ product: prod, branches, overrides: db.branchOverrides })}
                    </span>
                    {profile.barcode && productBarcode(prod.description) && (
                      <span className="mt-1.5 inline-block rounded-full bg-stone-100 dark:bg-stone-800 px-2 py-0.5 text-[11px] font-mono-num" dir="ltr">
                        {t(language, 'باركود', 'Barcode')}: {productBarcode(prod.description)}
                      </span>
                    )}
                    {productAllergens(prod.description).length > 0 && (
                      <span className="mt-1.5 inline-block rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 px-2 py-0.5 text-[11px] font-bold">
                        {t(language, 'يحتوي على', 'Contains')}: {productAllergens(prod.description).map((id) => allergenLabel(id, language)).join('، ')}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between pt-3 border-t border-stone-100 dark:border-stone-800">
                    {isHospital ? (
                      <span className="text-xs font-bold text-[#8A6508] dark:text-[#C9A227]">
                        {doctorSpecialty(prod.description) || cat?.name || t(language, 'طبيب', 'Doctor')}
                      </span>
                    ) : (
                      <span className="font-mono-num font-bold text-[#8A6508] dark:text-[#C9A227]">
                        {formatCurrency(prod.basePrice, org.currency, language)}
                      </span>
                    )}
                    {canManage && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openModal(prod)}
                          className="px-3 py-1 rounded border border-stone-200 dark:border-stone-700 text-xs font-semibold"
                        >
                          {t(language, 'تعديل', 'Edit')}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDelete({
                              title: prod.name,
                              description:
                                session?.role === 'organization_manager'
                                  ? t(
                                      language,
                                      isHospital ? 'سيُحذف الطبيب نهائياً من الموقع. طلبات الحجز السابقة لا تتأثر.' : 'سيُحذف المنتج نهائياً من المتجر، وتُزال أسعاره الخاصة بالفروع ويُحذف من العروض المرتبطة به. الطلبات السابقة لا تتأثر.',
                                      isHospital ? 'The doctor will be permanently removed from the site. Past bookings are unaffected.' : 'The product will be permanently deleted from the store, its branch prices removed, and it will be taken out of linked offers. Past orders are unaffected.'
                                    )
                                  : t(
                                      language,
                                      isHospital ? 'سيُحذف الطبيب نهائياً من الموقع. طلبات الحجز السابقة لا تتأثر.' : 'سيُحذف المنتج نهائياً من المتجر. الطلبات السابقة لا تتأثر.',
                                      isHospital ? 'The doctor will be permanently removed from the site. Past bookings are unaffected.' : 'The product will be permanently deleted from the store. Past orders are unaffected.'
                                    ),
                              run: () => deleteProduct(org.id, prod.id),
                              onDone: () =>
                                showToast(t(language, isHospital ? 'تم حذف الطبيب.' : 'تم حذف المنتج.', isHospital ? 'Doctor deleted.' : 'Product deleted.'), 'info'),
                            })
                          }
                          className="p-1 text-rose-500"
                          aria-label={isHospital ? "Delete doctor" : "Delete product"}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? t(language, isHospital ? 'تعديل الطبيب' : 'تعديل المنتج', isHospital ? 'Edit Doctor' : 'Edit Product') : t(language, isHospital ? 'إضافة طبيب جديد' : 'إضافة منتج جديد', isHospital ? 'Add New Doctor' : 'Add New Product')}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">{t(language, isHospital ? 'اسم الطبيب *' : 'اسم المنتج *', isHospital ? 'Doctor Name *' : 'Product Name *')}</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
              />
            </div>
            {isHospital ? (
              <div>
                <label className="block text-xs font-medium mb-1">{t(language, 'التخصص', 'Specialty')}</label>
                <input
                  type="text"
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                  placeholder={t(language, 'مثال: استشاري باطنية', 'e.g. Internal medicine consultant')}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium mb-1">{t(language, 'السعر الأساسي *', 'Base Price *')}</label>
                <input
                  type="number"
                  required
                  min="0"
                  step="0.5"
                  value={basePrice}
                  onChange={(e) => setBasePrice(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm font-mono-num"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">{t(language, isHospital ? 'القسم' : 'التصنيف', isHospital ? 'Department' : 'Category')}</label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
            >
              <option value="">{t(language, isHospital ? 'بدون قسم' : 'بدون تصنيف', 'None')}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          {isHospital && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {([
                [t(language, 'المؤهلات', 'Qualifications'), doctorQual, setDoctorQual, t(language, 'مثال: بكالوريوس طب، زمالة…', 'e.g. MBBS, fellowship…')],
                [t(language, 'سنوات الخبرة', 'Years of experience'), doctorExp, setDoctorExp, '10'],
                [t(language, 'مواعيد العيادة', 'Clinic hours'), doctorHours, setDoctorHours, t(language, 'مثال: الأحد–الخميس 9ص–5م', 'e.g. Sun–Thu 9am–5pm')],
                [t(language, 'اللغات', 'Languages'), doctorLang, setDoctorLang, t(language, 'العربية، الإنجليزية', 'Arabic, English')],
              ] as const).map(([label, value, setter, placeholder]) => (
                <div key={label}>
                  <label className="block text-xs font-medium mb-1">{label}</label>
                  <input type="text" value={value} placeholder={placeholder}
                    onChange={(e) => setter(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm" />
                </div>
              ))}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium mb-1">{t(language, isHospital ? 'نبذة عن الطبيب' : 'وصف المنتج', isHospital ? 'Doctor bio' : 'Description')}</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
            />
          </div>

          {isFoodBusiness(profile.id) && (
            <fieldset className="rounded-xl border border-amber-300/70 bg-amber-50 dark:bg-stone-950 p-3.5">
              <legend className="px-1 text-sm font-black">{t(language, 'مكونات الحساسية في هذا الطبق', 'Allergens in this dish')}</legend>
              <p className="mb-2.5 text-[11px] text-stone-500">
                {t(language, 'اختر ما يحتويه الطبق؛ تظهر شاراته للعميل ويستطيع تصفية المنيو «بدون مكسرات» مثلاً. اتركها فارغة إن لم يحتوِ شيئاً منها.',
                  'Pick what the dish contains; customers see badges and can filter the menu, e.g. “without nuts”. Leave empty if none.')}
              </p>
              <div className="flex flex-wrap gap-2">
                {ALLERGENS.map((a) => {
                  const checked = allergens.includes(a.id);
                  return (
                    <button key={a.id} type="button" aria-pressed={checked}
                      onClick={() => setAllergens(checked ? allergens.filter((x) => x !== a.id) : [...allergens, a.id])}
                      className={`rounded-full border-2 px-3.5 py-1.5 text-xs font-black ${checked ? 'border-amber-500 bg-amber-400 text-stone-900' : 'border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900'}`}>
                      {checked ? '✓ ' : ''}{language === 'ar' ? a.ar : a.en}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}

          {profile.barcode && (
            <div>
              <label className="block text-xs font-medium mb-1">{t(language, 'الباركود', 'Barcode')}</label>
              <input
                type="text"
                inputMode="numeric"
                dir="ltr"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value.replace(/[^0-9A-Za-z-]/g, '').slice(0, 32))}
                placeholder="6280000000000"
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm font-mono-num text-left"
              />
              <p className="text-[11px] text-stone-500 mt-1">
                {t(language, 'رقم الباركود المطبوع على المنتج، للبحث السريع عنه. اتركه فارغاً إن لم يوجد.', 'The barcode printed on the product, for quick lookup. Leave empty if there is none.')}
              </p>
            </div>
          )}

          {!isHospital && (
            <fieldset className="rounded-xl border border-stone-200 dark:border-stone-700 p-3.5">
              <legend className="px-1 text-sm font-black">{t(language, 'وحدة البيع والمخزون', 'Sale unit & stock')}</legend>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-medium mb-1">{t(language, 'يباع بـ', 'Sold by')}</label>
                  <select value={saleUnit} onChange={(e) => setSaleUnit(e.target.value as SaleUnit | '')}
                    className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm">
                    <option value="">{t(language, 'بدون وحدة', 'No unit')}</option>
                    {SALE_UNITS.map((u) => <option key={u.id} value={u.id}>{language === 'ar' ? u.ar : u.en}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{t(language, 'المخزون الحالي', 'Stock now')}</label>
                  <input type="text" inputMode="decimal" value={stockQty} onChange={(e) => setStockQty(e.target.value)}
                    placeholder={t(language, 'فارغ = بلا تتبع', 'Empty = untracked')}
                    className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{t(language, 'نبّهني عند', 'Alert at')}</label>
                  <input type="text" inputMode="decimal" value={lowQty} onChange={(e) => setLowQty(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm" />
                </div>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium mb-1">{t(language, 'سعر التكلفة (ر.س)', 'Cost price (SAR)')}</label>
                  <input type="text" inputMode="decimal" value={costPrice} onChange={(e) => setCostPrice(e.target.value)}
                    placeholder={t(language, 'فارغ = غير مسجل', 'Empty = not recorded')}
                    className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{t(language, 'ضريبة هذا المنتج ٪', 'This product tax %')}</label>
                  <input type="text" inputMode="decimal" value={productTax} onChange={(e) => setProductTax(e.target.value)}
                    placeholder={t(language, `فارغ = ضريبة المؤسسة ${org.taxPercent}٪`, `Empty = org tax ${org.taxPercent}%`)}
                    className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm" />
                </div>
              </div>
              {costPrice.trim() !== '' && Number(basePrice) > 0 && (
                <p className="mt-1 text-[11px] font-bold text-emerald-700">
                  {t(language,
                    `هامش الربح قبل الضريبة: ${(Number(basePrice) - (Number(costPrice) || 0)).toFixed(2)} ر.س للوحدة`,
                    `Margin before tax: ${(Number(basePrice) - (Number(costPrice) || 0)).toFixed(2)} SAR per unit`)}
                </p>
              )}
              <p className="text-[11px] text-stone-500 mt-1">
                {t(language, 'السعر أعلاه سعر الوحدة. بيع الكاشير وتأكيد الطلبات ينقصان المخزون تلقائياً، وعند نفادِه يختفي من البيع. ضريبة المنتج تُطبق في الكاشير بدل ضريبة المؤسسة (اكتب 0 لمنتج معفى).', 'The price above is per unit. Cashier sales and confirmed orders decrement stock; at zero it stops selling. Product tax applies at the cashier instead of the org tax (0 = exempt).')}
              </p>
            </fieldset>
          )}

          <div className="flex items-center gap-4">
            {imageDataUrl && (
              <img
                src={imageDataUrl}
                alt="preview"
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-lg object-cover border border-stone-200"
              />
            )}
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-semibold cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>{t(language, isHospital ? 'رفع صورة الطبيب' : 'رفع صورة المنتج', isHospital ? 'Upload Doctor Photo' : 'Upload Product Image')}</span>
              <input type="file" accept="image/*" onChange={(e) => void handleImageUpload(e)} className="hidden" />
            </label>
          </div>

          {/* Branch scope (محمد 2026-12-26): one branch or all. */}
          <fieldset className="rounded-xl border border-[#C9A227]/50 bg-[#FAF7F0] dark:bg-stone-950 p-3.5">
            <legend className="px-1 text-sm font-black">{t(language, isHospital ? 'في أي فرع يعمل هذا الطبيب؟' : 'في أي فرع يتوفر هذا المنتج؟', isHospital ? 'Which branch does this doctor work in?' : 'Which branch is this product available in?')}</legend>
            {branches.length <= 1 ? (
              <p className="text-sm text-stone-500">{branches[0]
                ? t(language, isHospital ? `فرعك الوحيد: ${branches[0].name} — سيعمل الطبيب فيه.` : `فرعك الوحيد: ${branches[0].name} — سيتوفر المنتج فيه.`, `Your only branch: ${branches[0].name}.`)
                : t(language, isHospital ? 'لا فروع بعد؛ أضف فرعاً أولاً ليظهر الطبيب للمرضى.' : 'لا فروع بعد؛ أضف فرعاً أولاً ليظهر المنتج للعميل.', 'No branches yet; add a branch first.')}</p>
            ) : (
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t(language, isHospital ? 'نطاق فرع الطبيب' : 'نطاق فرع المنتج', 'Branch scope')}>
                <button type="button" role="radio" aria-checked={branchScope === 'all'} onClick={() => setBranchScope('all')}
                  className={`px-4 py-2.5 rounded-xl border-2 text-sm font-black ${branchScope === 'all' ? 'border-[#C9A227] bg-[#C9A227] text-[#171512]' : 'border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900'}`}>
                  {t(language, 'كل الفروع', 'All branches')}
                </button>
                {branches.map((br) => (
                  <button key={br.id} type="button" role="radio" aria-checked={branchScope === br.id} onClick={() => setBranchScope(br.id)}
                    className={`px-4 py-2.5 rounded-xl border-2 text-sm font-black ${branchScope === br.id ? 'border-[#C9A227] bg-[#C9A227] text-[#171512]' : 'border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900'}`}>
                    {t(language, `فرع ${br.name} فقط`, `${br.name} only`)}
                  </button>
                ))}
              </div>
            )}
            <p className="mt-2 text-[11px] text-stone-500">{branchScope === 'all'
              ? t(language, isHospital ? 'سيظهر الطبيب لمرضى جميع الفروع.' : 'سيظهر المنتج لعملاء جميع الفروع.', 'Customers of every branch will see it.')
              : t(language, isHospital ? 'سيظهر الطبيب لمرضى هذا الفرع فقط.' : 'سيظهر المنتج لعملاء هذا الفرع فقط، ويُوقف في بقية الفروع.', 'Only this branch\u2019s customers will see it.')}</p>
          </fieldset>

          {!isHospital && optionGroups.length > 0 && (() => {
            const grouped = groupOptionGroups(optionGroups);
            const visible = grouped.filter((g) =>
              !optionSearch.trim() || `${g.name} ${g.valuesLabel}`.includes(optionSearch.trim()));
            return (
            <details open={grouped.length <= 8} className="rounded-xl border border-stone-200 dark:border-stone-800 p-3.5">
              <summary className="cursor-pointer text-sm font-black">
                {t(language, `خيارات المنتج (${grouped.length})`, `Product options (${grouped.length})`)}
                <span className="ms-2 text-[11px] font-normal text-stone-500">
                  {t(language, 'المكررة مجمعة في خيار واحد بقيمه', 'Duplicates merged into one option with its values')}
                </span>
              </summary>
              {grouped.length > 8 && (
                <input type="search" value={optionSearch} onChange={(e) => setOptionSearch(e.target.value)}
                  placeholder={t(language, 'ابحث في الخيارات... مثال: الحجم', 'Search options... e.g. size')}
                  className="mt-3 w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm" />
              )}
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                {visible.map((g) => {
                  const checked = g.ids.some((id) => selectedOptions.includes(id));
                  return (
                    <label key={g.key} className={`flex items-start gap-2 text-sm px-3 py-2.5 rounded-xl border-2 cursor-pointer ${checked ? 'border-[#C9A227] bg-[#FAF7F0] dark:bg-stone-950' : 'border-stone-200 dark:border-stone-700'}`}>
                      <input type="checkbox" className="mt-1" checked={checked}
                        onChange={(e) => setSelectedOptions(e.target.checked
                          ? [...selectedOptions.filter((id) => !g.ids.includes(id)), g.representativeId]
                          : selectedOptions.filter((id) => !g.ids.includes(id)))} />
                      <span className="min-w-0">
                        <span className="block font-bold">{g.name}</span>
                        {g.valuesLabel && <span className="block text-xs text-stone-500 break-words">{g.valuesLabel}</span>}
                      </span>
                    </label>
                  );
                })}
                {visible.length === 0 && <p className="text-sm text-stone-500">{t(language, 'لا خيار يطابق بحثك.', 'No option matches your search.')}</p>}
              </div>
            </details>
            );
          })()}

          {!isHospital && addonGroups.length > 0 && (() => {
            const grouped = groupAddonGroups(addonGroups);
            return (
            <details open={grouped.length <= 8} className="rounded-xl border border-stone-200 dark:border-stone-800 p-3.5">
              <summary className="cursor-pointer text-sm font-black">
                {t(language, `إضافات المنتج (${grouped.length})`, `Product add-ons (${grouped.length})`)}
              </summary>
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                {grouped.map((g) => {
                  const checked = g.ids.some((id) => selectedAddons.includes(id));
                  return (
                    <label key={g.key} className={`flex items-start gap-2 text-sm px-3 py-2.5 rounded-xl border-2 cursor-pointer ${checked ? 'border-[#C9A227] bg-[#FAF7F0] dark:bg-stone-950' : 'border-stone-200 dark:border-stone-700'}`}>
                      <input type="checkbox" className="mt-1" checked={checked}
                        onChange={(e) => setSelectedAddons(e.target.checked
                          ? [...selectedAddons.filter((id) => !g.ids.includes(id)), g.representativeId]
                          : selectedAddons.filter((id) => !g.ids.includes(id)))} />
                      <span className="min-w-0">
                        <span className="block font-bold">{g.name}</span>
                        {g.valuesLabel && <span className="block text-xs text-stone-500 break-words">{g.valuesLabel}</span>}
                      </span>
                    </label>
                  );
                })}
              </div>
            </details>
            );
          })()}

          <div className="flex flex-wrap gap-5 pt-1">
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={isAvailable} onChange={(e) => setIsAvailable(e.target.checked)} />
              <span>{t(language, isHospital ? 'متاح للحجز' : 'متوفر للطلب', isHospital ? 'Available for booking' : 'Available')}</span>
            </label>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={isVisibleInStore} onChange={(e) => setIsVisibleInStore(e.target.checked)} />
              <span>{t(language, isHospital ? 'ظاهر في موقع المستشفى' : 'ظاهر في واجهة المتجر', isHospital ? 'Visible on hospital site' : 'Visible in Storefront')}</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-sm">
              {t(language, 'إلغاء', 'Cancel')}
            </button>
            <button type="submit" className="px-5 py-2 rounded-lg bg-[#C9A227] text-[#171512] text-sm font-semibold">
              {t(language, isHospital ? 'حفظ الطبيب' : 'حفظ المنتج', isHospital ? 'Save Doctor' : 'Save Product')}
            </button>
          </div>
        </form>
      </Modal>
      <AutoProductImagesModal
        isOpen={autoImagesOpen}
        onClose={() => setAutoImagesOpen(false)}
        products={products}
        categories={categories}
        language={language}
        orgName={org.name}
        orgId={org.id}
        userId={session?.userId ?? ''}
        onSaveImage={async (product, imageUrl) => {
          await saveProductImage(org.id, product, imageUrl);
        }}
      />
      <ConfirmDeleteModal
        pending={pendingDelete}
        onClose={() => setPendingDelete(null)}
        onError={(msg) => showToast(msg, 'error')}
      />
    </div>
  );
};

export const OffersSection: React.FC<{ org: Organization }> = ({ org }) => {
  const { language } = useTheme();
  const { db, saveOffer, toggleOfferActive, deleteOffer } = usePlatform();
  const { showToast } = useToast();
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);

  const offers = db.offers.filter((o) => o.orgId === org.id);
  const products = db.products.filter((p) => p.orgId === org.id);
  const branches = db.branches.filter((b) => b.orgId === org.id);

  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState<OfferDiscountType>('percentage');
  const [discountScope, setDiscountScope] = useState<OfferDiscountScope>('base_only');
  const [discountValue, setDiscountValue] = useState('15');
  const [scopeType, setScopeType] = useState<OfferScopeType>('all_products');
  const [productIds, setProductIds] = useState<string[]>([]);
  const [branchIds, setBranchIds] = useState<string[]>([]);
  // Explicit scope choice; 'all' is stored as branchIds: [] (model meaning).
  const [branchScope, setBranchScope] = useState<'all' | 'specific'>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const openCreate = () => {
    setBranchScope('all');
    setBranchIds([]);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (branchScope === 'specific' && branchIds.length === 0) {
      showToast(
        t(language, 'اختر فرعاً واحداً على الأقل، أو اختر «جميع الفروع».', 'Pick at least one branch, or choose "All branches".'),
        'error'
      );
      return;
    }
    try {
      await saveOffer(org.id, {
        title,
        description,
        discountType,
        discountValue: Number(discountValue) || 0,
        discountScope,
        scopeType,
        productIds,
        branchIds: branchScope === 'all' ? [] : branchIds,
        startDate,
        endDate,
        isActive: true,
      });
      showToast(t(language, 'تم إنشاء العرض وتسجيله في السجل.', 'Offer saved and logged.'), 'success');
      setModalOpen(false);
      setTitle('');
      setDescription('');
      setDiscountScope('base_only');
      setBranchScope('all');
      setBranchIds([]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{t(language, 'العروض', 'Offers')}</h2>
          <p className="text-xs text-stone-500">
            {t(language, 'خصومات على منتجاتك تشجع العملاء على الشراء، وتُحسب تلقائياً عند الدفع.', 'Discounts on your products that encourage customers to buy, applied automatically at checkout.')}
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C9A227] text-[#171512] text-sm font-semibold"
        >
          <Plus className="w-4 h-4" />
          <span>{t(language, 'إضافة عرض', 'Create Offer')}</span>
        </button>
      </div>

      {offers.length === 0 ? (
        <EmptyState
          icon={Tag}
          title={t(language, 'لا توجد عروض بعد', 'No offers yet')}
          description={t(language, 'ستظهر عروضك هنا بعد إنشائها. جرّب خصماً على منتج أو فرع معين لزيادة مبيعاتك.', 'Your offers will appear here once created. Try a discount on a product or branch to boost sales.')}
          actionLabel={t(language, 'إضافة عرض', 'Create Offer')}
          onAction={openCreate}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {offers.map((offer: Offer) => (
            <div key={offer.id} className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold">{offer.title}</h3>
                  <p className="text-xs text-stone-500 mt-0.5">{offer.description || '-'}</p>
                </div>
                <span className={`text-xs font-semibold ${offer.isActive ? 'text-emerald-600' : 'text-stone-400'}`}>
                  {offer.isActive ? t(language, 'مفعل', 'Active') : t(language, 'معطل', 'Inactive')}
                </span>
              </div>
              <div className="text-xs text-stone-600 dark:text-stone-400 space-y-1">
                <div>
                  {offer.discountType === 'percentage'
                    ? `${offer.discountValue}%`
                    : offer.discountType === 'fixed'
                      ? `-${formatCurrency(offer.discountValue, org.currency, language)}`
                      : `${t(language, 'سعر خاص:', 'Special Price:')} ${formatCurrency(offer.discountValue, org.currency, language)}`}
                </div>
                <div>
                  <span className="inline-block rounded-full bg-[#FAF7F0] dark:bg-stone-800 border border-[#E5D9B8] dark:border-stone-700 px-2 py-0.5 text-[11px] font-semibold text-[#8A6508] dark:text-[#C9A227]">
                    {offer.branchIds.length === 0
                      ? t(language, 'كل الفروع', 'Scope: All branches')
                      : `${offer.branchIds
                          .map((id) => branches.find((b) => b.id === id)?.name ?? t(language, 'فرع محذوف', 'Deleted branch'))
                          .join('، ')}`}
                  </span>
                </div>
                <div>
                  {offer.discountScope === 'base_and_options'
                    ? t(language, 'نطاق الخصم: السعر الأساسي + الخيارات والإضافات', 'Discount scope: base price + options & add-ons')
                    : t(language, 'نطاق الخصم: السعر الأساسي فقط', 'Discount scope: base price only')}
                </div>
                <div className="font-mono-num text-[11px]">
                  {offer.startDate || t(language, 'فوري', 'Immediate')} → {offer.endDate || t(language, 'مفتوح', 'No end')}
                </div>
              </div>
              <div className="pt-2 border-t border-stone-100 dark:border-stone-800 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => { void toggleOfferActive(org.id, offer.id).catch((err) => showToast(err instanceof Error ? err.message : 'Error', 'error')); }}
                  className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold"
                >
                  {offer.isActive ? t(language, 'تعطيل', 'Disable') : t(language, 'تفعيل', 'Enable')}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPendingDelete({
                      title: offer.title,
                      description: t(
                        language,
                        'سيُحذف العرض نهائياً ويتوقف خصمه عن العملاء فوراً. سيبقى حذفه مسجلاً في سجل العروض.',
                        'The offer will be permanently deleted and its discount stops applying immediately. The deletion stays recorded in the offers history.'
                      ),
                      run: () => deleteOffer(org.id, offer.id),
                      onDone: () =>
                        showToast(t(language, 'تم حذف العرض.', 'Offer deleted.'), 'success'),
                    })
                  }
                  className="p-1.5 text-rose-500"
                  aria-label="Delete offer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={t(language, 'إنشاء عرض جديد', 'Create Offer')}>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">{t(language, 'عنوان العرض *', 'Offer Title *')}</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">{t(language, 'الوصف', 'Description')}</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">{t(language, 'نوع الخصم', 'Discount Type')}</label>
              <select
                value={discountType}
                onChange={(e) => setDiscountType(e.target.value as OfferDiscountType)}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
              >
                <option value="percentage">{t(language, 'نسبة مئوية %', 'Percentage %')}</option>
                <option value="fixed">{t(language, 'مبلغ ثابت', 'Fixed Amount')}</option>
                <option value="special_price">{t(language, 'سعر خاص للمنتج', 'Special Price')}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{t(language, 'القيمة', 'Value')}</label>
              <input
                type="number"
                required
                min="0"
                step="0.5"
                value={discountValue}
                onChange={(e) => setDiscountValue(e.target.value)}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm font-mono-num"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">{t(language, 'نطاق الخصم', 'Discount Scope')}</label>
            <select
              value={discountScope}
              onChange={(e) => setDiscountScope(e.target.value as OfferDiscountScope)}
              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
            >
              <option value="base_only">{t(language, 'السعر الأساسي فقط (الخيارات والإضافات بسعرها الكامل)', 'Base price only (options & add-ons at full price)')}</option>
              <option value="base_and_options">{t(language, 'السعر الأساسي + الخيارات والإضافات', 'Base price + options & add-ons')}</option>
            </select>
            <p className="text-[11px] text-stone-500 mt-1">
              {discountScope === 'base_and_options'
                ? t(language, 'يُطبق الخصم على إجمالي الوحدة شاملاً الخيارات والإضافات، والسعر الخاص سقف للإجمالي.', 'Discount applies to the unit total including options & add-ons; a special price caps that total.')
                : t(language, 'يُخصم من السعر الأساسي فقط، وتُحسب الخيارات والإضافات بسعرها الكامل.', 'Only the base price is discounted; options & add-ons are charged in full.')}
            </p>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">{t(language, 'نطاق المنتجات', 'Product Scope')}</label>
            <select
              value={scopeType}
              onChange={(e) => setScopeType(e.target.value as OfferScopeType)}
              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
            >
              <option value="all_products">{t(language, 'جميع المنتجات', 'All Products')}</option>
              <option value="products_group">{t(language, 'مجموعة منتجات محددة', 'Selected Products')}</option>
            </select>
          </div>
          {scopeType !== 'all_products' && products.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {products.map((p) => (
                <label key={p.id} className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded border border-stone-200 dark:border-stone-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={productIds.includes(p.id)}
                    onChange={(e) =>
                      setProductIds(e.target.checked ? [...productIds, p.id] : productIds.filter((id) => id !== p.id))
                    }
                  />
                  <span>{p.name}</span>
                </label>
              ))}
            </div>
          )}
          <div>
            <label className="block text-xs font-medium mb-1">{t(language, 'في أي فرع يسري الخصم؟', 'Offer scope — where does the discount apply?')}</label>
            <div className="space-y-2">
              <label className="flex items-start gap-2 text-sm cursor-pointer rounded-lg border border-stone-200 dark:border-stone-700 px-3 py-2">
                <input type="radio" name="offer-branch-scope" checked={branchScope === 'all'} onChange={() => setBranchScope('all')} className="mt-0.5" />
                <span>
                  <span className="font-semibold">{t(language, 'جميع الفروع', 'All branches')}</span>
                  <span className="block text-[11px] text-stone-500">{t(language, 'كل عملائك يرونه.', 'The discount applies to customers of every branch.')}</span>
                </span>
              </label>
              <label className="flex items-start gap-2 text-sm cursor-pointer rounded-lg border border-stone-200 dark:border-stone-700 px-3 py-2">
                <input type="radio" name="offer-branch-scope" checked={branchScope === 'specific'} onChange={() => setBranchScope('specific')} className="mt-0.5" disabled={branches.length === 0} />
                <span>
                  <span className="font-semibold">{t(language, 'فروع محددة', 'Specific branches')}</span>
                  <span className="block text-[11px] text-stone-500">{t(language, 'فقط عملاء الفروع التي تختارها.', 'The discount applies only to the branches you pick below.')}</span>
                </span>
              </label>
            </div>
            {branchScope === 'specific' && (
              <div className="flex flex-wrap gap-2 mt-2">
                {branches.map((b) => (
                  <label key={b.id} className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded border border-stone-200 dark:border-stone-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={branchIds.includes(b.id)}
                      onChange={(e) =>
                        setBranchIds(e.target.checked ? [...branchIds, b.id] : branchIds.filter((id) => id !== b.id))
                      }
                    />
                    <span>{b.name}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">{t(language, 'تاريخ البداية', 'Start Date')}</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{t(language, 'تاريخ النهاية', 'End Date')}</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-sm">
              {t(language, 'إلغاء', 'Cancel')}
            </button>
            <button type="submit" className="px-5 py-2 rounded-lg bg-[#C9A227] text-[#171512] text-sm font-semibold">
              {t(language, 'حفظ العرض', 'Save Offer')}
            </button>
          </div>
        </form>
      </Modal>
      <ConfirmDeleteModal
        pending={pendingDelete}
        onClose={() => setPendingDelete(null)}
        onError={(msg) => showToast(msg, 'error')}
      />
    </div>
  );
};

export const OffersHistorySection: React.FC<{ org: Organization }> = ({ org }) => {
  const { language } = useTheme();
  const { db } = usePlatform();
  const history = db.offerHistory.filter((h) => h.orgId === org.id);

  const heading = (
    <div>
      <h2 className="text-lg font-bold">{t(language, 'سجل العروض', 'Offers History')}</h2>
      <p className="text-xs text-stone-500">
        {t(language, 'كل تغيير تجريه على عروضك يُسجَّل هنا تلقائياً في Firestore، لتعرف ماذا تغيّر ومتى — ويظهر على أي جهاز تدخل منه.', 'Every change you make to your offers is recorded here automatically in Firestore, so you can see what changed and when — from any device you sign in on.')}
      </p>
    </div>
  );

  if (history.length === 0) {
    return (
      <div className="space-y-4">
        {heading}
        <EmptyState
          icon={History}
          title={t(language, 'لا يوجد سجل بعد', 'Nothing here yet')}
          description={t(language, 'عند إضافة عرض أو تعديله أو إيقافه سيظهر ذلك هنا. أنشئ عرضاً من قسم «العروض» للبدء.', 'When you add, edit, or pause an offer, it will show up here. Create an offer in the Offers section to get started.')}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {heading}
      <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-stone-200 dark:border-stone-800 text-xs text-stone-500">
            <th className="py-3 px-4 text-start">{t(language, 'العرض', 'Offer')}</th>
            <th className="py-3 px-4 text-start">{t(language, 'الإجراء', 'Action')}</th>
            <th className="py-3 px-4 text-start">{t(language, 'التفاصيل', 'Details')}</th>
            <th className="py-3 px-4 text-start">{t(language, 'بواسطة', 'Actor')}</th>
            <th className="py-3 px-4 text-start">{t(language, 'التاريخ', 'Timestamp')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
          {history.map((h) => (
            <tr key={h.id}>
              <td className="py-3 px-4 font-semibold">{h.offerTitle}</td>
              <td className="py-3 px-4 text-xs font-semibold text-[#8A6508] dark:text-[#C9A227]">{h.action}</td>
              <td className="py-3 px-4 text-xs text-stone-500">{h.details}</td>
              <td className="py-3 px-4 text-xs">{h.actorName}</td>
              <td className="py-3 px-4 text-xs tabular-nums text-stone-500">{formatDateTime(h.timestamp, language)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  );
};

export const BannersSection: React.FC<{ org: Organization }> = ({ org }) => {
  const { language } = useTheme();
  const { db, saveBanner, toggleBannerActive, deleteBanner } = usePlatform();
  const { showToast } = useToast();
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);

  const banners = db.banners.filter((b) => b.orgId === org.id);
  const products = db.products.filter((p) => p.orgId === org.id);
  const categories = db.categories.filter((c) => c.orgId === org.id);
  const offers = db.offers.filter((o) => o.orgId === org.id);
  const branches = db.branches.filter((b) => b.orgId === org.id);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Banner | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  // Destination when the banner is tapped (all-branches scope only).
  const [targetType, setTargetType] = useState<BannerTargetType>('none');
  const [targetId, setTargetId] = useState('');
  // Scope: '' = all branches; otherwise the one branch that sees it.
  // Stored within current rules as targetType 'branch' + targetId.
  const [scopeBranchId, setScopeBranchId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [saving, setSaving] = useState(false);

  const openModal = (banner?: Banner) => {
    setEditing(banner ?? null);
    setTitle(banner?.title ?? '');
    setDescription(banner?.description ?? '');
    setImageDataUrl(banner?.imageDataUrl ?? null);
    if (banner?.targetType === 'branch') {
      setScopeBranchId(banner.targetId);
      setTargetType('none');
      setTargetId('');
    } else {
      setScopeBranchId('');
      setTargetType(banner?.targetType ?? 'none');
      setTargetId(banner?.targetId ?? '');
    }
    setStartDate(banner?.startDate ?? '');
    setEndDate(banner?.endDate ?? '');
    setModalOpen(true);
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      // Downscale/compress to fit the 500k-char Firestore image cap.
      setImageDataUrl(await compressImageFile(file, 'banner'));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error', 'error');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scopeBranchId && targetType !== 'none' && !targetId) {
      showToast(
        t(language, 'اختر وجهة الإعلان، أو اجعلها «بدون رابط».', 'Pick the banner destination, or set it to "No link".'),
        'error'
      );
      return;
    }
    setSaving(true);
    try {
      // Saved to Firestore first; only then is success reported, so the
      // banner really reaches customers and survives a refresh.
      // Scope within current rules: a specific branch is stored as
      // targetType 'branch'; all branches keeps the chosen destination
      // ('none' when no link was chosen).
      await saveBanner(org.id, {
        id: editing?.id,
        title,
        description,
        imageDataUrl,
        targetType: scopeBranchId ? 'branch' : targetType,
        targetId: scopeBranchId ? scopeBranchId : targetType === 'none' ? '' : targetId,
        startDate,
        endDate,
        isActive: editing?.isActive ?? true,
      });
      showToast(t(language, 'تم حفظ الإعلان.', 'Banner saved.'), 'success');
      setModalOpen(false);
      setEditing(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error', 'error');
    } finally {
      setSaving(false);
    }
  };

  const targetChoices =
    targetType === 'product'
      ? products.map((p) => ({ id: p.id, label: p.name }))
      : targetType === 'category'
        ? categories.map((c) => ({ id: c.id, label: c.name }))
        : targetType === 'offer'
          ? offers.map((o) => ({ id: o.id, label: o.title }))
          : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{t(language, 'الإعلانات', 'Banners')}</h2>
          <p className="text-xs text-stone-500">
            {t(language, 'إعلان أعلى متجرك. اختر: كل الفروع أو فرع واحد.', 'Banners your customers see at the top of your store page, above the products. Each banner has a scope: customers of all branches, or of one branch you choose.')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => openModal()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C9A227] text-[#171512] text-sm font-semibold"
        >
          <Plus className="w-4 h-4" />
          <span>{t(language, 'إضافة إعلان', 'Add Banner')}</span>
        </button>
      </div>

      {banners.length === 0 ? (
        <EmptyState
          icon={ImageIcon}
          title={t(language, 'لا توجد إعلانات بعد', 'No banners yet')}
          description={t(language, 'ستظهر إعلاناتك هنا، ويراها عملاؤك أعلى المتجر. أضف أول إعلان للبدء.', 'Your banners will appear here, and customers will see them at the top of your store. Add your first one to get started.')}
          actionLabel={t(language, 'إضافة إعلان', 'Add Banner')}
          onAction={() => openModal()}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {banners.map((b: Banner) => (
            <div key={b.id} className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 overflow-hidden">
              {b.imageDataUrl ? (
                <img src={b.imageDataUrl} alt={b.title} referrerPolicy="no-referrer" className="w-full h-36 object-cover" />
              ) : (
                <div className="w-full h-36 bg-[#171512] text-white flex items-center justify-center font-bold px-4 text-center">
                  {b.title}
                </div>
              )}
              <div className="p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-bold text-sm">{b.title}</h3>
                  <span className={`text-xs font-semibold ${b.isActive ? 'text-emerald-600' : 'text-stone-400'}`}>
                    {b.isActive ? t(language, 'نشط', 'Active') : t(language, 'معطل', 'Inactive')}
                  </span>
                </div>
                {b.description && <p className="text-xs text-stone-500">{b.description}</p>}
                <div className="flex flex-wrap gap-1.5">
                  <span className="inline-block rounded-full bg-[#FAF7F0] dark:bg-stone-800 border border-[#E5D9B8] dark:border-stone-700 px-2 py-0.5 text-[11px] font-semibold text-[#8A6508] dark:text-[#C9A227]">
                    {b.targetType === 'branch' && b.targetId
                      ? `${t(language, 'النطاق: فرع', 'Scope: branch')} ${branches.find((br) => br.id === b.targetId)?.name ?? t(language, 'محذوف', '(deleted)')}`
                      : t(language, 'كل الفروع', 'Scope: All branches')}
                  </span>
                  {b.targetType !== 'branch' && b.targetType !== 'none' && (
                    <span className="inline-block rounded-full bg-stone-100 dark:bg-stone-800 px-2 py-0.5 text-[11px] text-stone-600 dark:text-stone-300">
                      {t(language, 'يفتح عند الضغط', 'Opens on tap')}:{' '}
                      {(b.targetType === 'product'
                        ? products.find((pr) => pr.id === b.targetId)?.name
                        : b.targetType === 'category'
                          ? categories.find((c) => c.id === b.targetId)?.name
                          : offers.find((o) => o.id === b.targetId)?.title) ??
                        t(language, 'محذوف', '(deleted)')}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
                  <button
                    type="button"
                    onClick={() => openModal(b)}
                    className="px-3 py-1 rounded border border-stone-200 dark:border-stone-700 text-xs font-semibold"
                  >
                    {t(language, 'تعديل', 'Edit')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void toggleBannerActive(org.id, b.id)
                        .then(() =>
                          showToast(
                            t(
                              language,
                              b.isActive ? 'تم إيقاف البنر.' : 'تم تفعيل البنر.',
                              b.isActive ? 'Banner disabled.' : 'Banner enabled.'
                            ),
                            'success'
                          )
                        )
                        .catch((err) =>
                          showToast(err instanceof Error ? err.message : 'Error', 'error')
                        );
                    }}
                    className="px-3 py-1 rounded border border-stone-200 dark:border-stone-700 text-xs font-semibold"
                  >
                    {b.isActive ? t(language, 'إيقاف', 'Disable') : t(language, 'تفعيل', 'Enable')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPendingDelete({
                        title: b.title,
                        description: t(
                          language,
                          'سيُحذف البنر نهائياً ويختفي من واجهة متجرك فوراً.',
                          'The banner will be permanently deleted and disappear from your storefront immediately.'
                        ),
                        run: () => deleteBanner(org.id, b.id),
                        onDone: () =>
                          showToast(t(language, 'تم حذف البنر.', 'Banner deleted.'), 'info'),
                      })
                    }
                    className="p-1 text-rose-500"
                    aria-label="Delete banner"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? t(language, 'تعديل الإعلان', 'Edit Banner') : t(language, 'إضافة إعلان', 'Add Banner')}>
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">{t(language, 'عنوان الإعلان *', 'Banner Title *')}</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">{t(language, 'وصف اختياري', 'Optional Description')}</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">{t(language, 'في أي فرع يظهر الإعلان؟', 'Banner scope — who sees it at the top of the store?')}</label>
            <div className="space-y-2">
              <label className="flex items-start gap-2 text-sm cursor-pointer rounded-lg border border-stone-200 dark:border-stone-700 px-3 py-2">
                <input type="radio" name="banner-scope" checked={scopeBranchId === ''} onChange={() => setScopeBranchId('')} className="mt-0.5" />
                <span>
                  <span className="font-semibold">{t(language, 'جميع الفروع', 'All branches')}</span>
                  <span className="block text-[11px] text-stone-500">{t(language, 'يراه كل عميل يدخل متجرك، أياً كان الفرع الذي اختاره.', 'Every customer entering your store sees it, whichever branch they picked.')}</span>
                </span>
              </label>
              <label className="flex items-start gap-2 text-sm cursor-pointer rounded-lg border border-stone-200 dark:border-stone-700 px-3 py-2">
                <input
                  type="radio"
                  name="banner-scope"
                  checked={scopeBranchId !== ''}
                  onChange={() => setScopeBranchId(branches[0]?.id ?? '')}
                  className="mt-0.5"
                  disabled={branches.length === 0}
                />
                <span className="flex-1">
                  <span className="font-semibold">{t(language, 'فرع محدد', 'One specific branch')}</span>
                  <span className="block text-[11px] text-stone-500">{t(language, 'يراه فقط العميل الذي اختار هذا الفرع، ولا يظهر لبقية الفروع.', 'Only customers who picked this branch see it; other branches do not.')}</span>
                </span>
              </label>
            </div>
            {scopeBranchId !== '' && (
              <select
                value={scopeBranchId}
                onChange={(e) => setScopeBranchId(e.target.value)}
                className="mt-2 w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
              >
                {!branches.some((b) => b.id === scopeBranchId) && (
                  <option value={scopeBranchId}>{t(language, 'فرع محذوف — اختر فرعاً آخر', 'Deleted branch — pick another')}</option>
                )}
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          {scopeBranchId ? (
            <p className="text-[11px] text-stone-500">
              {t(language, 'ملاحظة: إعلان الفرع المحدد يظهر لعملاء ذلك الفرع فقط، ولا يُربط بمنتج أو قسم عند الضغط عليه. لربطه بمنتج أو عرض اختر «جميع الفروع».', 'Note: a single-branch banner shows only to that branch and does not link to a product or section when tapped. To link it, choose "All branches".')}
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">{t(language, 'عند الضغط على الإعلان يفتح', 'Tapping the banner opens')}</label>
                <select
                  value={targetType}
                  onChange={(e) => {
                    setTargetType(e.target.value as BannerTargetType);
                    setTargetId('');
                  }}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
                >
                  <option value="none">{t(language, 'بدون رابط', 'No link')}</option>
                  <option value="product">{t(language, 'منتج', 'Product')}</option>
                  <option value="category">{t(language, 'قسم', 'Category')}</option>
                  <option value="offer">{t(language, 'عرض', 'Offer')}</option>
                </select>
              </div>
              {targetType !== 'none' && (
                <div>
                  <label className="block text-xs font-medium mb-1">{t(language, 'الوجهة', 'Destination')}</label>
                  <select
                    value={targetId}
                    onChange={(e) => setTargetId(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
                  >
                    <option value="">{t(language, 'اختر...', 'Select...')}</option>
                    {targetChoices.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        {ch.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}
          <div>
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-semibold cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>{t(language, 'رفع صورة البنر', 'Upload Banner Image')}</span>
              <input type="file" accept="image/*" onChange={(e) => void handleUpload(e)} className="hidden" />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">{t(language, 'تاريخ البداية', 'Start Date')}</label>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{t(language, 'تاريخ النهاية', 'End Date')}</label>
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-sm">
              {t(language, 'إلغاء', 'Cancel')}
            </button>
            <button type="submit" disabled={saving} className="px-5 py-2 rounded-lg bg-[#C9A227] disabled:opacity-50 text-[#171512] text-sm font-semibold">
              {saving
                ? t(language, 'جاري الحفظ...', 'Saving...')
                : t(language, 'حفظ الإعلان', 'Save Banner')}
            </button>
          </div>
        </form>
      </Modal>
      <ConfirmDeleteModal
        pending={pendingDelete}
        onClose={() => setPendingDelete(null)}
        onError={(msg) => showToast(msg, 'error')}
      />
    </div>
  );
};
