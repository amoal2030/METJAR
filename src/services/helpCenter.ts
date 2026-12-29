import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type DocumentData,
} from 'firebase/firestore';
import { getFirebaseServices } from './firebaseClient';
import { mapFirebaseErrorToArabic } from './firebaseErrors';

/**
 * Help center (محمد 2026-12-27): built-in Arabic guides are always
 * available, even before the prepared helpArticles/helpRequests
 * Firestore rules are published. Owner-written articles and in-app
 * support requests use those collections; until the owner approves
 * publishing the rules to the موقعي الإلكتروني database only, saves fail
 * honestly and the UI falls back to WhatsApp.
 */

export const HELP_SUPPORT_WHATSAPP = '+966541821068';

export type HelpCategoryId =
  | 'start'
  | 'catalog'
  | 'orders'
  | 'templates'
  | 'subscription'
  | 'staff'
  | 'reports'
  | 'mobile'
  | 'payment'
  | 'hospital';

export interface HelpCategory {
  id: HelpCategoryId;
  labelAr: string;
  labelEn: string;
  hintAr: string;
}

export const HELP_CATEGORIES: HelpCategory[] = [
  { id: 'start', labelAr: 'البدء وفتح مؤسسة', labelEn: 'Getting started', hintAr: 'فتح الحساب والدخول وأول تجهيز' },
  { id: 'catalog', labelAr: 'المنتجات والفروع', labelEn: 'Products & branches', hintAr: 'إضافة المنتجات والصور والفروع' },
  { id: 'orders', labelAr: 'الطلبات', labelEn: 'Orders', hintAr: 'استقبال الطلب وتتبعه وتأكيده' },
  { id: 'templates', labelAr: 'القوالب والتخصيص', labelEn: 'Templates', hintAr: 'شكل المتجر وأقسامه وألوانه' },
  { id: 'subscription', labelAr: 'الاشتراك والتجربة والتعليق', labelEn: 'Subscription', hintAr: 'التجربة والباقات والتجديد' },
  { id: 'staff', labelAr: 'الموظفون والصلاحيات', labelEn: 'Staff & permissions', hintAr: 'دعوة الموظف وتحديد مهامه' },
  { id: 'reports', labelAr: 'التقارير', labelEn: 'Reports', hintAr: 'الطباعة وExcel والفترات' },
  { id: 'mobile', labelAr: 'طلب تطبيق جوال', labelEn: 'Mobile app', hintAr: 'طلب تطبيق لمتجرك' },
  { id: 'payment', labelAr: 'الدفع عند الاستلام', labelEn: 'Cash on delivery', hintAr: 'طريقة الدفع الحالية وتأكيد الطلب' },
  { id: 'hospital', labelAr: 'المستشفى والمواعيد', labelEn: 'Hospital & appointments', hintAr: 'الأقسام والأطباء والحجز' },
];

export type HelpArticleStatus = 'published' | 'draft';

export interface HelpArticle {
  id: string;
  categoryId: HelpCategoryId;
  title: string;
  summary: string;
  steps: string[];
  keywords: string;
  status: HelpArticleStatus;
  sortOrder: number;
  source: 'built_in' | 'owner';
  createdAt?: string;
  updatedAt?: string;
}

export interface HelpArticleInput {
  categoryId: HelpCategoryId;
  title: string;
  summary: string;
  stepsText: string;
  keywords: string;
  status: HelpArticleStatus;
  sortOrder: number;
}

export type HelpRequestStatus = 'new' | 'in_progress' | 'resolved';

export interface HelpRequestInput {
  name: string;
  contact: string;
  categoryId: HelpCategoryId;
  subject: string;
  message: string;
  context: string;
  orgId: string;
  storeSlug: string;
}

export interface HelpRequest extends HelpRequestInput {
  id: string;
  status: HelpRequestStatus;
  createdByUid: string | null;
  createdAt: string;
  updatedAt: string;
}

