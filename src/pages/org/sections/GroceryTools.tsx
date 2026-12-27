import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, MapPin, Plus, Trash2, Upload } from 'lucide-react';
import { useTheme } from '../../../contexts/ThemeContext';
import { usePlatform } from '../../../contexts/PlatformContext';
import { useToast } from '../../../contexts/ToastContext';
import type { Organization, StoreProfile } from '../../../types/metjar';
import { t } from '../../../utils/i18n';
import { productBarcode, withBarcodeMarker } from '../../../services/businessTypes';
import {
  IMPORT_TEMPLATE_CSV, SALE_UNITS, parseDelimitedText, parseXlsx, rowsToImport,
  withStockMarkers, withUnitMarker, type DeliveryArea, type ImportRow, type SaleUnit,
} from '../../../services/groceryPos';
import { decodeSiteContent, encodeSiteContent } from '../../../services/siteContent';
import { activeProductCount, orgLimits } from '../../../services/planLimits';

/**
 * Bulk product import (Excel/CSV) + delivery neighborhoods
 * (محمد 2026-12-27). Import previews and lets the owner fix rows
 * before anything is saved, respects the plan product limit, and
 * can update existing products matched by barcode (price + stock),
 * which is how a grocery keeps thousands of items in sync.
 */

const inputClass =
  'w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-[#C9A227] focus:ring-4 focus:ring-[#C9A227]/15 dark:border-stone-700 dark:bg-stone-950';
const labelClass = 'mb-1 block text-xs font-black text-stone-600 dark:text-stone-300';
const cardClass =
  'rounded-2xl border border-[#E8E0CF] bg-white p-4 shadow-sm dark:border-stone-700 dark:bg-stone-900';

