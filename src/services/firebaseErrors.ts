/**
 * Arabic user-facing messages for Firebase Auth / Firestore failures.
 *
 * Every sign-in, linking, invitation and order-status path funnels its
 * errors through here so the UI never shows raw English or the JSON
 * blob produced by handleFirestoreError. The original Firebase error
 * code is preserved on the thrown Error (see toArabicFirebaseError) so
 * callers can still branch on it — notably auth/email-already-in-use,
 * which the invited-registration UI turns into "sign in instead".
 */

const FIREBASE_ERROR_MESSAGES_AR: Record<string, string> = {
  // --- Auth: popup / Google ---
  'auth/popup-closed-by-user': 'أُغلقت نافذة تسجيل الدخول قبل إكمالها. حاول مرة أخرى.',
  'auth/cancelled-popup-request': 'أُلغي طلب تسجيل الدخول. حاول مرة أخرى.',
  'auth/popup-blocked': 'حظر المتصفح نافذة تسجيل الدخول. اسمح بالنوافذ المنبثقة لهذا الموقع ثم حاول مجدداً.',
  'auth/unauthorized-domain': 'هذا النطاق غير مصرح به لتسجيل الدخول في Firebase. أضفه إلى النطاقات المسموحة ثم حاول مجدداً.',
  'auth/operation-not-allowed': 'طريقة تسجيل الدخول هذه غير مفعلة في Firebase.',
  'auth/account-exists-with-different-credential': 'يوجد حساب مسجل مسبقاً بطريقة دخول مختلفة لهذا البريد.',
  'auth/credential-already-in-use': 'بيانات الدخول هذه مرتبطة بحساب آخر بالفعل.',
  'auth/provider-already-linked': 'مزود الدخول هذا مربوط بحسابك بالفعل.',
  'auth/requires-recent-login': 'لأسباب أمنية، سجّل الخروج ثم الدخول مجدداً قبل تنفيذ هذا الإجراء.',
  // --- Auth: email / password ---
  'auth/invalid-credential': 'بيانات الدخول غير صحيحة. تحقق من البريد وكلمة المرور.',
  'auth/invalid-login-credentials': 'بيانات الدخول غير صحيحة. تحقق من البريد وكلمة المرور.',
  'auth/wrong-password': 'كلمة المرور غير صحيحة.',
  'auth/missing-password': 'أدخل كلمة المرور.',
  'auth/weak-password': 'كلمة المرور ضعيفة. اختر كلمة مرور من 8 أحرف فأكثر.',
  'auth/invalid-email': 'البريد الإلكتروني غير صحيح. تحقق من كتابته ثم حاول مجدداً.',
  'auth/missing-email': 'أدخل البريد الإلكتروني.',
  'auth/email-already-in-use': 'هذا البريد لديه حساب بالفعل. سجّل الدخول بكلمة مرورك الحالية أو عبر Google بنفس البريد.',
  'auth/user-not-found': 'لا يوجد حساب بهذا البريد.',
  'auth/user-disabled': 'تم تعطيل هذا الحساب من قبل الإدارة.',
  'auth/user-mismatch': 'بيانات الدخول لا تطابق الحساب المسجل حالياً.',
  'auth/invalid-user-token': 'انتهت صلاحية جلسة الدخول. سجّل الدخول مجدداً.',
  'auth/user-token-expired': 'انتهت صلاحية جلسة الدخول. سجّل الدخول مجدداً.',
  'auth/expired-action-code': 'انتهت صلاحية الرابط المرسل إليك. اطلب رابطاً جديداً ثم حاول مجدداً.',
  'auth/invalid-action-code': 'الرابط المرسل إليك غير صالح أو استُخدم من قبل. اطلب رابطاً جديداً.',
  // --- Auth / network / quota ---
  'auth/too-many-requests': 'محاولات كثيرة. انتظر قليلاً ثم حاول مجدداً.',
  'auth/network-request-failed': 'تعذر الاتصال بالشبكة. تحقق من اتصالك وحاول مجدداً.',
  'auth/quota-exceeded': 'تم تجاوز حد المحاولات المسموح مؤقتاً. انتظر قليلاً ثم حاول مجدداً.',
  'auth/internal-error': 'حدث خطأ داخلي أثناء المصادقة. حاول مرة أخرى بعد قليل.',
  // --- Firestore (bare codes) ---
  'permission-denied': 'رفضت قواعد Firestore تنفيذ هذا الإجراء. السبب غالباً أن القواعد المحدّثة لم تُنشر بعد أو أن صلاحيتك لا تشمل هذا الإجراء؛ بعد اكتمال نشر قواعد موقعي الإلكتروني أعد المحاولة.',
  unauthenticated: 'انتهت صلاحية جلسة الدخول. سجّل الدخول مجدداً.',
  unavailable: 'خدمة قاعدة البيانات غير متاحة مؤقتاً أو الاتصال متقطع. تحقق من اتصالك وحاول مجدداً.',
  'deadline-exceeded': 'استغرق الاتصال وقتاً طويلاً. تحقق من اتصالك وحاول مجدداً.',
  'not-found': 'السجل المطلوب غير موجود. حدّث الصفحة ثم حاول مجدداً.',
  'already-exists': 'هذا السجل موجود بالفعل.',
  'failed-precondition': 'تعذر تنفيذ الإجراء في الحالة الحالية للسجل. حدّث الصفحة ثم حاول مجدداً.',
  aborted: 'تعارض تنفيذ الإجراء مع تحديث آخر. حدّث الصفحة ثم حاول مجدداً.',
  cancelled: 'أُلغي تنفيذ الإجراء. حاول مرة أخرى.',
  'resource-exhausted': 'تم تجاوز حد الاستخدام اليومي لقاعدة البيانات مؤقتاً، فتعذر التحقق من الصلاحيات. حسابك وبياناتك سليمة؛ حاول لاحقاً بعد تجدد الحد اليومي.',
  internal: 'حدث خطأ داخلي في الخدمة. حاول مرة أخرى بعد قليل.',
  unknown: 'حدث خطأ غير متوقع. حاول مرة أخرى بعد قليل.',
};