const article = (
  id: string,
  categoryId: HelpCategoryId,
  title: string,
  summary: string,
  steps: string[],
  keywords: string,
  sortOrder: number
): HelpArticle => ({
  id,
  categoryId,
  title,
  summary,
  steps,
  keywords,
  status: 'published',
  sortOrder,
  source: 'built_in',
});

export const BUILT_IN_HELP_ARTICLES: HelpArticle[] = [
  article('start-open-organization', 'start', 'كيف أفتح مؤسسة في موقعي الإلكتروني؟', 'اطلب فتح مؤسستك من مكان الدخول الواحد، وتبدأ التجربة المجانية بعد الاعتماد.', [
    'من الصفحة الرئيسية اضغط «افتح حساب مؤسستك» أو «عندك نشاط تجاري؟ افتح مؤسستك».',
    'املأ الاسم والبريد والجوال واسم المؤسسة والمتجر والمدينة ونوع النشاط والباقة.',
    'أرسل الطلب؛ سيصلك تأكيد، ويُراجع صاحب المنصة طلبك.',
    'عند الاعتماد تُنشأ مؤسستك ومتجرك وتبدأ تجربة مجانية 15 يوماً، وتصلك دعوة مدير المؤسسة.',
  ], 'فتح حساب مؤسسة تسجيل اشتراك جديد تجربة', 10),
  article('start-sign-in', 'start', 'كيف أسجل الدخول؟', 'مكان واحد للكل: بجوجل أو بالحساب، والمنصة تفتح لوحتك حسب نوع حسابك.', [
    'اضغط «تسجيل الدخول» في الصفحة الرئيسية.',
    'اختر «الدخول بجوجل» أو اكتب بريدك وكلمة المرور ثم «دخول».',
    'لا تختار نوع الحساب؛ موقعي الإلكتروني يعرف إن كنت عميلاً أو موظفاً أو مدير مؤسسة أو مدير منصة ويفتح مكانك.',
    'إن نسيت كلمة المرور اضغط «نسيت كلمة المرور؟» واتبع رابط بريدك.',
  ], 'دخول جوجل حساب كلمة مرور نسيت', 20),
  article('catalog-add-product', 'catalog', 'كيف أضيف منتجاً؟', 'أضف المنتج من لوحة المؤسسة وحدد في أي فرع يظهر.', [
    'ادخل لوحة مؤسستك وافتح «المنتجات» أو اسمها حسب نشاطك.',
    'اضغط إضافة منتج واكتب الاسم والسعر والوصف والتصنيف.',
    'اختر «كل الفروع» أو فرعاً محدداً فقط، ثم احفظ.',
    'افتح واجهة متجرك وتأكد أن المنتج ظاهر في الفرع الصحيح.',
  ], 'منتج إضافة سعر تصنيف فرع', 10),
  article('catalog-branches', 'catalog', 'كيف تعمل الفروع والمنتجات فيها؟', 'الفرع الإضافي يبدأ فارغاً حتى لا تظهر منتجات فرع في فرع آخر بالخطأ.', [
    'الفرع الأول يعمل مباشرة ضمن باقتك.',
    'الفرع الإضافي يُطلب من صاحب المنصة ويُفعَّل بعد الدفع حسب رسم الباقة.',
    'الفرع الجديد فارغ؛ زامِن منتجات فرع قائم إن أردت، أو فعّل منتجات محددة له.',
    'العميل يختار فرعه أولاً، ويرى منتجات وعروض ذلك الفرع.',
  ], 'فرع إضافي مزامنة فارغ منتجات فروع', 20),
  article('catalog-pos-import-areas', 'catalog', 'الكاشير POS واستيراد Excel وأحياء التوصيل', 'كاشير مدمج لكل نشاط بمزامنة مخزون، واستيراد منتجات جماعي، وأحياء توصيل بحد أدنى ورسوم.', [
    'افتح قسم الكاشير في لوحتك (اسمه حسب نشاطك: كاشير البقالة، كاشير المطعم، استقبال وفوترة للمستشفى).',
    'امسح الباركود بقارئ أو كاميرا أو ابحث بالاسم، وحدد الخصم والدفع نقدي أو بطاقة، ثم أتمم البيع واطبع الفاتورة.',
    'افتح وردية بعهدة الدرج، وأغلقها لطباعة ملخص النقدي والبطاقة والمتوقع في الدرج. المرتجع من فاتورة كاشير يعيد المنتج للمخزون.',
    'بيع الكاشير وتأكيد الطلبات أونلاين ينقصان المخزون المتتبع فوراً، فلا يُباع النافد. حدد مخزون كل منتج ووحدته (حبة/كرتون/كيلو/لتر) من نموذج المنتج.',
    'لاستيراد منتجات كثيرة: من الكاشير اختر ملف Excel أو CSV أو نزّل القالب، راجع الصفوف وصححها ثم احفظ؛ الموجود بالباركود يُحدَّث سعره وكميته.',
    'لأحياء التوصيل: أضف الحي وحداً أدنى ورسوماً واحفظ؛ يختار عميلك حيه عند الطلب.',
    'هذا كاشير موقعي الإلكتروني المدمج؛ ربط فودكس أو قيود أو رواء يحتاج API واتفاقاً لاحقاً.',
  ], 'كاشير POS بيع باركود مخزون مزامنة استيراد Excel أحياء توصيل وردية مرتجع', 30),
  article('orders-manage', 'orders', 'كيف أستقبل طلباً وأؤكده؟', 'راجع الطلب واتصل بالعميل عند الحاجة، ثم حرّك حالته خطوة خطوة.', [
    'افتح «الطلبات» في لوحة المؤسسة أو حساب الموظف المكلف بالفرع.',
    'افتح الطلب الجديد وراجع المنتجات والفرع وطريقة الاستلام أو التوصيل.',
    'أكّد الطلب قبل التحضير، خصوصاً مع الدفع عند الاستلام.',
    'حدّث الحالة: قيد التأكيد، قيد التحضير، جاهز أو خرج للتوصيل، ثم مكتمل.',
  ], 'طلب جديد تأكيد تحضير حالة عميل', 10),
  article('orders-track', 'orders', 'كيف يتابع العميل طلبه؟', 'يفتح العميل تتبع الطلب من المتجر ويرى حالته الحالية.', [
    'من واجهة المتجر اضغط «تتبع الطلب».',
    'سجّل الدخول بالحساب الذي طلبت به إن طُلب منك.',
    'اختر الطلب لترى حالته ورقمه وتفاصيله.',
    'إن تأخر الطلب تواصل مع فرع المتجر مباشرة.',
  ], 'تتبع طلب عميل حالة رقم', 20),
  article('templates-choose', 'templates', 'كيف أختار شكل متجري؟', 'الشكل العادي مجاني، والأشكال الممتازة تظهر للعميل بعد الدفع وتفعيل صاحب المنصة.', [
    'افتح «بيانات متجرك وشكله» ثم «اختر شكل متجرك».',
    'شاهد معاينة كل شكل واختر ما يناسب نشاطك.',
    'الشكل العادي يعمل بعد الحفظ مباشرة.',
    'الشكل الممتاز يُطلب واتساب، ولا يراه العميل إلا بعد الدفع وتفعيل صاحب المنصة.',
  ], 'قالب شكل تصميم ممتاز مجاني', 10),
  article('templates-customize', 'templates', 'كيف أخصّص القالب وأضيف أقساماً؟', 'اختر الأشكال وعدّل النصوص وأضف نبذة وخدمات وفريقاً وصوراً.', [
    'اختر القالب ثم افتح «خصّصه بنفسك».',
    'غيّر شكل الترويسة والواجهة وبطاقة المنتج والأزرار والألوان والخط.',
    'رتّب الأقسام وأظهر أو أخفِ ما تريد، وأضف بانراً أو قسم نص حر.',
    'من «أقسام موقعك» اكتب النبذة والخدمات والفريق والمرافق والأسئلة الشائعة.',
    'راجع المعاينة ثم احفظ وافتح متجرك للتأكد.',
  ], 'تخصيص ألوان خط أقسام نبذة خدمات فريق صور', 20),
  article('subscription-trial', 'subscription', 'كيف تعمل التجربة المجانية؟', 'تبدأ 15 يوماً عند اعتماد طلب فتح المؤسسة وإنشاء حسابها.', [
    'بعد الاعتماد يظهر عدّاد الأيام المتبقية في لوحة المؤسسة.',
    'تستخدم المنصة كاملة خلال التجربة حسب باقتك.',
    'قبل الانتهاء بثلاثة أيام يظهر تنبيه وزر تجديد واتساب.',
    'جدّد وادفع قبل النهاية حتى لا تُغلق مؤسستك.',
  ], 'تجربة مجانية 15 يوم باقة', 10),
  article('subscription-suspended', 'subscription', 'انتهى اشتراكي، ماذا يحدث؟', 'تُغلق المؤسسة وتظل تحت التعليق 30 يوماً وبياناتها محفوظة.', [
    'عند انتهاء التجربة أو الاشتراك تُغلق اللوحة والمتجر عن الاستخدام والطلبات.',
    'العميل يرى أن المؤسسة منتهية أو معلّقة مؤقتاً، ولا تظهر المنتجات.',
    'بياناتك محفوظة خلال التعليق 30 يوماً ولا تُحذف تلقائياً بعده.',
    'تواصل واتساب للتجديد والدفع، وبعد تفعيل صاحب المنصة يُعاد فتح مؤسستك.',
  ], 'انتهى اشتراك تعليق 30 يوم تجديد مغلقة', 20),
  article('staff-invite', 'staff', 'كيف أضيف موظفاً؟', 'ادعُ الموظف ببريده وحدد فرعه ومهامه قبل أن يدخل.', [
    'افتح «الموظفون» في لوحة المؤسسة واضغط إضافة أو دعوة موظف.',
    'اكتب اسمه وبريده واختر الفرع أو الفروع المكلف بها.',
    'حدد مهامه فقط، مثل استقبال الطلبات أو تغيير حالتها.',
    'يفعّل الموظف دعوته من مكان الدخول الواحد بالبريد نفسه.',
  ], 'موظف دعوة إضافة بريد', 10),
  article('staff-permissions', 'staff', 'كيف أعدّل مهام الموظف أو أحذفه؟', 'الموظف يرى مهامه وفروعه فقط، ويمكن إيقافه أو حذفه من المؤسسة.', [
    'افتح «الموظفون» ثم «تعديل الموظف ومهامه».',
    'عدّل الاسم والفروع والصلاحيات والحالة نشط أو موقوف، ثم احفظ.',
    'موظف الطلبات لا يرى المبيعات أو العملاء أو الفروع الأخرى إلا بصلاحيتها.',
    'لحذفه اضغط «حذف الموظف» وأكّد؛ سيفقد دخول لوحة المؤسسة فوراً.',
  ], 'صلاحيات مهام حذف موظف إيقاف فرع', 20),
  article('reports-periods', 'reports', 'كيف أعمل تقريراً يومياً أو شهرياً؟', 'اختر الفترة بضغطة واحدة وقارنها بالفترة السابقة.', [
    'افتح «التقارير» في لوحة المؤسسة.',
    'اختر اليوم أو أسبوعي أو شهري أو سنوي أو فترة مخصصة.',
    'صفِّ بالفرع أو الحالة أو طريقة الدفع إن أردت.',
    'راجع المبيعات والطلبات ومتوسط الطلب والإلغاءات وأفضل المنتجات وساعة الذروة.',
  ], 'تقرير يومي أسبوعي شهري سنوي مبيعات', 10),
  article('reports-export', 'reports', 'كيف أطبع التقرير أو أصدّره Excel؟', 'اطبع تقريراً نظيفاً أو نزّل ملف Excel متعدد الأوراق.', [
    'اختر فترة التقرير والفلاتر أولاً.',
    'اضغط «طباعة التقرير» لطباعة ملخص ورسوم وجداول بهوية مؤسستك.',
    'أو اضغط «تصدير Excel» لتنزيل ملف فيه الملخص والطلبات والمنتجات والعملاء والفروع.',
    'الأرقام من طلباتك الحقيقية فقط؛ إن قلّت بيانات الفترة سيظهر ذلك بصدق.',
  ], 'طباعة اكسل excel تصدير تقرير', 20),
  article('mobile-request', 'mobile', 'كيف أطلب تطبيق جوال لمتجري؟', 'اطلب التطبيق من لوحتك، ويُنشر باسم متجرك في حساب مطوّر موقعي الإلكتروني.', [
    'افتح «طلب تطبيق جوال» في لوحة المؤسسة.',
    'اختر أندرويد أو آيفون أو الاثنين، واكتب اسم التطبيق ووصفه وملاحظاتك.',
    'أرسل الطلب وتابع حالته: بانتظار الاتفاق والدفع، ثم التغليف والنشر، ثم نُشر.',
    'لا تحتاج حساب مطوّر خاصاً؛ رسوم الخدمة السنوية تُحدد عند الطلب واتساب.',
  ], 'تطبيق جوال اندرويد ايفون نشر', 10),
  article('mobile-status', 'mobile', 'أين أتابع حالة طلب التطبيق؟', 'حالة الطلب ظاهرة في قسم طلب تطبيق جوال بلوحة المؤسسة.', [
    'افتح «طلب تطبيق جوال».',
    'سترى إن كان الطلب بانتظار الاتفاق والدفع أو قيد التغليف والنشر أو نُشر.',
    'إن احتجت تعديل الاسم أو الأيقونة أو الوصف تواصل واتساب قبل النشر.',
  ], 'حالة تطبيق نشر تغليف', 20),
  article('payment-cod', 'payment', 'كيف يعمل الدفع عند الاستلام؟', 'العميل يطلب ويدفع عند الاستلام أو التوصيل، والمؤسسة تؤكد الطلب قبل التحضير.', [
    'يختار العميل منتجاته وفرعه ويؤكد الطلب.',
    'يصل الطلب إلى المؤسسة بحالة جديد ودفع عند الاستلام.',
    'تؤكد المؤسسة الطلب والسعر والتوفر قبل التحضير.',
    'يدفع العميل عند الاستلام من الفرع أو عند وصول التوصيل.',
  ], 'دفع عند الاستلام كاش طلب', 10),
  article('payment-electronic', 'payment', 'هل يوجد دفع إلكتروني؟', 'الدفع الإلكتروني الحقيقي غير مفعّل بعد؛ المتاح حالياً الدفع عند الاستلام.', [
    'بوابة ميسر مجهزة في لوحة المؤسسة بوضع اختبار لا يخصم من العميل.',
    'لا تعتمد على محاكاة الدفع كأنها مبلغ مستلم.',
    'تفعيل الدفع الحقيقي يحتاج خادماً آمناً وقرار صاحب المنصة لاحقاً.',
    'حتى ذلك الحين أكّد كل طلب قبل التحضير واعتمد الدفع عند الاستلام.',
  ], 'دفع الكتروني مدى ابل باي ميسر بوابة', 20),
  article('hospital-setup', 'hospital', 'كيف أجهّز موقع مستشفى؟', 'الأقسام هي التصنيفات، والأطباء هم المنتجات، والحجز داخل الطلبات.', [
    'اختر نوع النشاط مستشفى من بيانات المؤسسة.',
    'أضف الأقسام من «الأقسام»، ثم الأطباء من «الأطباء» واربط كل طبيب بقسمه.',
    'من «أقسام موقعك» اكتب النبذة والخدمات والمرافق ومعرض الصور والتواصل والطوارئ.',
    'المريض يبحث عن الطبيب ويحجز من الموقع، بلا سلة أو منتجات.',
  ], 'مستشفى اقسام اطباء موقع', 10),
  article('hospital-booking', 'hospital', 'أين تصل طلبات حجز المواعيد؟', 'تصل إلى «الطلبات» في تبويب المواعيد والحجز، وإلى واتساب الفرع.', [
    'افتح «الطلبات» في لوحة المستشفى.',
    'اختر تبويب «مواعيد وحجز» بجانب طلبات المتجر.',
    'راجع اسم المريض والطبيب والتاريخ والوقت ورسالتها.',
    'أكّد الحجز أو ألغه، وتواصل مع المريض واتساب عند الحاجة؛ التأكيد النهائي من المستشفى.',
  ], 'حجز موعد مريض طبيب طلبات', 20),
];

