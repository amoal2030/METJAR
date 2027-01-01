import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Printer, QrCode } from 'lucide-react';
import type { Branch, Language } from '../../types/metjar';
import { t } from '../../utils/i18n';
import { storefrontUrl } from '../../utils/storefrontRouting';

/**
 * Menu QR (محمد 2026-12-27): the restaurant generates a QR for its
 * store or one branch (?branch= opens that branch), downloads an
 * elegant poster PNG in its identity, or prints it for the tables.
 * Generated locally in the browser — no external QR service.
 */
export const MenuQrCard: React.FC<{
  language: Language;
  storeName: string;
  storeSlug: string;
  branches: Branch[];
  showToast: (message: string, type: 'success' | 'error') => void;
}> = ({ language, storeName, storeSlug, branches, showToast }) => {
  const [branchId, setBranchId] = useState('');
  const [tableNumber, setTableNumber] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');

  const targetUrl = useMemo(() => {
    const base = storefrontUrl(storeSlug, window.location.origin);
    const params = new URLSearchParams();
    if (branchId) params.set('branch', branchId);
    const table = tableNumber.replace(/[^0-9]/g, '').slice(0, 3);
    if (table) params.set('table', table);
    const query = params.toString();
    return query ? `${base}?${query}` : base;
  }, [storeSlug, branchId, tableNumber]);
  const branchName = branches.find((b) => b.id === branchId)?.name ?? '';

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(targetUrl, {
      width: 720, margin: 2, errorCorrectionLevel: 'M',
      color: { dark: '#171512', light: '#FFFFFF' },
    }).then((url) => { if (!cancelled) setQrDataUrl(url); })
      .catch(() => { if (!cancelled) setQrDataUrl(''); });
    return () => { cancelled = true; };
  }, [targetUrl]);

  const downloadPoster = async () => {
    if (!qrDataUrl) return;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1080; canvas.height = 1400;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas');
      ctx.fillStyle = '#171512'; ctx.fillRect(0, 0, 1080, 1400);
      ctx.strokeStyle = '#C9A227'; ctx.lineWidth = 6;
      ctx.strokeRect(36, 36, 1008, 1328);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#C9A227';
      ctx.font = '900 64px system-ui, sans-serif';
      ctx.fillText(storeName.slice(0, 40), 540, 170, 920);
      ctx.fillStyle = '#FAF7F0';
      ctx.font = '700 44px system-ui, sans-serif';
      ctx.fillText(branchName ? `فرع ${branchName}` : 'امسح الرمز لعرض المنيو والطلب', 540, 250, 920);
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve(); img.onerror = () => reject(new Error('qr'));
        img.src = qrDataUrl;
      });
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath(); ctx.roundRect(190, 330, 700, 700, 48); ctx.fill();
      ctx.drawImage(img, 230, 370, 620, 620);
      ctx.fillStyle = '#FAF7F0';
      ctx.font = '700 40px system-ui, sans-serif';
      ctx.fillText('امسح بكاميرا جوالك', 540, 1150, 920);
      ctx.fillStyle = '#C9A227';
      ctx.font = '600 30px system-ui, sans-serif';
      ctx.fillText(targetUrl.replace(/^https?:\/\//, ''), 540, 1240, 940);
      ctx.fillStyle = '#8A8171';
      ctx.font = '600 26px system-ui, sans-serif';
      ctx.fillText('مدعوم بموقعي الإلكتروني', 540, 1310, 920);
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `qr-menu-${storeSlug}${branchName ? `-${branchName}` : ''}.png`;
      a.click();
      showToast(t(language, 'نُزّل ملصق QR؛ اطبعه وضعه على الطاولات.', 'QR poster downloaded; print it for your tables.'), 'success');
    } catch {
      showToast(t(language, 'تعذر إنشاء الملصق؛ جرّب زر الطباعة.', 'Could not build the poster; try printing.'), 'error');
    }
  };

  const printPoster = () => {
    if (!qrDataUrl) return;
    const win = window.open('', '_blank', 'noopener,noreferrer,width=700,height=900');
    if (!win) {
      showToast(t(language, 'اسمح بالنوافذ المنبثقة للطباعة، أو نزّل الملصق.', 'Allow pop-ups to print, or download the poster.'), 'error');
      return;
    }
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    win.document.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>QR ${esc(storeName)}</title>
<style>body{margin:0;font-family:system-ui,sans-serif;background:#171512;color:#FAF7F0;text-align:center}
.poster{border:4px solid #C9A227;margin:24px;padding:48px 24px}h1{color:#C9A227;font-size:44px;margin:0 0 8px}
p{font-size:24px;font-weight:700}.qr{background:#fff;border-radius:32px;padding:24px;display:inline-block;margin:24px 0}
.qr img{width:420px;height:420px}.url{color:#C9A227;font-size:18px;direction:ltr}.foot{color:#8A8171;font-size:15px}
@media print{body{background:#fff}.poster{background:#171512;-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style></head>
<body><div class="poster"><h1>${esc(storeName)}</h1><p>${branchName ? `فرع ${esc(branchName)}` : 'امسح الرمز لعرض المنيو والطلب'}</p>
<div class="qr"><img src="${qrDataUrl}" alt="QR"></div><p>امسح بكاميرا جوالك</p>
<p class="url">${esc(targetUrl.replace(/^https?:\/\//, ''))}</p><p class="foot">مدعوم بموقعي الإلكتروني</p></div>
<script>window.onload=()=>setTimeout(()=>window.print(),300)</script></body></html>`);
    win.document.close();
  };

  return (
    <section className="rounded-2xl border-2 border-[#C9A227]/60 bg-[#FAF7F0] p-5 dark:bg-stone-950">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-64 flex-1">
          <h3 className="flex items-center gap-2 text-base font-black">
            <QrCode className="h-5 w-5 text-[#8A6508] dark:text-[#C9A227]" />
            {t(language, 'رمز QR للمنيو', 'Menu QR code')}
          </h3>
          <p className="mt-1 text-sm leading-7 text-stone-500">
            {t(language,
              'اطبع الرمز وضعه على الطاولات أو عند المدخل؛ العميل يمسحه بكاميرا جواله فيفتح منيوك ويطلب مباشرة.',
              'Print the code for your tables or entrance; customers scan it to open your menu and order.')}
          </p>
          {branches.length > 1 && (
            <label className="mt-3 block text-xs font-bold">
              {t(language, 'رمز أي فرع؟', 'QR for which branch?')}
              <select value={branchId} onChange={(e) => setBranchId(e.target.value)}
                className="mt-1 block w-full max-w-xs rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-semibold dark:border-stone-700 dark:bg-stone-900">
                <option value="">{t(language, 'المتجر كاملاً (يختار العميل فرعه)', 'Whole store (customer picks branch)')}</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{t(language, `فرع ${b.name} فقط`, `${b.name} branch only`)}</option>
                ))}
              </select>
            </label>
          )}
          <label className="mt-3 block text-xs font-bold">
            {t(language, 'رقم الطاولة (اختياري — يفتح «نادِ النادل» برقمها)', 'Table number (optional — opens waiter call)')}
            <input value={tableNumber} onChange={(e) => setTableNumber(e.target.value)} inputMode="numeric"
              placeholder="7" aria-label="رقم الطاولة"
              className="mt-1 block w-full max-w-xs rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-semibold dark:border-stone-700 dark:bg-stone-900" />
          </label>
          <p dir="ltr" className="mt-3 break-all text-start text-xs font-semibold text-stone-500">{targetUrl}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={() => void downloadPoster()} disabled={!qrDataUrl}
              className="inline-flex items-center gap-2 rounded-lg bg-[#C9A227] px-4 py-2.5 text-sm font-black text-[#171512] disabled:opacity-50">
              <Download className="h-4 w-4" />{t(language, 'تنزيل ملصق QR', 'Download QR poster')}
            </button>
            <button type="button" onClick={printPoster} disabled={!qrDataUrl}
              className="inline-flex items-center gap-2 rounded-lg border-2 border-[#C9A227] px-4 py-2.5 text-sm font-black disabled:opacity-50">
              <Printer className="h-4 w-4" />{t(language, 'طباعة الملصق', 'Print poster')}
            </button>
          </div>
        </div>
        <div className="mx-auto rounded-3xl bg-[#171512] p-4 text-center shadow-lg">
          <p className="mb-2 max-w-44 truncate text-sm font-black text-[#C9A227]">{storeName}</p>
          {qrDataUrl
            ? <img src={qrDataUrl} alt={t(language, 'رمز QR للمنيو', 'Menu QR code')} className="h-44 w-44 rounded-2xl bg-white p-2" />
            : <div className="flex h-44 w-44 items-center justify-center rounded-2xl bg-white text-xs font-bold text-stone-500">{t(language, 'جارٍ إنشاء الرمز…', 'Generating…')}</div>}
          <p className="mt-2 text-xs font-bold text-[#FAF7F0]">{branchName ? t(language, `فرع ${branchName}`, `${branchName} branch`) : t(language, 'امسح لعرض المنيو', 'Scan for the menu')}</p>
        </div>
      </div>
    </section>
  );
};
