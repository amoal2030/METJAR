# نقل «موقعي الإلكتروني» إلى Cloudflare Pages وإخفاء ملفات GitHub

القرار (2027-01-02): Cloudflare Pages المجاني هو الأفضل — يقبل مستودعاً
خاصاً، نقل غير محدود، 500 بناء/شهر، حتى 100 دومين مخصص للمشروع.
Firebase Hosting بديل أضيق (حد نقل يومي صغير على Spark).

## ما جُهّز في الكود
- `npm run build:cloudflare`: بناء بمسار جذر `/` ثم
  `scripts/prepare-cloudflare.mjs` يعيد كتابة canonical/OG/sitemap/robots
  إلى `SITE_ORIGIN` (افتراضياً `https://mawqii.pages.dev`) ويحذف
  `404.html` لأن وجوده يعطّل رجوع SPA التلقائي في Cloudflare Pages.
- بناء GitHub Pages الحالي كما هو: مسار `/METJAR/` مع `404.html`.
- `wrangler.jsonc`: اسم المشروع `mawqii` ومجلد الإخراج `dist`.

## خطوات الإطلاق (بترتيب آمن — الرابط الحالي يعمل طوال الوقت)
1. إنشاء حساب Cloudflare باسم محمد (بريد amoal2030) — خطوته وحده:
   التسجيل وكلمة المرور وتأكيد البريد لا يقوم بها غيره.
2. Workers & Pages ← Create ← Pages ← Connect to Git ← GitHub،
   وتفويض مستودع `amoal2030/METJAR` فقط.
3. إعداد البناء: Production branch = `development`،
   Build command = `npm run build:cloudflare`، Output = `dist`.
4. متغيرات البيئة (نفس قيم GitHub Actions الحالية، وهي إعدادات عامة
   لا أسرار): `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`,
   `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`,
   `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`,
   `VITE_FIREBASE_DATABASE_ID`، وعند اختلاف اسم المشروع عن mawqii
   أضف `SITE_ORIGIN=https://<project>.pages.dev`.
5. بعد أول نشر: إضافة نطاق pages.dev إلى Firebase Auth ←
   Authorized domains، وإلا رفض دخول Google على الرابط الجديد.
6. اختبار حي على الرابط الجديد: هبوط، دخول مؤسسة (onlak)، متجر
   برستد ورابط مباشر وتحديث صفحة، إتمام طلب حتى قبل الإرسال،
   صفحات /restaurants/ و/pricing/، معاينة واتساب.
7. تحديث الروابط في الإعلانات والمنصة إلى الرابط الجديد.
8. فقط بعد نجاح الاختبار: جعل مستودع METJAR خاصاً من GitHub
   Settings ← Danger Zone. عندها يتوقف GitHub Pages (خطة مجانية)
   ويبقى Cloudflare يعمل من المستودع الخاص.
9. تحقق من الخارج: رابط المستودع لا يفتح لغير محمد، والموقع يعمل.

## حدود صريحة
- الكود المبني المضغوط يصل متصفح أي زائر كأي موقع؛ المخفي هو
  ملفات المصدر وتاريخها وبنية المشروع.
- لا أسرار في المستودع (فحص 2027-01-01)، وبيانات العملاء في
  Firestore بقواعد عزل.
- دومين المنصة ودومينات المؤسسات تُربط لاحقاً في نفس مشروع Pages
  (حتى 100 دومين) بشراء الدومين بقرار محمد وكلفته.
- لا دفع، لا Blaze، لا نشر قواعد في هذا النقل.
