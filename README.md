# Luqma Operations v9.0 (لقمة أوبريشن) — Branch-Manager-Exclusive Edit/Delete CRUD, Multi-Tenant Isolation, AI Forecasting & Excel/PDF Exports

## الجديد في الإصدار v9.0
- **حصر صلاحية التعديل (`PATCH`) والحذف (`DELETE`) لمدراء الفروع فقط (`BRANCH_MANAGER`)** (مع احتفاظ الحساب الجذري المحمي `Moosameftah` بالصلاحية الكاملة):
  - مسارات `PATCH` و `DELETE` محمية بـ `requireBranchManagerOrRoot()` لكل من: المنتجات (`/api/enterprise/products/[id]`)، الوصفات (`/api/enterprise/recipes/[id]`)، أوامر الشراء (`/api/inventory/purchasing/[id]`)، سجلات الجرد (`/api/inventory/counts/[id]`)، وسجلات الهدر (`/api/inventory/waste/[id]`).
  - إظهار أزرار التعديل والحذف في الواجهات لمدير الفرع فقط، مع تسجيل كل عملية تعديل أو حذف في `audit_logs`.

## التشغيل
```bash
npm install
cp .env.example .env.local
npm run db:push
npm run db:seed
npm run dev
```
