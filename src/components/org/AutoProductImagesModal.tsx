import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, MessageCircle, Square } from 'lucide-react';
import { Modal } from '../common/Modal';
import type { Category, Product } from '../../types/metjar';
import { t } from '../../utils/i18n';
import {
  productImageNeedsReplacement,
  searchProductImages,
  type ProductImageResult,
} from '../../services/productImageSearch';
import { AUTO_IMAGES_FEE_SAR, autoImagesRequestDetails, autoImagesRequestUrl } from '../../services/serviceRequests';
import {
  createServiceRequest,
  subscribeOrgServiceRequests,
  updateServiceRequestStatus,
  type ServiceRequest,
} from '../../services/firestoreDataService';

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
  /** Persist the photo URL onto the product (lightweight field update). */
  onSaveImage: (product: Product, imageUrl: string) => Promise<void>;
  /** Names for the paid-request WhatsApp message (optional). */
  orgName?: string;
  storeName?: string;
  orgId?: string;
  userId?: string;
}

/**
 * Verify a candidate actually loads, then save its URL — never the
 * bytes. Embedded data URLs (up to 500k chars per product) made every
 * catalog read cost many Firestore read units and exhausted the daily
 * quota twice; a Pexels/source URL is ~100 chars in the document and
 * the photo itself is served by the source CDN.
 */
function verifyImageUrl(result: ProductImageResult): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = window.setTimeout(() => resolve(null), 8000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img.naturalWidth > 0 ? result.fullUrl : null);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = result.fullUrl;
  });
}

