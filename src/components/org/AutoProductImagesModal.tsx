import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Square } from 'lucide-react';
import { Modal } from '../common/Modal';
import type { Category, Product } from '../../types/metjar';
import { t } from '../../utils/i18n';
import {
  imageSearchQueries,
  searchProductImages,
  searchProductImagesFallback,
  type ProductImageResult,
} from '../../services/productImageSearch';
import { compressImageBlob } from '../../utils/imageCompression';

/**
 * «إضافة صور للمنتجات تلقائياً» (2026-12-21): one press searches an
 * openly licensed photo for every product and saves it without manual
 * picking — the manager asked for automatic, not per-product choice.
 * Products that already have a photo are left alone unless replacing
 * all is explicitly chosen. Progress is live, the run can be stopped,
 * and the end report names what got a photo and what stayed without.
 */

type Scope = 'missing' | 'all';
type Phase = 'idle' | 'running' | 'done';

interface RunReport {
  total: number;
  added: number;
  missingNames: string[];
  failedNames: string[];
  stopped: boolean;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  /** Categories give the search its context («عصير طبقات», not «طبقات»). */
  categories: Category[];
  language: 'ar' | 'en';
  /** Persist the downloaded photo onto the product (existing save path). */
  onSaveImage: (product: Product, imageDataUrl: string) => Promise<void>;
}

/** Download + compress a candidate; null when broken/unusable. */
async function downloadUsableImage(
  result: ProductImageResult
): Promise<string | null> {
  try {
    const res = await fetch(result.fullUrl);
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.type.startsWith('image/') || blob.size === 0) return null;
    return await compressImageBlob(blob, 'product');
  } catch {
    return null;
  }
}

