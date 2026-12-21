# Bank App

**Bank App** هو مشروع جديد ومستقل (تطبيق بنكي)، غير مرتبط بأي مشروع آخر.

مبني بـ Next.js + TypeScript + Tailwind CSS.

## التشغيل

```bash
npm install
npm run dev
```

ثم افتح http://localhost:3000

## Live mode (Lightspark sandbox)

صفحة `#live` تفتح حساباً حقيقياً في بيئة التجربة عند Lightspark، وتصدر بطاقة Visa افتراضية، وتجرّب الشراء والتجميد. كل الفلوس تجريبية.

- المفاتيح تبقى في السيرفر فقط: `GRID_CLIENT_ID` و `GRID_CLIENT_SECRET` (انظر `.env.example`).
- `APP_PASSCODE` اختياري: رمز يطلبه التطبيق قبل استعمال الوضع الحي.
- الدول المقبولة حالياً في التجربة: السعودية، المكسيك، البرازيل، تشيلي، كندا.