export const GroceryTools: React.FC<{
  org: Organization; store: StoreProfile; hospital?: boolean;
}> = ({ org, store, hospital = false }) => {
  const { language } = useTheme();
  const { db, saveProduct, saveCategory, updateStoreProfile } = usePlatform();
  const { showToast } = useToast();

  const [rows, setRows] = useState<ImportRow[]>([]);
  const [fileName, setFileName] = useState('');
  const [updateExisting, setUpdateExisting] = useState(true);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState('');

  const products = db.products.filter((p) => p.orgId === org.id);
  const categories = db.categories.filter((c) => c.orgId === org.id);
  const limit = orgLimits(org).products;
  const activeCount = activeProductCount(db.products, org.id);
  const validRows = rows.filter((r) => !r.error);
  const newCount = useMemo(
    () => validRows.filter(
      (r) => !(updateExisting && r.barcode && products.some((p) => productBarcode(p.description) === r.barcode))
    ).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, updateExisting, products.length]
  );
  const overLimit = limit !== null && activeCount + newCount > limit;

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setFileName(file.name);
    try {
      const cells = /\.xlsx$/i.test(file.name)
        ? await parseXlsx(await file.arrayBuffer())
        : parseDelimitedText(await file.text());
      const parsed = rowsToImport(cells);
      if (parsed.length === 0) throw new Error('الملف فارغ أو بلا صفوف منتجات.');
      setRows(parsed.slice(0, 2000));
      showToast(
        t(language, `قرأت ${parsed.length} صفاً؛ راجعها وصححها ثم احفظ.`, `Read ${parsed.length} rows; review then save.`),
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر قراءة الملف.', 'error');
    }
  };

  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob([IMPORT_TEMPLATE_CSV], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'metjar-products-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const patchRow = (index: number, patch: Partial<ImportRow>) =>
    setRows((prev) => prev.map((r, i) => {
      if (i !== index) return r;
      const next = { ...r, ...patch };
      next.error = !next.name.trim() ? 'الاسم فارغ'
        : !Number.isFinite(next.price) || next.price < 0 ? 'السعر غير صحيح' : '';
      return next;
    }));

  const runImport = async () => {
    if (importing || validRows.length === 0) return;
    if (overLimit) {
      showToast(t(language, `الاستيراد يتجاوز حد باقتك (${limit} منتج نشط)؛ قلّل الصفوف أو اطلب ترقية.`, 'Over plan limit.'), 'error');
      return;
    }
    setImporting(true);
    let added = 0, updated = 0, failed = 0;
    try {
      const categoryByName = new Map(categories.map((c) => [c.name.trim().toLowerCase(), c.id]));
      for (const [index, row] of validRows.entries()) {
        setProgress(`${index + 1} / ${validRows.length}`);
        try {
          let categoryId = row.category
            ? categoryByName.get(row.category.trim().toLowerCase())
            : categories[0]?.id;
          if (!categoryId) {
            const created = await saveCategory(org.id, {
              name: row.category || 'عام', description: '',
              sortOrder: categories.length + categoryByName.size, isVisible: true,
            });
            categoryId = created.id;
            categoryByName.set(created.name.trim().toLowerCase(), created.id);
          }
          const existing = updateExisting && row.barcode
            ? products.find((p) => productBarcode(p.description) === row.barcode)
            : undefined;
          const description = withBarcodeMarker(
            withStockMarkers(
              withUnitMarker(row.description || (existing ? '' : ''), row.unit),
              row.quantity, row.quantity !== null ? 5 : null
            ),
            row.barcode
          );
          await saveProduct(org.id, {
            id: existing?.id,
            name: row.name,
            description: existing && !row.description
              ? withBarcodeMarker(
                  withStockMarkers(withUnitMarker(
                    existing.description.replace(/\s*\[(barcode|unit|stock|low):[^\]]*\]/g, '').trim(),
                    row.unit
                  ), row.quantity, row.quantity !== null ? 5 : null),
                  row.barcode
                )
              : description,
            imageDataUrl: existing?.imageDataUrl ?? null,
            basePrice: row.price,
            categoryId,
            isAvailable: row.quantity === null || row.quantity > 0,
            isVisibleInStore: existing?.isVisibleInStore ?? true,
            optionGroupIds: existing?.optionGroupIds ?? [],
            addonGroupIds: existing?.addonGroupIds ?? [],
          });
          if (existing) updated++; else added++;
        } catch {
          failed++;
        }
      }
      showToast(
        t(language,
          `انتهى الاستيراد: أُضيف ${added}، حُدّث ${updated}${failed ? `، وفشل ${failed}` : ''}.`,
          `Import done: added ${added}, updated ${updated}, failed ${failed}.`),
        failed ? 'error' : 'success'
      );
      if (!failed) { setRows([]); setFileName(''); }
    } finally {
      setImporting(false);
      setProgress('');
    }
  };

  /* Delivery neighborhoods */
  const siteContent = decodeSiteContent(store.palette.siteJson);
  const [areas, setAreas] = useState<DeliveryArea[]>(siteContent.deliveryAreas);
  const [savingAreas, setSavingAreas] = useState(false);
  const branches = db.branches.filter((b) => b.orgId === org.id);
  const saveAreas = async () => {
    setSavingAreas(true);
    try {
      const clean = areas.filter((a) => a.name.trim());
      await updateStoreProfile(org.id, {
        palette: {
          ...store.palette,
          siteJson: encodeSiteContent({ ...siteContent, deliveryAreas: clean }),
        },
      });
      setAreas(clean);
      showToast(t(language, 'حُفظت أحياء التوصيل؛ يختارها عميلك عند الطلب.', 'Delivery areas saved.'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر الحفظ.', 'error');
    } finally { setSavingAreas(false); }
  };

  if (hospital) return null;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className={cardClass}>
        <h3 className="mb-1 flex items-center gap-2 font-black">
          <FileSpreadsheet className="h-4 w-4 text-[#C9A227]" />
          {t(language, 'استيراد منتجات من Excel / CSV', 'Import products from Excel / CSV')}
        </h3>
        <p className="mb-3 text-xs text-stone-500">
          {t(language,
            'الأعمدة: الاسم، الباركود، السعر، الكمية، التصنيف، الوحدة، الوصف. راجع وصحح قبل الحفظ؛ لا يُحفظ شيء قبل ضغطك.',
            'Columns: name, barcode, price, quantity, category, unit, description. Review before saving.')}
          {limit !== null && ` ${t(language, `حد باقتك ${limit} منتج نشط، وعندك ${activeCount}.`, `Plan limit ${limit}, you have ${activeCount}.`)}`}
        </p>
        <div className="flex flex-wrap gap-2">
          <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-[#171512] px-4 py-2.5 font-black text-white dark:bg-[#C9A227] dark:text-[#171512]">
            <Upload className="h-4 w-4" /> {t(language, 'اختر ملف Excel أو CSV', 'Choose file')}
            <input type="file" accept=".xlsx,.csv,.tsv,.txt" className="hidden"
              onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          <button type="button" onClick={downloadTemplate}
            className="flex items-center gap-2 rounded-xl border border-stone-300 px-4 py-2.5 font-bold dark:border-stone-700">
            <Download className="h-4 w-4" /> {t(language, 'قالب جاهز', 'Template')}
          </button>
          <label className="flex items-center gap-2 text-sm font-bold">
            <input type="checkbox" checked={updateExisting} onChange={(e) => setUpdateExisting(e.target.checked)} />
            {t(language, 'حدّث الموجود بالباركود (سعر وكمية)', 'Update existing by barcode')}
          </label>
        </div>
        {fileName && <p className="mt-2 text-xs text-stone-500">{fileName} — {rows.length} {t(language, 'صف', 'rows')}</p>}
        {rows.length > 0 && (
          <>
            <div className="mt-3 max-h-80 overflow-auto rounded-xl border border-stone-200 dark:border-stone-700">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-stone-50 text-xs dark:bg-stone-800">
                  <tr>
                    <th className="p-2 text-start">{t(language, 'الاسم', 'Name')}</th>
                    <th className="p-2 text-start">{t(language, 'الباركود', 'Barcode')}</th>
                    <th className="p-2 text-start">{t(language, 'السعر', 'Price')}</th>
                    <th className="p-2 text-start">{t(language, 'الكمية', 'Qty')}</th>
                    <th className="p-2 text-start">{t(language, 'التصنيف', 'Category')}</th>
                    <th className="p-2 text-start">{t(language, 'الوحدة', 'Unit')}</th>
                    <th className="p-2" />
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, 200).map((row, i) => (
                    <tr key={i} className={row.error ? 'bg-rose-50 dark:bg-rose-950/30' : ''}>
                      <td className="p-1"><input className={inputClass} value={row.name} onChange={(e) => patchRow(i, { name: e.target.value })} /></td>
                      <td className="p-1"><input className={inputClass} value={row.barcode} onChange={(e) => patchRow(i, { barcode: e.target.value })} /></td>
                      <td className="p-1 w-24"><input className={inputClass} value={row.price} inputMode="decimal" onChange={(e) => patchRow(i, { price: Number(e.target.value) })} /></td>
                      <td className="p-1 w-24"><input className={inputClass} value={row.quantity ?? ''} inputMode="decimal" onChange={(e) => patchRow(i, { quantity: e.target.value === '' ? null : Number(e.target.value) })} /></td>
                      <td className="p-1"><input className={inputClass} value={row.category} onChange={(e) => patchRow(i, { category: e.target.value })} /></td>
                      <td className="p-1 w-28">
                        <select className={inputClass} value={row.unit} onChange={(e) => patchRow(i, { unit: e.target.value as SaleUnit | '' })}>
                          <option value="">—</option>
                          {SALE_UNITS.map((u) => <option key={u.id} value={u.id}>{language === 'ar' ? u.ar : u.en}</option>)}
                        </select>
                      </td>
                      <td className="p-1 text-xs font-bold text-rose-600">{row.error}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rows.length > 200 && <p className="mt-1 text-xs text-stone-500">{t(language, `تُعرض أول 200 صف للمراجعة، وسيُستورد ${validRows.length} صفاً صالحاً.`, 'Showing first 200 rows.')}</p>}
            {overLimit && (
              <p className="mt-2 text-sm font-bold text-rose-600" role="alert">
                {t(language, `هذا الاستيراد يضيف ${newCount} منتجاً جديداً ويتجاوز حد باقتك (${limit})؛ قلّل الصفوف أو فعّل تحديث الموجود أو اطلب ترقية.`, 'Over plan limit.')}
              </p>
            )}
            <button type="button" disabled={importing || validRows.length === 0 || overLimit} onClick={runImport}
              className="mt-3 w-full rounded-xl bg-[#C9A227] px-4 py-3 font-black text-[#171512] disabled:opacity-40">
              {importing
                ? `${t(language, 'جارٍ الاستيراد', 'Importing')} ${progress}`
                : t(language, `حفظ ${validRows.length} منتجاً`, `Save ${validRows.length} products`)}
            </button>
          </>
        )}
      </div>

      <div className={cardClass}>
        <h3 className="mb-1 flex items-center gap-2 font-black">
          <MapPin className="h-4 w-4 text-[#C9A227]" />
          {t(language, 'أحياء التوصيل', 'Delivery neighborhoods')}
        </h3>
        <p className="mb-3 text-xs text-stone-500">
          {t(language,
            'حدد الأحياء التي توصل لها وحداً أدنى ورسوماً لكل حي؛ يختار عميلك حيه عند الطلب فينعكس الرسم والحد الأدنى.',
            'Set neighborhoods with a minimum order and fee each; customers pick theirs at checkout.')}
        </p>
        <div className="space-y-2">
          {areas.map((area, i) => (
            <div key={i} className="grid grid-cols-[1fr_90px_90px_auto] items-end gap-2">
              <div>
                {i === 0 && <label className={labelClass}>{t(language, 'الحي', 'Area')}</label>}
                <input className={inputClass} value={area.name} placeholder="حي النرجس"
                  onChange={(e) => setAreas((prev) => prev.map((a, j) => j === i ? { ...a, name: e.target.value } : a))} />
              </div>
              <div>
                {i === 0 && <label className={labelClass}>{t(language, 'حد أدنى', 'Min')}</label>}
                <input className={inputClass} value={area.minOrder} inputMode="decimal"
                  onChange={(e) => setAreas((prev) => prev.map((a, j) => j === i ? { ...a, minOrder: Number(e.target.value) || 0 } : a))} />
              </div>
              <div>
                {i === 0 && <label className={labelClass}>{t(language, 'الرسوم', 'Fee')}</label>}
                <input className={inputClass} value={area.fee} inputMode="decimal"
                  onChange={(e) => setAreas((prev) => prev.map((a, j) => j === i ? { ...a, fee: Number(e.target.value) || 0 } : a))} />
              </div>
              <button type="button" aria-label="حذف حي" className="rounded-lg p-2 text-rose-600"
                onClick={() => setAreas((prev) => prev.filter((_, j) => j !== i))}>
                <Trash2 className="h-4 w-4" />
              </button>
              {branches.length > 1 && (
                <select className={`${inputClass} col-span-4`} value={area.branchId}
                  onChange={(e) => setAreas((prev) => prev.map((a, j) => j === i ? { ...a, branchId: e.target.value } : a))}>
                  <option value="">{t(language, 'كل الفروع', 'All branches')}</option>
                  {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              )}
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => setAreas((prev) => [...prev, { name: '', minOrder: 0, fee: 0, branchId: '' }])}
            className="flex items-center gap-1.5 rounded-xl border border-stone-300 px-4 py-2.5 font-bold dark:border-stone-700">
            <Plus className="h-4 w-4" /> {t(language, 'أضف حياً', 'Add area')}
          </button>
          <button type="button" disabled={savingAreas} onClick={saveAreas}
            className="rounded-xl bg-[#C9A227] px-4 py-2.5 font-black text-[#171512] disabled:opacity-40">
            {savingAreas ? '…' : t(language, 'حفظ الأحياء', 'Save areas')}
          </button>
        </div>
      </div>
    </div>
  );
};
