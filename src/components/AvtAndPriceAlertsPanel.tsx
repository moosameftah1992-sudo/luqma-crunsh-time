"use client";
import React, { useState, useEffect, useCallback } from "react";
import { useLocale } from "@/components/LocaleProvider";
import { formatCurrency } from "@/lib/currency";
import { ReportExportBar } from "@/components/ReportExportBar";
import { exportToExcel, exportToPdfReport } from "@/lib/export-reports";
import { AlertTriangle, TrendingUp, Lock } from "lucide-react";

interface AvtItem {
  productId: number;
  sku: string;
  nameAr: string;
  nameEn: string;
  unit: string;
  unitCostBhd: number;
  openingQty: number;
  purchasedQty: number;
  closingQty: number;
  actualUsageQty: number;
  theoreticalUsageQty: number;
  varianceQty: number;
  varianceValueBhd: number;
  variancePct: number;
  severity: "CRITICAL" | "WARNING" | "OK";
}

interface PriceAlert {
  id: number;
  sku: string;
  nameAr: string;
  nameEn: string;
  unit: string;
  previousCostBhd: number;
  newCostBhd: number;
  changePct: number;
  estimatedMonthlyImpactBhd: number;
  changedAt: string;
}

export function AvtAndPriceAlertsPanel() {
  const { isAr, currency } = useLocale();
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [avtItems, setAvtItems] = useState<AvtItem[]>([]);
  const [totalVarBhd, setTotalVarBhd] = useState(0);
  const [priceAlerts, setPriceAlerts] = useState<PriceAlert[]>([]);
  const [lockMsg, setLockMsg] = useState("");

  const loadData = useCallback(async () => {
    const [avtRes, creepRes] = await Promise.all([
      fetch(`/api/reports/avt-variance?month=${month}`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch("/api/reports/price-creep?thresholdPct=5").then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);
    if (avtRes?.topVarianceItems) {
      setAvtItems(avtRes.topVarianceItems);
      setTotalVarBhd(avtRes.totalVarianceBhd || 0);
    }
    if (creepRes?.alerts) {
      setPriceAlerts(creepRes.alerts);
    }
  }, [month]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function closeAndLockPeriod() {
    const res = await fetch("/api/inventory/post-up", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ periodMonth: month }),
    });
    if (res.ok) {
      setLockMsg(
        isAr
          ? `تم إغلاق وقفل الفترة المخزنية لشهر (${month}) رسمياً وترحيل الرصيد الختامي كافتتاحي للشهر القادم.`
          : `Inventory period (${month}) is now officially CLOSED & LOCKED, and closing stock rolled over.`
      );
      loadData();
    } else {
      const err = await res.json().catch(() => ({}));
      setLockMsg(isAr ? (err.errorAr || err.error || "تعذر إغلاق الفترة") : (err.errorEn || err.error || "Failed to close period"));
    }
  }

  return (
    <div className="space-y-5 text-xs">
      {/* 1. Vendor Price Creep Red Alerts (> 5% Increase) */}
      {priceAlerts.length > 0 && (
        <div className="p-4 rounded-xl border-2 border-red-300 bg-red-50 space-y-2.5">
          <div className="font-bold text-sm text-red-800 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-red-600" />
            {isAr
              ? `تنبيهات ارتفاع أسعار الموردين (Vendor Price Creep — أكثر من 5%): ${priceAlerts.length} صنف`
              : `Vendor Price Creep Alerts (>5% Increase): ${priceAlerts.length} item(s)`}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 tabular-nums">
            {priceAlerts.map((al) => (
              <div key={al.id} className="p-2.5 rounded-lg bg-white border border-red-200 flex justify-between items-center gap-2">
                <div>
                  <div className="font-bold text-[#091E36]">{isAr ? al.nameAr : al.nameEn} ({al.sku})</div>
                  <div className="text-[11px] text-slate-600">
                    {formatCurrency(al.previousCostBhd, currency)} → <strong className="text-red-700">{formatCurrency(al.newCostBhd, currency)}</strong> / {al.unit}
                  </div>
                </div>
                <div className="text-left">
                  <span className="px-2 py-0.5 rounded-full bg-red-600 text-white font-bold">+{al.changePct}%</span>
                  <div className="text-[10px] text-red-700 font-bold mt-1">
                    {isAr ? "الأثر الشهري:" : "Monthly Impact:"} +{formatCurrency(al.estimatedMonthlyImpactBhd, currency)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 2. Top 10 Variance Items (Item-Level Actual vs Theoretical AvT) + Period Lock Button */}
      <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-3">
        <div className="flex flex-wrap justify-between items-center gap-3">
          <div>
            <h3 className="font-bold text-sm text-[#091E36] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#F59500]" />
              {isAr
                ? `تقرير أعلى 10 أصناف فرقاً (الفعلي مقابل النظري AvT) — ${month}`
                : `Top 10 Variance Items (Actual vs. Theoretical AvT) — ${month}`}
            </h3>
            <p className="text-[11px] text-slate-500">
              {isAr
                ? `إجمالي فروقات الأصناف: ${formatCurrency(totalVarBhd, currency)} (مرتبة من الأكبر خسارة إلى الأقل)`
                : `Total Item Variance: ${formatCurrency(totalVarBhd, currency)} (Sorted by highest loss)`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="border rounded-lg px-2.5 py-1.5 bg-slate-50 font-bold" />
            <button onClick={closeAndLockPeriod} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#091E36] text-white font-bold">
              <Lock className="w-3.5 h-3.5 text-[#F59500]" />
              {isAr ? `إغلاق وقفل شهر ${month}` : `Close & Lock ${month}`}
            </button>
            <ReportExportBar
              compact
              onExportExcel={() => exportToExcel(`luqma-top-avt-${month}`, [{ sheetName: "Top Variance AvT", rows: avtItems as unknown as Record<string, string | number | boolean | null | undefined>[] }, { sheetName: "Price Creep Alerts", rows: priceAlerts as unknown as Record<string, string | number | boolean | null | undefined>[] }], isAr)}
              onExportPdf={() =>
                exportToPdfReport({
                  titleAr: `تقرير أعلى 10 أصناف فرقاً (AvT) — ${month}`,
                  titleEn: `Top 10 Variance Items (AvT) — ${month}`,
                  isAr, currency,
                  columns: [
                    { key: "sku", label: "SKU" },
                    { key: isAr ? "nameAr" : "nameEn", label: isAr ? "الصنف" : "Item" },
                    { key: "actualUsageQty", label: isAr ? "الاستهلاك الفعلي" : "Actual Usage" },
                    { key: "theoreticalUsageQty", label: isAr ? "الاستهلاك النظري" : "Theoretical Usage" },
                    { key: "varianceQty", label: isAr ? "الفرق (كمية)" : "Var Qty" },
                    { key: "varianceValueBhd", label: isAr ? "قيمة الفرق (BHD)" : "Var Value (BHD)" },
                  ],
                  rows: avtItems as unknown as Record<string, string | number | boolean | null | undefined>[],
                })
              }
            />
          </div>
        </div>

        {lockMsg && <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 font-bold text-amber-900">{lockMsg}</div>}

        <div className="overflow-x-auto border rounded-lg">
          <table className="w-full text-xs text-right tabular-nums">
            <thead className="bg-slate-50 border-b">
              <tr>
                <th className="p-2">{isAr ? "الصنف" : "Raw Material"}</th>
                <th className="p-2">{isAr ? "الافتتاحي" : "Opening"}</th>
                <th className="p-2">{isAr ? "المشتريات" : "Purchases"}</th>
                <th className="p-2">{isAr ? "الختامي" : "Closing"}</th>
                <th className="p-2">{isAr ? "الاستهلاك الفعلي" : "Actual Usage"}</th>
                <th className="p-2">{isAr ? "الاستهلاك النظري" : "Theoretical"}</th>
                <th className="p-2">{isAr ? "الفرق (كمية)" : "Var Qty"}</th>
                <th className="p-2">{isAr ? "قيمة الفرق" : "Var Value"}</th>
                <th className="p-2">{isAr ? "الحالة" : "Status"}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {avtItems.map((item) => (
                <tr key={item.productId} className={item.severity === "CRITICAL" ? "bg-red-50/40" : ""}>
                  <td className="p-2 font-bold">{isAr ? item.nameAr : item.nameEn} <span className="text-slate-400 font-normal">({item.unit})</span></td>
                  <td className="p-2">{item.openingQty}</td>
                  <td className="p-2">{item.purchasedQty}</td>
                  <td className="p-2">{item.closingQty}</td>
                  <td className="p-2 font-bold text-[#091E36]">{item.actualUsageQty}</td>
                  <td className="p-2 text-slate-600">{item.theoreticalUsageQty}</td>
                  <td className={`p-2 font-bold ${item.varianceQty > 0 ? "text-red-600" : "text-[#009B4D]"}`}>{item.varianceQty}</td>
                  <td className={`p-2 font-bold ${item.varianceValueBhd > 0 ? "text-red-600" : "text-[#009B4D]"}`}>{formatCurrency(item.varianceValueBhd, currency)}</td>
                  <td className="p-2">
                    <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${item.severity === "CRITICAL" ? "bg-red-600 text-white" : item.severity === "WARNING" ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-[#009B4D]"}`}>
                      {item.severity}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}