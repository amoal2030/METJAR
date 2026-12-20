import React, { useMemo, useRef, useState } from 'react';
import { FileUp, Loader2, Trash2 } from 'lucide-react';
import { useTheme } from '../../../contexts/ThemeContext';
import { usePlatform } from '../../../contexts/PlatformContext';
import { useToast } from '../../../contexts/ToastContext';
import { Organization } from '../../../types/metjar';
import { t } from '../../../utils/i18n';
import {
  MenuPdfError,
  ParsedMenuItem,
  extractMenuPdfLines,
  findDuplicateMenuItems,
  normalizeMenuDigits,
  parseMenuLines,
} from '../../../services/menuPdfImport';

interface PreviewRow extends ParsedMenuItem {
  selected: boolean;
  priceText: string;
}

interface ImportReport {
  addedCategories: number;
  addedProducts: number;
  skipped: number;
  failed: number;
}

const inputClass =
  'w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2.5 py-1.5 text-sm';

/**
 * "Import menu from PDF": the manager uploads the menu PDF, the platform
 * extracts categories/products in the browser, shows an editable preview
 * (duplicates pre-skipped, missing prices must be filled), then imports
 * into the store catalog. The file never leaves the browser.
 */
export const MenuPdfImport: React.FC<{ org: Organization }> = ({ org }) => {
  const { language } = useTheme();
  const { db, importMenuCatalog } = usePlatform();
  const { showToast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  const [busy, setBusy] = useState<'extracting' | 'importing' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<PreviewRow[]>([]);
  // Rows the manager explicitly re-checked despite being duplicates.
  const [forced, setForced] = useState<Set<string>>(new Set());
  const [report, setReport] = useState<ImportReport | null>(null);

  const existingPairs = useMemo(() => {
    const categories = db.categories.filter((c) => c.orgId === org.id);
    const nameById = new Map(categories.map((c) => [c.id, c.name]));
    return db.products
      .filter((p) => p.orgId === org.id)
      .map((p) => ({ name: p.name, categoryName: nameById.get(p.categoryId) ?? '' }));
  }, [db.categories, db.products, org.id]);

  const duplicates = useMemo(
    () => findDuplicateMenuItems(rows, existingPairs),
    [rows, existingPairs]
  );

  const categoryOptions = useMemo(() => {
    const names = new Set<string>();
    for (const c of db.categories) if (c.orgId === org.id) names.add(c.name);
    for (const r of rows) names.add(r.categoryName);
    return [...names];
  }, [db.categories, org.id, rows]);

  const groups = useMemo(() => {
    const order: string[] = [];
    for (const r of rows) if (!order.includes(r.categoryName)) order.push(r.categoryName);
    return order.map((name) => ({ name, rows: rows.filter((r) => r.categoryName === name) }));
  }, [rows]);

  const effectiveSelected = rows.filter(
    (r) => r.selected && (!duplicates.has(r.key) || forced.has(r.key))
  );
  const missingPrice = effectiveSelected.filter((r) => parsePrice(r.priceText) === null);
  const uncategorizedCount = rows.filter((r) => r.categoryName === 'بدون تصنيف' || r.categoryName === 'Uncategorized').length;
  const suspectCount = rows.filter((r) => r.suspect).length;
  const newCategoryCount = groups.filter(
    (g) =>
      g.rows.some((r) => effectiveSelected.includes(r)) &&
      !db.categories.some((c) => c.orgId === org.id && c.name === g.name)
  ).length;

  function parsePrice(text: string): number | null {
    const normalized = normalizeMenuDigits(text).trim();
    if (!normalized) return null;
    const value = Number(normalized);
    return Number.isFinite(value) && value >= 0 ? Math.round(value * 100) / 100 : null;
  }

  const handleFile = async (file: File) => {
    setError(null);
    setReport(null);
    setRows([]);
    setForced(new Set());
    setFileName(file.name);
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      setError(t(language, 'اختر ملف PDF للمنيو.', 'Choose a menu PDF file.'));
      return;
    }
    setBusy('extracting');
    try {
      const lines = await extractMenuPdfLines(file);
      const parsed = parseMenuLines(lines);
      if (parsed.items.length === 0) {
        setError(
          t(
            language,
            'قرأنا نص الملف لكن لم نتعرف على منتجات بأسعار. تأكد أن الملف هو منيو بأسعار، أو أضف المنتجات يدوياً.',
            'We read the file text but found no priced items. Make sure it is a priced menu, or add products manually.'
          )
        );
        return;
      }
      const dupes = findDuplicateMenuItems(parsed.items, existingPairs);
      setRows(
        parsed.items.map((item) => ({
          ...item,
          selected: !dupes.has(item.key) && !item.suspect,
          priceText: item.price === null ? '' : String(item.price),
        }))
      );
    } catch (err) {
      setError(
        err instanceof MenuPdfError || err instanceof Error
          ? err.message
          : t(language, 'تعذر قراءة الملف.', 'Could not read the file.')
      );
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const updateRow = (key: string, patch: Partial<PreviewRow>) =>
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const toggleRow = (row: PreviewRow) => {
    const next = !row.selected;
    updateRow(row.key, { selected: next });
    setForced((prev) => {
      const copy = new Set(prev);
      if (next && duplicates.has(row.key)) copy.add(row.key);
      if (!next) copy.delete(row.key);
      return copy;
    });
  };

  const renameGroup = (from: string, to: string) =>
    setRows((prev) =>
      prev.map((r) => (r.categoryName === from ? { ...r, categoryName: to } : r))
    );

  const handleImport = async () => {
    if (effectiveSelected.length === 0) return;
    if (missingPrice.length > 0) {
      setError(
        t(
          language,
          `يوجد ${missingPrice.length} منتج محدد بلا سعر. أدخل سعره (أو 0 إن كان مجانياً) أو ألغِ تحديده قبل الاستيراد.`,
          `${missingPrice.length} selected item(s) have no price. Enter a price (or 0 if free) or unselect them before importing.`
        )
      );
      return;
    }
    setError(null);
    setBusy('importing');
    try {
      const categoryNames = groups
        .map((g) => g.name)
        .filter((name) => effectiveSelected.some((r) => r.categoryName === name));
      const result = await importMenuCatalog(org.id, {
        categoryNames,
        items: effectiveSelected.map((r) => ({
          categoryName: r.categoryName,
          name: r.name,
          description: r.description,
          price: parsePrice(r.priceText) ?? 0,
          sizePrices: r.sizePrices,
        })),
      });
      const nextReport: ImportReport = {
        addedCategories: result.addedCategories,
        addedProducts: result.addedProducts,
        skipped: rows.length - effectiveSelected.length,
        failed: result.failedProducts + result.failedCategories,
      };
      setReport(nextReport);
      if (nextReport.failed === 0) {
        setRows([]);
        setFileName('');
        showToast(
          t(language, 'تم استيراد المنيو إلى المتجر.', 'Menu imported into the store.'),
          'success'
        );
      } else {
        showToast(
          t(
            language,
            'اكتمل الاستيراد جزئياً؛ راجع التقرير أسفل المعاينة.',
            'Import finished partially; check the report below the preview.'
          ),
          'error'
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rounded-2xl border border-[#E8E0CF] dark:border-stone-800 bg-[#FAF7F0] dark:bg-stone-900 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-[#171512] dark:text-white">
            {t(language, 'استيراد المنيو من PDF', 'Import menu from PDF')}
          </h3>
          <p className="text-xs text-stone-500 mt-0.5">
            {t(
              language,
              'ارفع ملف PDF للمنيو بدل إدخال التصنيفات والمنتجات يدوياً؛ نستخرجها تلقائياً ونعرضها للمراجعة قبل الإضافة. الملف يبقى في متصفحك.',
              'Upload the menu PDF instead of typing categories and products; we extract them automatically and show a preview before adding. The file stays in your browser.'
            )}
          </p>
        </div>
        <label
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#171512] text-[#C9A227] text-sm font-semibold cursor-pointer ${
            busy ? 'opacity-60 pointer-events-none' : ''
          }`}
        >
          {busy === 'extracting' ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <FileUp className="w-4 h-4" />
          )}
          <span>
            {busy === 'extracting'
              ? t(language, 'جارٍ قراءة المنيو…', 'Reading menu…')
              : t(language, 'اختيار ملف المنيو', 'Choose menu file')}
          </span>
          <input
            ref={fileRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFile(file);
            }}
          />
        </label>
      </div>

      {fileName && rows.length > 0 && (
        <p className="text-xs text-stone-500">
          {fileName} ·{' '}
          {t(
            language,
            `استُخرج ${rows.length} منتج في ${groups.length} تصنيف؛ المكرر الموجود أصلاً (${duplicates.size}) متخطى افتراضياً.${uncategorizedCount ? ` تنبيه: ${uncategorizedCount} منتج بدون تصنيف — انقله لتصنيف قبل الاستيراد.` : ''}${suspectCount ? ` و${suspectCount} منتج مشبوه (سعر صفر أو اسم ناقص) مستبعد افتراضياً.` : ''}`,
            `Extracted ${rows.length} items in ${groups.length} categories; existing duplicates (${duplicates.size}) are skipped by default.${uncategorizedCount ? ` Warning: ${uncategorizedCount} uncategorized item(s).` : ''}${suspectCount ? ` ${suspectCount} suspect item(s) excluded by default.` : ''}`
          )}
        </p>
      )}

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-900 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {report && (
        <div className="rounded-lg border border-[#E8E0CF] dark:border-stone-700 bg-white dark:bg-stone-950 px-4 py-3 text-sm">
          {t(
            language,
            `نتيجة الاستيراد: أُضيف ${report.addedProducts} منتج و${report.addedCategories} تصنيف جديد، وتُخطي ${report.skipped}، وفشل ${report.failed}.`,
            `Import result: added ${report.addedProducts} products and ${report.addedCategories} new categories, skipped ${report.skipped}, failed ${report.failed}.`
          )}
          {report.failed > 0 &&
            t(
              language,
              ' تحقق من الكتالوج قبل إعادة المحاولة حتى لا تتكرر المنتجات الناجحة.',
              ' Check the catalog before retrying so successful items are not duplicated.'
            )}
        </div>
      )}

      {rows.length > 0 && (
        <div className="space-y-5">
          {groups.map((group) => (
            <div key={group.name} className="space-y-2">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={group.name}
                  onChange={(e) => renameGroup(group.name, e.target.value)}
                  aria-label={t(language, 'اسم التصنيف', 'Category name')}
                  className="rounded-lg border border-[#C9A227]/60 bg-white dark:bg-stone-950 px-3 py-1.5 text-sm font-bold text-[#171512] dark:text-white"
                />
                <span className="text-xs text-stone-500">
                  {group.rows.length} {t(language, 'منتج', 'items')}
                </span>
              </div>
              <div className="space-y-2">
                {group.rows.map((row) => {
                  const isDuplicate = duplicates.has(row.key);
                  const priceMissing = row.selected && parsePrice(row.priceText) === null;
                  return (
                    <div
                      key={row.key}
                      className={`grid grid-cols-1 md:grid-cols-[auto_2fr_1fr_2fr_1fr_auto] items-center gap-2 rounded-xl border bg-white dark:bg-stone-950 p-3 ${
                        isDuplicate && !forced.has(row.key)
                          ? 'border-stone-200 dark:border-stone-800 opacity-70'
                          : 'border-[#E8E0CF] dark:border-stone-700'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={() => toggleRow(row)}
                        aria-label={t(language, 'تحديد للاستيراد', 'Select for import')}
                        className="w-4 h-4 accent-[#C9A227]"
                      />
                      <div>
                        <input
                          type="text"
                          value={row.name}
                          onChange={(e) => updateRow(row.key, { name: e.target.value })}
                          aria-label={t(language, 'اسم المنتج', 'Product name')}
                          className={inputClass}
                        />
                        {row.suspect && (
                          <span className="block text-[11px] font-semibold text-rose-600">
                            {t(language, 'مشبوه: سعر صفر أو اسم ناقص — مستبعد افتراضياً', 'Suspect: zero price or degenerate name — excluded by default')}
                          </span>
                        )}
                        {row.sizePrices && row.sizePrices.length > 1 && (
                          <span className="block text-[11px] font-semibold text-[#8A6508] dark:text-[#C9A227]">
                            {t(language, `أحجام: ${row.sizePrices.join(' / ')} — ستُحفظ خيارات حجم`, `Sizes: ${row.sizePrices.join(' / ')} — saved as size options`)}
                          </span>
                        )}
                        {isDuplicate && (
                          <span className="text-[11px] font-semibold text-[#8A6508] dark:text-[#C9A227]">
                            {t(
                              language,
                              'موجود أصلاً في هذا التصنيف — سيُتخطى',
                              'Already exists in this category — will be skipped'
                            )}
                          </span>
                        )}
                      </div>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={row.priceText}
                        onChange={(e) => updateRow(row.key, { priceText: e.target.value })}
                        placeholder={t(language, 'السعر *', 'Price *')}
                        aria-label={t(language, 'السعر', 'Price')}
                        className={`${inputClass} font-mono-num ${priceMissing ? 'border-rose-400' : ''}`}
                      />
                      <input
                        type="text"
                        value={row.description}
                        onChange={(e) => updateRow(row.key, { description: e.target.value })}
                        placeholder={t(language, 'الوصف', 'Description')}
                        aria-label={t(language, 'الوصف', 'Description')}
                        className={inputClass}
                      />
                      <select
                        value={row.categoryName}
                        onChange={(e) => updateRow(row.key, { categoryName: e.target.value })}
                        aria-label={t(language, 'التصنيف', 'Category')}
                        className={inputClass}
                      >
                        {categoryOptions.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => setRows((prev) => prev.filter((r) => r.key !== row.key))}
                        className="p-1.5 text-rose-500"
                        aria-label={t(language, 'حذف السطر', 'Remove row')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E8E0CF] dark:border-stone-800 pt-4">
            <p className="text-sm text-stone-600 dark:text-stone-300">
              {t(
                language,
                `سيُستورد ${effectiveSelected.length} منتج (${newCategoryCount} تصنيف جديد)، ويُتخطى ${rows.length - effectiveSelected.length}.`,
                `Will import ${effectiveSelected.length} items (${newCategoryCount} new categories), skipping ${rows.length - effectiveSelected.length}.`
              )}
              {missingPrice.length > 0 &&
                t(
                  language,
                  ` يوجد ${missingPrice.length} بلا سعر.`,
                  ` ${missingPrice.length} missing a price.`
                )}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setRows([]);
                  setFileName('');
                  setReport(null);
                }}
                className="px-4 py-2 rounded-lg border border-stone-300 dark:border-stone-700 text-sm font-semibold"
              >
                {t(language, 'إلغاء', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={busy !== null || effectiveSelected.length === 0}
                onClick={() => void handleImport()}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#C9A227] text-[#171512] text-sm font-bold disabled:opacity-50"
              >
                {busy === 'importing' && <Loader2 className="w-4 h-4 animate-spin" />}
                {t(language, 'استيراد إلى المتجر', 'Import into store')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