export const AutoProductImagesModal: React.FC<Props> = ({
  isOpen,
  onClose,
  products,
  categories,
  language,
  onSaveImage,
  orgName = '',
  storeName = '',
  orgId = '',
  userId = '',
}) => {
  // Paid gate (محمد 2026-12-26): each run costs AUTO_IMAGES_FEE_SAR
  // because it consumes the daily database read quota. The org only
  // requests; a run is possible ONLY with an owner-activated request
  // (status 'activated'), consumed to 'used' after the run. There is
  // no self-activation button.
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [requestsError, setRequestsError] = useState('');
  const [sendingRequest, setSendingRequest] = useState(false);
  const activatedRequest = requests.find(
    (r) => r.kind === 'auto_images' && r.status === 'activated'
  );
  const latestRequest = requests.find((r) => r.kind === 'auto_images');
  const activated = Boolean(activatedRequest);
  useEffect(() => {
    if (!isOpen || !orgId) return;
    try {
      return subscribeOrgServiceRequests(
        orgId,
        (items) => { setRequests(items); setRequestsError(''); },
        (err) => setRequestsError(err.message)
      );
    } catch {
      setRequestsError('تعذر تحميل حالة طلب الصور؛ يعمل بعد اكتمال نشر قواعد مِتجار المحدّثة.');
      return undefined;
    }
  }, [isOpen, orgId]);
  const [scope, setScope] = useState<Scope>('missing');
  const [phase, setPhase] = useState<Phase>('idle');
  const [done, setDone] = useState(0);
  const [total, setTotal] = useState(0);
  const [currentName, setCurrentName] = useState('');
  const [report, setReport] = useState<RunReport | null>(null);
  const stopRef = useRef(false);

  const withoutImage = products.filter((p) => productImageNeedsReplacement(p.imageDataUrl)).length;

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
    if (!activated) return; // paid gate: no free run
    // Snapshot: saving photos updates the products prop mid-run.
    const targets = products.filter(
      (p) => scope === 'all' || productImageNeedsReplacement(p.imageDataUrl)
    );
    stopRef.current = false;
    setPhase('running');
    setTotal(targets.length);
    setDone(0);
    setReport(null);

    const resultCache = new Map<string, ProductImageResult[]>();
    // Photos already saved in this run: similar products must not
    // all land on the identical image (محمد screenshot 2026-12-23).
    const usedPhotoIds = new Set<string>();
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
        // Per product+category, never per shared query: caching by
        // query made every similar product rotate through the first
        // product's list instead of its own matched alternatives.
        const cacheKey = `${categoryName ?? ''}|${product.name}`;
        let results = resultCache.get(cacheKey);
        if (!results) {
          results = await searchProductImages(product.name, categoryName);
          resultCache.set(cacheKey, results);
        }
        // Unused alternatives first, then the rest; try every
        // candidate, not just six. A product the Pexels library
        // covers NEVER falls back to the weaker live search: if
        // every curated photo fails to download it stays without a
        // photo and is named in the report — better than a branded
        // bottle, gloved hands, or a cartoon (محمد 2026-12-23).
        const ordered = [
          ...results.filter((r) => !usedPhotoIds.has(r.id)),
          ...results.filter((r) => usedPhotoIds.has(r.id)),
        ];
        let saved = false;
        for (const candidate of ordered) {
          if (stopRef.current) break;
          const imageUrl = await verifyImageUrl(candidate);
          if (!imageUrl) continue; // broken image: try the next one
          await onSaveImage(product, imageUrl);
          usedPhotoIds.add(candidate.id);
          saved = true;
          break;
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
    if (activatedRequest) {
      // One paid activation = one run; mark it used so it cannot be
      // re-run for free. Failure is reported, not hidden.
      try { await updateServiceRequestStatus(activatedRequest.id, 'used'); } catch { /* owner can close it */ }
    }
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
        'نبحث لكل منتج بصورته مع قسمه (مثل «عصير طبقات») من صور Pexels عالية الجودة، ونحفظها تلقائياً دون اختيار يدوي. إن لم توجد صورة مناسبة يبقى المنتج بلا صورة ويظهر في التقرير.',
        'We search a high-quality Pexels photo for each product and save it automatically. Products with no suitable photo stay without one and are named in the report.'
      )}
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-4">
        {phase === 'idle' && !activated && (
          <>
            <div className="rounded-xl border border-[#C9A227]/60 bg-[#FAF7F0] dark:bg-stone-800/50 p-4 space-y-2 text-sm leading-relaxed">
              <p className="font-black">
                {t(
                  language,
                  `هذه الخدمة بطلب مدفوع: ${AUTO_IMAGES_FEE_SAR} ر.س للتشغيل الواحد`,
                  `Paid service: ${AUTO_IMAGES_FEE_SAR} SAR per run`
                )}
              </p>
              <p className="text-stone-600 dark:text-stone-400">
                {t(
                  language,
                  'لأن التشغيل يبحث ويحفظ صورة لكل منتج، فيستهلك من حصة قراءات قاعدة البيانات اليومية للمنصة. سجّل الطلب هنا وأكمل الدفع واتساب، وصاحب مِتجار وحده يفعّله من لوحته لتشغيل واحد؛ لا يوجد تفعيل من حساب المؤسسة.',
                  'Each run consumes the daily database read quota. Record the request here, complete payment on WhatsApp, and only the METJAR owner activates it from his dashboard for one run.'
                )}
              </p>
              <p className="text-xs text-stone-500">
                {t(
                  language,
                  `منتجاتك الحالية: ${products.length} منتجاً، منها ${withoutImage} بلا صورة أو بصورة ثقيلة.`,
                  `Your products: ${products.length}, of which ${withoutImage} lack a light photo.`
                )}
              </p>
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-sm"
              >
                {t(language, 'إلغاء', 'Cancel')}
              </button>
              {latestRequest && (
                <p className="text-xs font-bold">
                  {t(language, 'حالة آخر طلب: ', 'Latest request: ')}
                  {latestRequest.status === 'pending'
                    ? t(language, 'بانتظار الدفع', 'Awaiting payment')
                    : latestRequest.status === 'approved'
                      ? t(language, 'بانتظار تفعيل صاحب مِتجار', 'Awaiting owner activation')
                      : latestRequest.status === 'used'
                        ? t(language, 'استُخدم — اطلب تشغيلاً جديداً', 'Used — request a new run')
                        : t(language, 'مرفوض — يمكنك الطلب مجدداً', 'Rejected — request again')}
                </p>
              )}
              {requestsError && <p className="text-xs text-rose-600">{requestsError}</p>}
              <button
                type="button"
                disabled={sendingRequest || !orgId || !userId}
                onClick={() => {
                  setSendingRequest(true);
                  void createServiceRequest({
                    orgId, kind: 'auto_images', amountSar: AUTO_IMAGES_FEE_SAR,
                    details: autoImagesRequestDetails(products.length), createdByUid: userId,
                  }).catch((err) => setRequestsError(err instanceof Error ? err.message : 'تعذر تسجيل الطلب'))
                    .finally(() => setSendingRequest(false));
                }}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#C9A227] text-[#171512] text-sm font-black disabled:opacity-40"
              >
                {sendingRequest ? t(language, 'جارٍ التسجيل...', 'Recording...') : t(language, `تسجيل طلب التشغيل (${AUTO_IMAGES_FEE_SAR} ر.س)`, `Record run request (${AUTO_IMAGES_FEE_SAR} SAR)`)}
              </button>
              <a
                href={autoImagesRequestUrl({
                  orgName: orgName || storeName || '—',
                  storeName: storeName || undefined,
                  productCount: products.length,
                })}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#171512] text-white text-sm font-semibold hover:bg-[#8A6508]"
              >
                <MessageCircle className="w-4 h-4" />
                {t(language, 'اطلب التفعيل واتساب', 'Request on WhatsApp')}
              </a>
            </div>
          </>
        )}

        {phase === 'idle' && activated && (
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
                    `المنتجات بلا صورة أو بصورة مضمّنة ثقيلة (${withoutImage}) — تُستبدل برابط خفيف`,
                    `Only products without a photo or with a heavy embedded one (${withoutImage}) — replaced by a light URL`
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
                'الصور من Pexels؛ تأكد من حق استخدامها تجارياً في متجرك. يمكنك إيقاف العملية في أي وقت، وما حُفظ يبقى محفوظاً.',
                'Photos come from Pexels; confirm commercial use in your store. You can stop anytime; saved photos stay saved.'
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