export function normalizeHelpText(value: string): string {
  return value
    .toLocaleLowerCase('ar')
    .normalize('NFKD')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[إأآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
    .trim();
}

export function mergeHelpArticles(custom: HelpArticle[]): HelpArticle[] {
  const byId = new Map<string, HelpArticle>();
  for (const item of BUILT_IN_HELP_ARTICLES) byId.set(item.id, item);
  for (const item of custom) {
    if (item.status === 'published') byId.set(item.id, item);
  }
  return [...byId.values()].sort(
    (a, b) =>
      HELP_CATEGORIES.findIndex((c) => c.id === a.categoryId) -
        HELP_CATEGORIES.findIndex((c) => c.id === b.categoryId) ||
      a.sortOrder - b.sortOrder ||
      a.title.localeCompare(b.title, 'ar')
  );
}

export function searchHelpArticles(
  articles: HelpArticle[],
  queryText: string,
  categoryId: HelpCategoryId | 'all'
): HelpArticle[] {
  const tokens = normalizeHelpText(queryText).split(' ').filter(Boolean);
  return articles.filter((item) => {
    if (categoryId !== 'all' && item.categoryId !== categoryId) return false;
    if (tokens.length === 0) return true;
    const category = HELP_CATEGORIES.find((c) => c.id === item.categoryId);
    const haystack = normalizeHelpText(
      [item.title, item.summary, item.keywords, category?.labelAr ?? '', ...item.steps].join(' ')
    );
    return tokens.every((token) => haystack.includes(token));
  });
}

export function validateHelpArticle(input: HelpArticleInput): string | null {
  if (!HELP_CATEGORIES.some((c) => c.id === input.categoryId)) return 'اختر قسم المقال.';
  if (input.title.trim().length < 3 || input.title.trim().length > 140)
    return 'اكتب عنواناً واضحاً بين 3 و140 حرفاً.';
  if (input.summary.trim().length < 5 || input.summary.trim().length > 500)
    return 'اكتب ملخصاً قصيراً بين 5 و500 حرف.';
  const steps = input.stepsText.split('\n').map((s) => s.trim()).filter(Boolean);
  if (steps.length === 0 || steps.length > 20) return 'اكتب خطوة واحدة على الأقل، وكل خطوة في سطر.';
  if (steps.some((s) => s.length > 500)) return 'إحدى الخطوات طويلة؛ اختصرها إلى 500 حرف.';
  if (input.keywords.trim().length > 300) return 'الكلمات المفتاحية طويلة؛ اختصرها.';
  if (!Number.isFinite(input.sortOrder) || input.sortOrder < 0 || input.sortOrder > 9999)
    return 'ترتيب المقال غير صحيح.';
  return null;
}

export function validateHelpRequest(input: HelpRequestInput): string | null {
  if (input.name.trim().length < 2 || input.name.trim().length > 120) return 'اكتب اسمك.';
  const contact = input.contact.trim();
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact);
  const isPhone = /^\+?[0-9\s-]{9,18}$/.test(contact);
  if (!isEmail && !isPhone) return 'اكتب بريداً صحيحاً أو رقم جوال صحيحاً للتواصل.';
  if (!HELP_CATEGORIES.some((c) => c.id === input.categoryId)) return 'اختر قسم المساعدة.';
  if (input.subject.trim().length < 3 || input.subject.trim().length > 140)
    return 'اكتب عنواناً قصيراً لطلبك.';
  if (input.message.trim().length < 5 || input.message.trim().length > 2000)
    return 'اشرح المشكلة في 5 أحرف على الأقل وبحد أقصى 2000 حرف.';
  return null;
}

