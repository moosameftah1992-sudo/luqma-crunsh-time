export type Locale = "ar" | "en";

export const dictionaries = {
  ar: {
    brandName: "لقمة - عمليات التشغيل",
    brandSubtitle: "حلول وعمليات المطاعم",
    opsPortal: "لقمة - عمليات التشغيل",
    enterprisePortal: "لقمة - الإدارة المركزية",
    billingPortal: "الاشتراكات والفوترة",
    insightsPortal: "لقمة - التقارير والذكاء",
    posPortal: "مركز ربط نقاط البيع",
    kdsPortal: "شاشة المطبخ (KDS)",
    mobilePortal: "تطبيقات الجوال والملصقات",
    protectedSuperAdmin: "المدير العام للمنصة",
    syncPosNow: "مزامنة المبيعات الآن",
  },
  en: {
    brandName: "Luqma operation",
    brandSubtitle: "Restaurant Solutions & Operations",
    opsPortal: "Luqma operation",
    enterprisePortal: "Luqma Central Management",
    billingPortal: "Billing & Subscriptions",
    insightsPortal: "Luqma Insights & APIs",
    posPortal: "POS Integration Hub",
    kdsPortal: "Luqma Kitchen (KDS)",
    mobilePortal: "Mobile, Teamworx & Labels",
    protectedSuperAdmin: "Platform Super Admin",
    syncPosNow: "Sync POS Sales Now",
  },
} as const;
