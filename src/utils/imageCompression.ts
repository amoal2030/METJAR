/**
 * Inline images (store logo, product photo, banner) are stored as data
 * URLs inside Firestore documents, and firestore.rules caps each one at
 * 500,000 characters. A raw phone photo is several megabytes, so every
 * upload is downscaled/re-encoded in the browser until it fits, and a
 * clear Arabic error is shown when even aggressive compression cannot
 * make it fit — instead of a raw permission-denied at save time.
 */
export const MAX_IMAGE_DATA_URL_CHARS = 500_000;

export type ImageKind = 'logo' | 'product' | 'banner';

const KIND_LABEL_AR: Record<ImageKind, string> = {
  logo: 'صورة الشعار',
  product: 'صورة المنتج',
  banner: 'صورة البنر',
};

/** Longest edge (px) each kind ever needs on the storefront. */
export const IMAGE_MAX_DIMENSION: Record<ImageKind, number> = {
  logo: 384,
  product: 800,
  banner: 1280,
};

/**
 * Compression TARGET per kind, far below the 500k rules cap: every
 * embedded image is re-read with its document on each catalog load,
 * and Firestore read units scale with document size — 188 products
 * with near-cap images exhausted the daily quota twice. Manual
 * uploads aim for these sizes; automatic photos save URLs instead.
 */
export const IMAGE_TARGET_CHARS: Record<ImageKind, number> = {
  logo: 60_000,
  product: 90_000,
  banner: 160_000,
};

export function imageTooLargeMessage(kind: ImageKind): string {
  return `${KIND_LABEL_AR[kind]} كبيرة جداً؛ تعذر تصغيرها بما يكفي للحفظ (الحد الأقصى نحو 375 كيلوبايت بعد الضغط). جرّب صورة أصغر أو أبسط.`;
}

/** Throws the Arabic message above when a data URL exceeds the rules cap. */
export const MAX_IMAGE_UPLOAD_BYTES = 10 * 1024 * 1024;
export function isSafeImageUrl(value: string | null | undefined): boolean {
  if (!value) return false;
  if (/^data:image\/(png|jpeg|webp);base64,/i.test(value)) return value.length <= MAX_IMAGE_DATA_URL_CHARS;
  try { return new URL(value).protocol === 'https:'; } catch { return false; }
}
export function assertImageDataUrlFits(
  dataUrl: string | null,
  kind: ImageKind
): void {
  if (dataUrl !== null && dataUrl.length > MAX_IMAGE_DATA_URL_CHARS) {
    throw new Error(imageTooLargeMessage(kind));
  }
  if (dataUrl !== null && !isSafeImageUrl(dataUrl)) {
    throw new Error('رابط الصورة غير آمن؛ استخدم صورة مرفوعة أو رابط https فقط.');
  }
}

/** Scale (width, height) down so the longest edge is at most maxDimension. */
export function scaledDimensions(
  width: number,
  height: number,
  maxDimension: number
): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 1, height: 1 };
  const longest = Math.max(width, height);
  if (longest <= maxDimension) return { width, height };
  const ratio = maxDimension / longest;
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  };
}

/**
 * Encoding attempts, best quality first. Each step shrinks the longest
 * edge and/or lowers quality; the first result within the cap wins.
 * Pure so the regression tests can pin the ladder.
 */
export function compressionSteps(
  maxDimension: number
): Array<{ maxDimension: number; quality: number }> {
  const steps: Array<{ maxDimension: number; quality: number }> = [];
  let dimension = maxDimension;
  for (const quality of [0.85, 0.72, 0.6, 0.48, 0.36]) {
    steps.push({ maxDimension: dimension, quality });
    dimension = Math.max(160, Math.round(dimension * 0.75));
  }
  steps.push({ maxDimension: 160, quality: 0.3 });
  return steps;
}

function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('تعذر فتح الصورة؛ تأكد أنها ملف صورة صالح.'));
    img.src = src;
  });
}

/**
 * Compresses an uploaded image file to a data URL that fits the
 * 500k-character Firestore cap. WebP is preferred (keeps logo
 * transparency); browsers without WebP encoding fall back to JPEG on a
 * white background, and PNG sources that already fit are kept as-is.
 */
export async function compressImageFile(
  file: File,
  kind: ImageKind
): Promise<string> {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') {
    throw new Error('الملف المختار ليس صورة آمنة. اختر JPG أو PNG أو WebP.');
  }
  if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
    throw new Error('الصورة أكبر من 10 ميغابايت؛ اختر صورة أصغر.');
  }
  return compressImageBlob(file, kind);
}

/**
 * Same compression for a manually uploaded image blob. Automatic
 * product photos no longer pass through here: they save the source
 * URL, because embedded bytes exhausted the Firestore read quota.
 */
export async function compressImageBlob(
  blob: Blob,
  kind: ImageKind
): Promise<string> {
  if (!blob.type.startsWith('image/') || blob.type === 'image/svg+xml' || blob.size > MAX_IMAGE_UPLOAD_BYTES) {
    throw new Error('تعذر تنزيل الصورة المختارة؛ جرّب صورة أخرى أصغر.');
  }
  const original = await readFileAsDataUrl(blob);
  const img = await loadImage(original);
  const sourceWidth = img.naturalWidth || img.width;
  const sourceHeight = img.naturalHeight || img.height;
  if (!sourceWidth || !sourceHeight) {
    throw new Error('تعذر قراءة أبعاد الصورة؛ جرّب صورة أخرى.');
  }
  // Already small enough and not oversized: keep the original bytes
  // (preserves PNG transparency exactly).
  if (
    original.length <= IMAGE_TARGET_CHARS[kind] &&
    Math.max(sourceWidth, sourceHeight) <= IMAGE_MAX_DIMENSION[kind]
  ) {
    return original;
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error(imageTooLargeMessage(kind));

  let smallestWithinCap: string | null = null;
  for (const step of compressionSteps(IMAGE_MAX_DIMENSION[kind])) {
    const { width, height } = scaledDimensions(sourceWidth, sourceHeight, step.maxDimension);
    canvas.width = width;
    canvas.height = height;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const webp = canvas.toDataURL('image/webp', step.quality);
    // Browsers without WebP encoding silently return PNG instead.
    if (webp.startsWith('data:image/webp')) {
      if (webp.length <= IMAGE_TARGET_CHARS[kind]) return webp;
      if (webp.length <= MAX_IMAGE_DATA_URL_CHARS && !smallestWithinCap) {
        smallestWithinCap = webp;
      }
    }
    // JPEG fallback: flatten transparency onto white first.
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'source-over';
    const jpeg = canvas.toDataURL('image/jpeg', step.quality);
    if (jpeg.length <= IMAGE_TARGET_CHARS[kind]) return jpeg;
    if (jpeg.length <= MAX_IMAGE_DATA_URL_CHARS && !smallestWithinCap) {
      smallestWithinCap = jpeg;
    }
  }
  // Target missed but rules cap met: keep the smallest acceptable
  // result rather than failing the upload outright.
  if (smallestWithinCap) return smallestWithinCap;
  throw new Error(imageTooLargeMessage(kind));
}
