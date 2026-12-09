# سعي — Saعi

واجهة عربية RTL لمواقيت الصلاة والقبلة والقرآن الكريم والأذكار. التطبيق مجاني ويخزن التفضيلات وموضع القراءة على الجهاز.

## التشغيل المحلي

1. ثبّت Node.js 20.9 أو أحدث.
2. شغّل `npm install`.
3. شغّل `npm run dev` وافتح `http://localhost:3000`.

## البيانات والمصادر

- أوقات الصلاة محلياً بواسطة مكتبة [adhan-js](https://github.com/batoulapps/adhan-js)، المرخصة MIT.
- أوقات الصلاة الأساسية وبيانات السور والقراء من [UmmahAPI](https://ummahapi.com) مع حاسبة محلية أو بيانات ثابتة بديلة.
- نص القرآن العربي محفوظ محلياً في `public/data/quran-uthmani.json`. مصدره Tanzil Uthmani عبر [Quran API dataset](https://github.com/fawazahmed0/quran-api); النص محفوظ كما نُشر ولا يُنقّح. النص © Tanzil Project، مرخص CC BY 3.0 مع وجوب الإسناد والرابط.
- خط مصحف المدينة QCF v2 محمّل عند فتح كل صفحة عبر مسار محلي مخزّن مؤقتاً من [Quran Foundation fonts](https://verses.quran.foundation/fonts/quran/hafs/v2/woff2/). لا تُحزّم الخطوط الـ604 مع التطبيق: حجمها المقاس يقارب 98 MB. تبقى الصفحة الحالية وخط الصفحة التالية فقط ضمن تدفق التحميل، ويخزّنهما Service Worker عند الاستخدام. وفق متطلبات المشروع، الاستخدام المجاني غير التجاري فقط؛ راجع ترخيص مجمع الملك فهد قبل أي تحقيق للدخل.
- التفاسير العربية الأربعة تُحمّل آية واحدة عند الطلب من [spa5k/tafsir_api](https://github.com/spa5k/tafsir_api)، المرخص MIT.
- الأذكار من [HisnElMuslim](https://github.com/asellam/HisnElMuslim)، المرخص MIT. محفوظة محلياً مع نسخة الترخيص في `public/data/HisnElMuslim-LICENSE.md`.
- مواضع القراءة، الإعدادات، العلامات وتقدم الأذكار تبقى في تخزين المتصفح. صفحة الإعدادات تتيح نسخها واستعادتها كملف JSON.
- تصميم الواجهة مستند إلى ملفات Stitch المرفقة في مجلد `design/`.
- خطوط IBM Plex Sans Arabic وAmiri من Fontsource، بترخيص SIL Open Font License.

## الإسناد والتراخيص

- نموذج القرآن Tarteel AI: `tarteel-ai/whisper-base-ar-quran`، مرخص Apache-2.0.
- Whisper: مرخص MIT.
- Transformers.js: مرخص Apache-2.0.
- ONNX Runtime: مرخص MIT.

راجع إسنادات القرآن والأذكار والتفسير أعلاه. خط مصحف الملك فهد مخصص للاستخدام المجاني غير التجاري؛ يجب مراجعة الترخيص قبل أي تحقيق للدخل.
