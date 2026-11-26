"use client";
import React, { useState, useEffect } from "react";
import { AppShell } from "@/components/AppShell";
import { LuqmaLogo } from "@/components/LuqmaLogo";
import { useLocale } from "@/components/LocaleProvider";
import { formatCurrency } from "@/lib/currency";
import { CreditCard, CheckCircle2, FileText, Shield, Printer, X, Plus } from "lucide-react";
import { ReportExportBar } from "@/components/ReportExportBar";
import { exportToExcel, exportToPdfReport } from "@/lib/export-reports";

export default function BillingConsolePage() {
  const { isAr } = useLocale();
  const [data, setData] = useState<{
    subscriptions: { id: number; restaurantId: number; planId: number; billingCycle: string; status: string; nextRenewalDate: string }[];
    restaurants: { id: number; nameAr: string; nameEn: string }[];
    plans: { id: number; nameAr: string; nameEn: string; monthlyPriceBhd: string; includedBranches: number }[];
    payments: { id: number; restaurantId: number; methodCode: string; amountBhd: string; referenceNumber: string; status: string }[];
    gateways: { methodCode: string; nameAr: string; mode: string; isEnabled: boolean; configJson?: Record<string, string> }[];
  }>({
    subscriptions: [{ id: 1, restaurantId: 1, planId: 3, billingCycle: "MONTHLY", status: "ACTIVE", nextRenewalDate: new Date(Date.now() + 30 * 86400000).toISOString() }],
    restaurants: [{ id: 1, nameAr: "مطعم الجودي", nameEn: "Jowdi Restaurant" }],
    plans: [{ id: 3, nameAr: "باقة السلاسل والمؤسسات", nameEn: "Enterprise Suite", monthlyPriceBhd: "185.000", includedBranches: 999 }],
    payments: [{ id: 1, restaurantId: 1, methodCode: "BANK_TRANSFER", amountBhd: "49.500", referenceNumber: "NBB-TR-77410", status: "UNDER_REVIEW" }],
    gateways: [
      { methodCode: "BENEFITPAY", nameAr: "بنفت بي (BenefitPay)", mode: "LIVE", isEnabled: true },
      { methodCode: "CARD_GATEWAY", nameAr: "البطاقات البنكية", mode: "SANDBOX", isEnabled: true },
      { methodCode: "BANK_TRANSFER", nameAr: "تحويل بنكي (IBAN)", mode: "LIVE", isEnabled: true },
      { methodCode: "CASH_MANUAL", nameAr: "دفع نقدي مباشر", mode: "LIVE", isEnabled: true },
    ],
  });
  const [showPlanModal, setShowPlanModal] = useState(false);
  const [editingGateway, setEditingGateway] = useState<{ methodCode: string; nameAr: string; mode: string; merchantId: string; apiKey: string; iban: string; webhookSecret: string } | null>(null);
  const [planForm, setPlanForm] = useState({ nameAr: "", nameEn: "", monthlyPriceBhd: "65", includedBranches: "3" });
  const [printSub, setPrintSub] = useState<{ nameAr: string; nameEn: string; planName: string; price: number } | null>(null);

  async function refresh() {
    const res = await fetch("/api/billing/subscriptions").catch(() => null);
    if (res && res.ok) {
      const json = await res.json();
      if (json.plans?.length) setData(json);
    }
  }

  useEffect(() => { refresh(); }, []);

  async function runSubAction(subscriptionId: number, action: string) {
    await fetch("/api/billing/subscriptions", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subscriptionId, action, days: action === "EXTEND_TRIAL" ? 14 : 30 }),
    }).catch(() => {});
    refresh();
  }

  async function toggleGateway(methodCode: string, currentMode: string) {
    await fetch("/api/billing/gateways", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ methodCode, mode: currentMode === "LIVE" ? "SANDBOX" : "LIVE" }),
    }).catch(() => {});
    refresh();
  }

  async function decidePayment(paymentId: number, decision: "APPROVE" | "REJECT") {
    await fetch("/api/billing/checkout", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paymentId, decision }),
    }).catch(() => {});
    refresh();
  }

  async function createPlan(e: React.FormEvent) {
    e.preventDefault();
    await fetch("/api/billing/plans", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(planForm) }).catch(() => {});
    setShowPlanModal(false);
    setPlanForm({ nameAr: "", nameEn: "", monthlyPriceBhd: "65", includedBranches: "3" });
    refresh();
  }

  return (
    <AppShell>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-xl font-bold text-[#091E36]">{isAr ? "لوحة الاشتراكات والفوترة والمدفوعات (Super Admin)" : "Platform Billing & Subscriptions Console"}</h1>
          <p className="text-xs text-slate-500">Live PostgreSQL · Plans CRUD · Receipt Approvals · BenefitPay · Bilingual BHD Invoices</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ReportExportBar
            onExportExcel={() =>
              exportToExcel(
                "luqma-saas-billing",
                [
                  { sheetName: "Subscriptions", rows: data.subscriptions },
                  { sheetName: "Payments", rows: data.payments },
                  { sheetName: "Plans", rows: data.plans },
                ],
                isAr
              )
            }
            onExportPdf={() =>
              exportToPdfReport({
                titleAr: "تقرير اشتراكات ومدفوعات منصة لقمة أوبريشن",
                titleEn: "Luqma SaaS Subscriptions & Payments Report",
                isAr, currency: "BHD",
                columns: [
                  { key: "id", label: "Sub ID" },
                  { key: "restaurantId", label: isAr ? "رقم المطعم" : "Restaurant ID" },
                  { key: "billingCycle", label: isAr ? "الدورة" : "Cycle" },
                  { key: "status", label: isAr ? "الحالة" : "Status" },
                  { key: "nextRenewalDate", label: isAr ? "تاريخ التجديد" : "Next Renewal" },
                ],
                rows: data.subscriptions,
              })
            }
          />
          <button onClick={() => setShowPlanModal(true)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#009B4D] text-white text-xs font-bold"><Plus className="w-4 h-4" /> باقة جديدة</button>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#091E36] text-white"><Shield className="w-4 h-4 text-[#F59500]" /> Moosameftah</span>
        </div>
      </div>

      {/* Payment Gateways */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 mb-6">
        <h2 className="text-sm font-bold text-[#091E36] mb-3 flex items-center gap-2"><CreditCard className="w-4 h-4 text-[#009B4D]" /> بوابات الدفع في البحرين (BHD)</h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          {data.gateways.map((gw) => (
            <div key={gw.methodCode} className="p-3 rounded-lg border bg-slate-50 space-y-2">
              <div className="flex justify-between font-bold"><span>{gw.nameAr}</span><CheckCircle2 className="w-4 h-4 text-[#009B4D]" /></div>
              <div className="flex items-center gap-1.5">
                <button onClick={() => toggleGateway(gw.methodCode, gw.mode)} className={`px-2 py-0.5 rounded font-bold ${gw.mode === "LIVE" ? "bg-emerald-100 text-[#009B4D]" : "bg-amber-100 text-amber-800"}`}>Mode: {gw.mode}</button>
                <button onClick={() => setEditingGateway({ methodCode: gw.methodCode, nameAr: gw.nameAr, mode: gw.mode, merchantId: gw.configJson?.merchantId || "", apiKey: gw.configJson?.apiKey || "", iban: gw.configJson?.iban || gw.configJson?.ibanAlias || "", webhookSecret: gw.configJson?.webhookSecret || "" })} className="px-2 py-0.5 rounded bg-[#091E36] text-white font-bold">إعدادات الربط والـ Webhook</button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Tenant Subscriptions */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 mb-6">
        <h2 className="text-sm font-bold text-[#091E36] mb-3 flex items-center gap-2"><FileText className="w-4 h-4 text-[#F59500]" /> اشتراكات المطاعم الحية</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-right tabular-nums">
            <thead className="bg-slate-50 border-b"><tr><th className="p-2">المطعم</th><th className="p-2">الباقة</th><th className="p-2">الحالة</th><th className="p-2">الإجمالي + 10% VAT</th><th className="p-2">التحكم</th></tr></thead>
            <tbody className="divide-y">
              {data.subscriptions.map((sub) => {
                const rest = data.restaurants.find((r) => r.id === sub.restaurantId);
                const plan = data.plans.find((p) => p.id === sub.planId);
                const price = Number(plan?.monthlyPriceBhd || 95);
                return (
                  <tr key={sub.id}>
                    <td className="p-2.5 font-bold">{rest?.nameAr || `Tenant #${sub.restaurantId}`}</td>
                    <td className="p-2.5">{plan?.nameAr || `Plan #${sub.planId}`}</td>
                    <td className="p-2.5"><span className="px-2 py-0.5 rounded-full bg-emerald-100 text-[#009B4D] font-bold">{sub.status}</span></td>
                    <td className="p-2.5 font-bold">{formatCurrency(price * 1.1, "BHD")}</td>
                    <td className="p-2.5 flex flex-wrap gap-1.5">
                      <button onClick={() => runSubAction(sub.id, "RENEW")} className="px-2 py-1 rounded bg-[#009B4D] text-white font-bold">+30d تجديد</button>
                      <button onClick={() => runSubAction(sub.id, "EXTEND_TRIAL")} className="px-2 py-1 rounded bg-sky-600 text-white font-bold">+14d تجربة</button>
                      <button onClick={() => runSubAction(sub.id, sub.status === "FROZEN" ? "UNFREEZE" : "FREEZE")} className="px-2 py-1 rounded bg-amber-100 text-amber-900 font-bold">{sub.status === "FROZEN" ? "فك التجميد" : "تجميد"}</button>
                      <button onClick={() => runSubAction(sub.id, "SUSPEND")} className="px-2 py-1 rounded bg-red-100 text-red-700 font-bold">إيقاف</button>
                      <button onClick={() => setPrintSub({ nameAr: rest?.nameAr || "", nameEn: rest?.nameEn || "", planName: plan?.nameAr || "", price })} className="px-2 py-1 rounded border inline-flex items-center gap-1"><Printer className="w-3 h-3" /> فاتورة</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Payment Receipts Verification Queue */}
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <h2 className="text-sm font-bold text-[#091E36] mb-3">مراجعة واعتماد إيصالات الدفع (BenefitPay / Bank Transfer)</h2>
        <div className="space-y-2 text-xs tabular-nums">
          {data.payments.map((p) => (
            <div key={p.id} className="flex flex-wrap justify-between items-center p-3 rounded-lg bg-slate-50 border">
              <span><strong>{p.referenceNumber}</strong> · {p.methodCode} · {formatCurrency(p.amountBhd, "BHD")} · Status: <strong>{p.status}</strong></span>
              {p.status === "UNDER_REVIEW" && (
                <div className="flex gap-1.5">
                  <button onClick={() => decidePayment(p.id, "APPROVE")} className="px-2.5 py-1 rounded bg-[#009B4D] text-white font-bold">اعتماد</button>
                  <button onClick={() => decidePayment(p.id, "REJECT")} className="px-2.5 py-1 rounded bg-red-600 text-white font-bold">رفض</button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Create Plan Modal */}
      {showPlanModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={createPlan} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3">
            <div className="flex justify-between items-center"><h3 className="font-bold text-[#091E36]">إنشاء باقة اشتراك جديدة (BHD)</h3><button type="button" onClick={() => setShowPlanModal(false)}><X className="w-4 h-4" /></button></div>
            <input required placeholder="اسم الباقة بالعربية" value={planForm.nameAr} onChange={(e) => setPlanForm({ ...planForm, nameAr: e.target.value })} className="w-full border rounded-lg px-3 py-2 text-xs" />
            <input required placeholder="Plan Name (EN)" value={planForm.nameEn} onChange={(e) => setPlanForm({ ...planForm, nameEn: e.target.value })} className="w-full border rounded-lg px-3 py-2 text-xs" />
            <div className="grid grid-cols-2 gap-2">
              <input required type="number" step="0.001" placeholder="Monthly BHD" value={planForm.monthlyPriceBhd} onChange={(e) => setPlanForm({ ...planForm, monthlyPriceBhd: e.target.value })} className="border rounded-lg px-3 py-2 text-xs" />
              <input required type="number" placeholder="Included Branches" value={planForm.includedBranches} onChange={(e) => setPlanForm({ ...planForm, includedBranches: e.target.value })} className="border rounded-lg px-3 py-2 text-xs" />
            </div>
            <button type="submit" className="w-full py-2 rounded-lg bg-[#009B4D] text-white text-xs font-bold">حفظ الباقة في قاعدة البيانات</button>
          </form>
        </div>
      )}

      {/* Printable Invoice Modal */}
      {printSub && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex justify-between border-b pb-3"><LuqmaLogo /><button onClick={() => setPrintSub(null)} className="no-print"><X className="w-5 h-5" /></button></div>
            <div className="text-xs tabular-nums"><strong>فاتورة ضريبية / SaaS Tax Invoice</strong> — {printSub.nameAr} ({printSub.nameEn})</div>
            <div className="text-xs border rounded p-3 space-y-1 tabular-nums">
              <div className="flex justify-between"><span>{printSub.planName}</span><span>{formatCurrency(printSub.price, "BHD")}</span></div>
              <div className="flex justify-between"><span>VAT 10%</span><span>{formatCurrency(printSub.price * 0.1, "BHD")}</span></div>
              <div className="flex justify-between font-bold border-t pt-1 text-[#009B4D]"><span>Total</span><span>{formatCurrency(printSub.price * 1.1, "BHD")}</span></div>
            </div>
            <button onClick={() => window.print()} className="no-print w-full py-2 rounded-lg bg-[#091E36] text-white text-xs font-bold">طباعة / Print PDF</button>
          </div>
        </div>
      )}

      {/* Real Payment Gateway & Webhook Configuration Modal */}
      {editingGateway && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-3 text-xs">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold text-sm text-[#091E36]">إعدادات الربط الفعلي: {editingGateway.nameAr}</h3>
              <button onClick={() => setEditingGateway(null)}><X className="w-4 h-4" /></button>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border font-mono text-[11px] dir-ltr text-left">
              <div className="text-slate-500 mb-1">Webhook Endpoint URL (انسخ هذا الرابط في لوحة Tap / BenefitPay):</div>
              <strong>{typeof window !== "undefined" ? `${window.location.origin}/api/webhooks/payment` : "/api/webhooks/payment"}</strong>
            </div>
            <input placeholder="Merchant ID / معرف التاجر" value={editingGateway.merchantId} onChange={(e) => setEditingGateway({ ...editingGateway, merchantId: e.target.value })} className="w-full border rounded-lg px-3 py-2" />
            <input placeholder="Live / Sandbox API Secret Key" value={editingGateway.apiKey} onChange={(e) => setEditingGateway({ ...editingGateway, apiKey: e.target.value })} className="w-full border rounded-lg px-3 py-2" />
            <input placeholder="IBAN / BenefitPay Alias" value={editingGateway.iban} onChange={(e) => setEditingGateway({ ...editingGateway, iban: e.target.value })} className="w-full border rounded-lg px-3 py-2" />
            <input placeholder="Webhook HMAC Secret (x-luqma-signature)" value={editingGateway.webhookSecret} onChange={(e) => setEditingGateway({ ...editingGateway, webhookSecret: e.target.value })} className="w-full border rounded-lg px-3 py-2" />
            <button
              onClick={async () => {
                await fetch("/api/billing/gateways", {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    methodCode: editingGateway.methodCode,
                    configJson: {
                      merchantId: editingGateway.merchantId,
                      apiKey: editingGateway.apiKey,
                      iban: editingGateway.iban,
                      webhookSecret: editingGateway.webhookSecret,
                    },
                  }),
                });
                setEditingGateway(null);
                refresh();
              }}
              className="w-full py-2.5 rounded-lg bg-[#009B4D] text-white font-bold"
            >
              حفظ مفاتيح الربط في قاعدة البيانات
            </button>
          </div>
        </div>
      )}
    </AppShell>
  );
}