export const AutoProductImagesModal: React.FC<Props> = ({
  isOpen,
  onClose,
  products,
  categories,
  language,
  onSaveImage,
}) => {
  const [scope, setScope] = useState<Scope>('missing');
  const [phase, setPhase] = useState<Phase>('idle');
  const [done, setDone] = useState(0);
  const [total, setTotal] = useState(0);
  const [currentName, setCurrentName] = useState('');
  const [report, setReport] = useState<RunReport | null>(null);
  const stopRef = useRef(false);

  const withoutImage = products.filter((p) => !p.imageDataUrl).length;

  useEffect(() => {
    if (isOpen) {
      setPhase('idle');
      setReport(null);
      setDone(0);
      setTotal(0);
      setCurrentName('');
      stopRef.current = false;
      setScope(withoutImage > 0 ? 'missing' : 'all');
    }
    // Only reset when the dialog opens, not on every product update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const run = async () => {
    // Snapshot: saving photos updates the products prop mid-run.
    const targets = products.filter(
      (p) => scope === 'all' || !p.imageDataUrl
    );
    stopRef.current = false;
    setPhase('running');
    setTotal(targets.length);
    setDone(0);
    setReport(null);

    const resultCache = new Map<string, ProductImageResult[]>();
    const usedCount = new Map<string, number>();
    const missingNames: string[] = [];
    const failedNames: string[] = [];
    let added = 0;
    let processed = 0;

    for (const product of targets) {
      if (stopRef.current) break;
      setCurrentName(product.name);
      try {
        const categoryName = categories.find(
          (c) => c.id === product.categoryId
        )?.name;
        const cacheKey =
          imageSearchQueries(product.name, categoryName)[0] ?? product.name;
        let results = resultCache.get(cacheKey);
        if (!results) {
          results = await searchProductImages(product.name, categoryName);
          resultCache.set(cacheKey, results);
        }
        // Rotate through shared results so similar products do not all
        // get the identical photo.
        const offset = usedCount.get(cacheKey) ?? 0;
        let saved = false;
        for (let i = 0; i < Math.min(results.length, 6); i++) {
          if (stopRef.current) break;
          const candidate = results[(offset + i) % results.length];
          const dataUrl = await downloadUsableImage(candidate);
          if (!dataUrl) continue; // broken image: try the next one
          await onSaveImage(product, dataUrl);
          usedCount.set(cacheKey, offset + i + 1);
          saved = true;
          break;
        }
        // Every Pexels candidate failed to download: fall back to
        // the live openly licensed search before giving up.
        if (!saved && !stopRef.current && results[0]?.source === 'pexels') {
          const fallback = await searchProductImagesFallback(
            product.name,
            categoryName
          ).catch(() => []);
          for (const candidate of fallback.slice(0, 6)) {
            if (stopRef.current) break;
            const dataUrl = await downloadUsableImage(candidate);
            if (!dataUrl) continue;
            await onSaveImage(product, dataUrl);
            saved = true;
            break;
          }
        }
        if (saved) added++;
        else if (!stopRef.current) missingNames.push(product.name);
      } catch {
        if (!stopRef.current) failedNames.push(product.name);
      }
      processed++;
      setDone(processed);
    }

    setCurrentName('');
    setReport({
      total: targets.length,
      added,
      missingNames,
      failedNames,
      stopped: stopRef.current,
    });
    setPhase('done');
  };

  const percent = total > 0 ? Math.round((done / total) * 100) : 0;

  return (
    <Modal
      isOpen={isOpen}
      onClose={phase === 'running' ? () => undefined : onClose}
      title={t(language, 'إضافة صور للمنتجات تلقائياً', 'Add product photos automatically')}
      subtitle={t(
        language,
        'نبحث لكل منتج بصورته مع قسمه (مثل «عصير طبقات») من صور Pexels عالية الجودة أولاً، ومصادر مفتوحة احتياطاً، ونحفظها تلقائياً دون اختيار يدوي.',
        'We search a high-quality Pexels photo for each product (openly licensed sources as fallback) and save it automatically.'
      )}
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-4">
        {phase === 'idle' && (
          <>
            <div className="space-y-2">
              <label className="flex items-start gap-2 text-sm cursor-pointer">
                <input
                  type="radio"
                  name="auto-image-scope"
                  checked={scope === 'missing'}
                  onChange={() => setScope('missing')}
                  className="mt-1"
                />
                <span>
                  {t(
                    language,
                    `المنتجات بلا صورة فقط (${withoutImage}) — لا نلمس صورة موجودة`,
                    `Only products without a photo (${withoutImage}) — existing photos stay`
                  )}
                </span>
              </label>
              <label className="flex items-start gap-2 text-sm cursor-pointer">
                <input
                  type="radio"
                  name="auto-image-scope"
                  checked={scope === 'all'}
                  onChange={() => setScope('all')}
                  className="mt-1"
                />
                <span>
                  {t(
                    language,
                    `كل المنتجات (${products.length}) — استبدال الصور الحالية أيضاً`,
                    `All products (${products.length}) — replace current photos too`
                  )}
                </span>
              </label>
            </div>
            <p className="text-xs text-stone-500 leading-relaxed">
              {t(
                language,
                'الصور من Pexels أولاً (ومصادر مفتوحة التراخيص احتياطاً)؛ تأكد من حق استخدامها تجارياً في متجرك. يمكنك إيقاف العملية في أي وقت، وما حُفظ يبقى محفوظاً.',
                'Photos come from Pexels first (openly licensed sources as fallback); confirm commercial use in your store. You can stop anytime; saved photos stay saved.'
              )}
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-sm"
              >
                {t(language, 'إلغاء', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={(scope === 'missing' ? withoutImage : products.length) === 0}
                onClick={() => void run()}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#C9A227] text-[#171512] text-sm font-semibold disabled:opacity-50"
              >
                <ImagePlus className="w-4 h-4" />
                {t(language, 'ابدأ الإضافة التلقائية', 'Start')}
              </button>
            </div>
          </>
        )}

        {phase === 'running' && (
          <>
            <div className="text-sm font-semibold">
              {t(
                language,
                `تم ${done} من ${total} منتجاً`,
                `${done} of ${total} products done`
              )}
            </div>
            <div
              className="h-3 rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden"
              role="progressbar"
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full bg-[#C9A227] transition-all"
                style={{ width: `${percent}%` }}
              />
            </div>
            {currentName && (
              <p className="text-xs text-stone-500">
                {t(language, `جارٍ البحث عن صورة: ${currentName}`, `Searching a photo for: ${currentName}`)}
              </p>
            )}
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => {
                  stopRef.current = true;
                }}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-sm font-semibold"
              >
                <Square className="w-4 h-4" />
                {t(language, 'إيقاف', 'Stop')}
              </button>
            </div>
          </>
        )}

        {phase === 'done' && report && (
          <>
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-[#FAF7F0] dark:bg-stone-800/50 p-4 space-y-1.5 text-sm">
              <p className="font-bold">
                {report.stopped
                  ? t(language, 'أُوقفت العملية.', 'Stopped.')
                  : t(language, 'انتهت الإضافة التلقائية.', 'Automatic photos finished.')}
              </p>
              <p>
                {t(
                  language,
                  `أُضيفت صورة لـ ${report.added} من ${report.total} منتجاً.`,
                  `Photos added to ${report.added} of ${report.total} products.`
                )}
              </p>
              {report.missingNames.length > 0 && (
                <p className="text-xs text-stone-500 leading-relaxed">
                  {t(
                    language,
                    `بقيت بلا صورة لعدم وجود صورة مناسبة (${report.missingNames.length}): ${report.missingNames.join('، ')}`,
                    `Left without a suitable photo (${report.missingNames.length}): ${report.missingNames.join(', ')}`
                  )}
                </p>
              )}
              {report.failedNames.length > 0 && (
                <p className="text-xs text-rose-600 dark:text-rose-400 leading-relaxed">
                  {t(
                    language,
                    `تعذر إكمالها لخطأ في البحث أو الحفظ (${report.failedNames.length}): ${report.failedNames.join('، ')} — أعد المحاولة لاحقاً.`,
                    `Failed (${report.failedNames.length}): ${report.failedNames.join(', ')} — try again later.`
                  )}
                </p>
              )}
            </div>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 rounded-lg bg-[#C9A227] text-[#171512] text-sm font-semibold"
              >
                {t(language, 'إغلاق', 'Close')}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};