export function helpWhatsAppUrl(input?: Partial<HelpRequestInput>): string {
  const category = HELP_CATEGORIES.find((c) => c.id === input?.categoryId)?.labelAr;
  const lines = [
    'السلام عليكم، أحتاج مساعدة في موقعي الإلكتروني.',
    input?.name ? `الاسم: ${input.name}` : '',
    category ? `القسم: ${category}` : '',
    input?.subject ? `العنوان: ${input.subject}` : '',
    input?.message ? `التفاصيل: ${input.message}` : '',
    input?.context ? `من: ${input.context}` : '',
    input?.contact ? `وسيلة التواصل: ${input.contact}` : '',
  ].filter(Boolean);
  return `https://wa.me/${HELP_SUPPORT_WHATSAPP.replace('+', '')}?text=${encodeURIComponent(lines.join('\n'))}`;
}

function requireDb() {
  const services = getFirebaseServices();
  if (!services) throw new Error('تعذر الاتصال بقاعدة البيانات.');
  return services.db;
}

const asString = (value: unknown): string => (typeof value === 'string' ? value : '');

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  return asString(value);
}

export function helpArticleFromFirestore(id: string, data: DocumentData): HelpArticle {
  const d = data as Record<string, unknown>;
  const categoryId = HELP_CATEGORIES.some((c) => c.id === d.categoryId)
    ? (d.categoryId as HelpCategoryId)
    : 'start';
  return {
    id,
    categoryId,
    title: asString(d.title),
    summary: asString(d.summary),
    steps: asString(d.stepsText).split('\n').map((s) => s.trim()).filter(Boolean),
    keywords: asString(d.keywords),
    status: d.status === 'draft' ? 'draft' : 'published',
    sortOrder: typeof d.sortOrder === 'number' ? d.sortOrder : 100,
    source: 'owner',
    createdAt: timestampToIso(d.createdAt),
    updatedAt: timestampToIso(d.updatedAt),
  };
}