/** Extracts a Firebase error code from an error object or its message. */
export function firebaseErrorCode(error: unknown): string | undefined {
  const err = error as { code?: unknown; message?: unknown } | null;
  if (typeof err?.code === 'string' && err.code) {
    // Firestore codes sometimes arrive prefixed ("firestore/resource-exhausted").
    return err.code.replace(/^firestore\//, '');
  }
  const message = typeof err?.message === 'string' ? err.message : '';
  // FirebaseError messages embed the code, e.g.
  // "Firebase: Error (auth/weak-password)." or "[code=permission-denied]".
  const authMatch = message.match(/auth\/[a-z0-9-]+/);
  if (authMatch) return authMatch[0];
  const codeMatch = message.match(/\[code=([a-z-]+)\]/);
  if (codeMatch) return codeMatch[1];
  if (message.includes('Missing or insufficient permissions')) return 'permission-denied';
  // handleFirestoreError wraps failures as JSON, losing .code; the inner
  // Firestore message still identifies quota/unavailable failures.
  if (/quota|resource[-_ ]exhausted|\b429\b/i.test(message)) return 'resource-exhausted';
  if (/client is offline|unavailable/i.test(message)) return 'unavailable';
  return undefined;
}

/**
 * Maps any Firebase/Auth/Firestore failure to a clear Arabic message.
 * Our own already-Arabic messages pass through untouched; unknown
 * errors use the caller's Arabic fallback — never raw English/JSON.
 */
export function mapAuthErrorToArabic(error: unknown, fallback: string): string {
  const code = firebaseErrorCode(error);
  if (code && FIREBASE_ERROR_MESSAGES_AR[code]) return FIREBASE_ERROR_MESSAGES_AR[code];
  const message = (error as { message?: unknown } | null)?.message;
  if (typeof message === 'string' && /[\u0600-\u06FF]/.test(message) && !message.startsWith('{')) {
    return message;
  }
  // Never swallow an unrecognized Firebase code into a bare generic
  // message: name the code so the real cause is visible and reportable.
  if (code) return `${fallback} (رمز الخطأ: ${code})`;
  return fallback;
}

/** Alias for non-auth call sites (Firestore writes, order status...). */
export const mapFirebaseErrorToArabic = mapAuthErrorToArabic;

export interface ArabicFirebaseError extends Error {
  code?: string;
}

/**
 * Wraps an error as an Error with an Arabic message while preserving
 * the original Firebase code on `.code` for programmatic handling.
 */
export function toArabicFirebaseError(error: unknown, fallback: string): ArabicFirebaseError {
  const wrapped = new Error(mapAuthErrorToArabic(error, fallback)) as ArabicFirebaseError;
  const code = firebaseErrorCode(error);
  if (code) wrapped.code = code;
  return wrapped;
}

export interface StagedError extends Error {
  code?: string;
  /** Arabic name of the step that failed, e.g. «إنشاء الطلب». */
  stageAr?: string;
}

/**
 * Tags a failure with the step that threw it, preserving the Firebase
 * code. A generic «permission-denied» toast cannot tell محمد (or us)
 * WHICH await the rules rejected; the stage can (POS sale still
 * denied after the isActiveUser rules publish, 2026-12-29 — the
 * denial had to be narrowed by reading code instead of one live
 * retry). Stage + code carry no sensitive data.
 */
export function tagErrorStage(error: unknown, stageAr: string): StagedError {
  const base = error instanceof Error ? error : new Error(String(error));
  const staged = base as StagedError;
  if (!staged.stageAr) staged.stageAr = stageAr;
  const code = firebaseErrorCode(error);
  if (code && !staged.code) staged.code = code;
  return staged;
}

/**
 * Our own already-Arabic diagnostic message (contains «مرحلة:»), or
 * undefined — raw Firebase English must never pass through this.
 */
export function stagedMessageAr(error: unknown): string | undefined {
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === 'string' && message.includes('مرحلة:') ? message : undefined;
}

export function errorStageAr(error: unknown): string | undefined {
  const stage = (error as { stageAr?: unknown } | null)?.stageAr;
  return typeof stage === 'string' && stage ? stage : undefined;
}

/** « (مرحلة: إنشاء الطلب — رمز الخطأ: permission-denied)» or ''. */
export function diagnosticSuffixAr(error: unknown, fallbackStageAr?: string): string {
  const stage = errorStageAr(error) ?? fallbackStageAr;
  const code = firebaseErrorCode(error);
  if (stage && code) return ` (مرحلة: ${stage} — رمز الخطأ: ${code})`;
  if (stage) return ` (مرحلة: ${stage})`;
  if (code) return ` (رمز الخطأ: ${code})`;
  return '';
}

/**
 * POS sale toast: stage + code ALWAYS lead the message, whatever
 * threw (eligibility, pricing, preflight, create, lifecycle) and
 * whatever the base message contains (محمد 2026-12-29 18:35: a
 * total sale breakage arrived with NO diagnostic, so the failing
 * await could not be named from the screenshot). A base that
 * already leads with its diagnostic is kept as-is; a diagnostic
 * buried later in the base does not suppress the leading one.
 */
export function posSaleErrorToastAr(error: unknown, fallbackStageAr: string): string {
  const base = stagedMessageAr(error)
    ?? mapAuthErrorToArabic(error, 'تعذر إتمام البيع؛ راجع السلة وخيارات المنتجات ثم حاول مجدداً.');
  if (base.trimStart().startsWith('(مرحلة:')) return base;
  const diagnostic = diagnosticSuffixAr(error, fallbackStageAr).trim();
  return diagnostic ? `${diagnostic} ${base}` : base;
}

/**
 * True when registration failed because the email already has an
 * account — detectable via the preserved code even though the message
 * shown to the user is Arabic.
 */
export function isEmailAlreadyInUseError(error: unknown): boolean {
  if (firebaseErrorCode(error) === 'auth/email-already-in-use') return true;
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === 'string' && message.includes('auth/email-already-in-use');
}

/** Last line of defence for toasts: never show raw English Firebase
 * errors (محمد screenshot 2026-12-26: "Missing or insufficient
 * permissions"). Arabic and ordinary English UI copy pass through. */
export function sanitizeUserMessage(message: string): string {
  // Legacy/raw pricing validation (محمد screenshot 2026-12-29):
  // 'for "الحجم" Select at least 1 option(s) from "بيتزا تونا" (got 0)'
  // must never reach the user in English, even from an old bundle.
  const selectMatch = message.match(/Select at (least|most) (\d+) (?:option|add-on)\(s\) from "([^"]*)" for "([^"]*)"/);
  if (selectMatch) {
    return selectMatch[1] === 'least'
      ? `اختر ${selectMatch[2]} على الأقل من «${selectMatch[3]}» لمنتج «${selectMatch[4]}» قبل الإضافة.`
      : `يمكنك اختيار ${selectMatch[2]} كحد أقصى من «${selectMatch[3]}» لمنتج «${selectMatch[4]}».`;
  }
  // Screenshot order: for "<group>" Select at least N option(s) from "<product>"
  const reversedMatch = message.match(/for "([^"]*)" Select at (least|most) (\d+) (?:option|add-on)\(s\) from "([^"]*)"/);
  if (reversedMatch) {
    return reversedMatch[2] === 'least'
      ? `اختر ${reversedMatch[3]} على الأقل من «${reversedMatch[1]}» لمنتج «${reversedMatch[4]}» قبل الإضافة.`
      : `يمكنك اختيار ${reversedMatch[3]} كحد أقصى من «${reversedMatch[1]}» لمنتج «${reversedMatch[4]}».`;
  }
  if (/^(Duplicate|Unknown|Invalid|Product not found|Cannot submit|Branch .* does not support)/.test(message)) {
    return 'تعذر إتمام الطلب بهذا الاختيار؛ راجع المنتج وخياراته ثم حاول مجدداً.';
  }
  if (message === 'Error' || message.includes('Missing or insufficient permissions')) {
    return FIREBASE_ERROR_MESSAGES_AR['permission-denied'] && message !== 'Error'
      ? FIREBASE_ERROR_MESSAGES_AR['permission-denied']
      : 'تعذر تنفيذ الإجراء. حاول مجدداً، وإن تكرر أخبر صاحب المنصة.';
  }
  const code = firebaseErrorCode(new Error(message));
  if (code && FIREBASE_ERROR_MESSAGES_AR[code] && !/[\u0600-\u06FF]/.test(message)) {
    return FIREBASE_ERROR_MESSAGES_AR[code];
  }
  return message;
}