const RULES_HINT =
  'مقالات المساعدة الإضافية وطلبات الدعم داخل المنصة تعمل بعد نشر قواعد موقعي الإلكتروني المحدّثة بإذن صاحب المنصة على قاعدة موقعي الإلكتروني فقط.';

export function subscribePublishedHelpArticles(
  onData: (items: HelpArticle[]) => void,
  onError: (error: Error) => void
): () => void {
  const db = requireDb();
  const q = query(collection(db, 'helpArticles'), where('status', '==', 'published'));
  // One read per page open, not a live listener: help articles change
  // rarely and every storefront visitor would otherwise hold a
  // subscription against the free Firestore quota.
  let cancelled = false;
  getDocs(q)
    .then((snap) => {
      if (!cancelled) onData(snap.docs.map((d) => helpArticleFromFirestore(d.id, d.data())));
    })
    .catch((err) => {
      if (!cancelled) onError(new Error(mapFirebaseErrorToArabic(err, RULES_HINT)));
    });
  return () => { cancelled = true; };
}

export function subscribeAllHelpArticles(
  onData: (items: HelpArticle[]) => void,
  onError: (error: Error) => void
): () => void {
  const db = requireDb();
  const q = query(collection(db, 'helpArticles'), orderBy('updatedAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => helpArticleFromFirestore(d.id, d.data()))),
    (err) => onError(new Error(mapFirebaseErrorToArabic(err, RULES_HINT)))
  );
}

export async function saveHelpArticle(
  input: HelpArticleInput,
  createdByUid: string,
  existingId?: string
): Promise<string> {
  const invalid = validateHelpArticle(input);
  if (invalid) throw new Error(invalid);
  const db = requireDb();
  const ref = existingId ? doc(db, 'helpArticles', existingId) : doc(collection(db, 'helpArticles'));
  const fields = {
    categoryId: input.categoryId,
    title: input.title.trim(),
    summary: input.summary.trim(),
    stepsText: input.stepsText.split('\n').map((s) => s.trim()).filter(Boolean).join('\n'),
    keywords: input.keywords.trim(),
    status: input.status,
    sortOrder: input.sortOrder,
  };
  try {
    if (existingId) {
      await updateDoc(ref, { ...fields, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        id: ref.id,
        ...fields,
        createdByUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    throw new Error(mapFirebaseErrorToArabic(error, `تعذر حفظ مقال المساعدة. ${RULES_HINT}`));
  }
  return ref.id;
}

export async function deleteHelpArticle(id: string): Promise<void> {
  try {
    await deleteDoc(doc(requireDb(), 'helpArticles', id));
  } catch (error) {
    throw new Error(mapFirebaseErrorToArabic(error, 'تعذر حذف مقال المساعدة.'));
  }
}

export function helpRequestFromFirestore(id: string, data: DocumentData): HelpRequest {
  const d = data as Record<string, unknown>;
  return {
    id,
    name: asString(d.name),
    contact: asString(d.contact),
    categoryId: HELP_CATEGORIES.some((c) => c.id === d.categoryId)
      ? (d.categoryId as HelpCategoryId)
      : 'start',
    subject: asString(d.subject),
    message: asString(d.message),
    context: asString(d.context),
    orgId: asString(d.orgId),
    storeSlug: asString(d.storeSlug),
    status: (['new', 'in_progress', 'resolved'].includes(d.status as string)
      ? d.status
      : 'new') as HelpRequestStatus,
    createdByUid: typeof d.createdByUid === 'string' ? d.createdByUid : null,
    createdAt: timestampToIso(d.createdAt),
    updatedAt: timestampToIso(d.updatedAt),
  };
}

export async function submitHelpRequest(
  input: HelpRequestInput,
  createdByUid: string | null
): Promise<string> {
  const invalid = validateHelpRequest(input);
  if (invalid) throw new Error(invalid);
  const db = requireDb();
  const ref = doc(collection(db, 'helpRequests'));
  try {
    await setDoc(ref, {
      id: ref.id,
      name: input.name.trim(),
      contact: input.contact.trim(),
      categoryId: input.categoryId,
      subject: input.subject.trim(),
      message: input.message.trim(),
      context: input.context.trim().slice(0, 200),
      orgId: input.orgId.trim().slice(0, 128),
      storeSlug: input.storeSlug.trim().slice(0, 128),
      status: 'new',
      createdByUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    throw new Error(
      mapFirebaseErrorToArabic(
        error,
        'تعذر تسجيل طلب المساعدة داخل المنصة الآن. أرسله واتساب حتى يصلك الدعم.'
      )
    );
  }
  return ref.id;
}

export function subscribeHelpRequests(
  onData: (items: HelpRequest[]) => void,
  onError: (error: Error) => void
): () => void {
  const db = requireDb();
  const q = query(collection(db, 'helpRequests'), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => helpRequestFromFirestore(d.id, d.data()))),
    (err) => onError(new Error(mapFirebaseErrorToArabic(err, RULES_HINT)))
  );
}

export async function updateHelpRequestStatus(
  id: string,
  status: HelpRequestStatus
): Promise<void> {
  try {
    await updateDoc(doc(requireDb(), 'helpRequests', id), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    throw new Error(mapFirebaseErrorToArabic(error, 'تعذر تحديث حالة طلب المساعدة.'));
  }
}
