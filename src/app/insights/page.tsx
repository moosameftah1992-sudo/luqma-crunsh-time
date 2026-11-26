"use client";
import React, { useState, useEffect, useCallback } from "react";
import { AppShell } from "@/components/AppShell";
import { AiForecastPanel } from "@/components/AiForecastPanel";
import { useLocale } from "@/components/LocaleProvider";
import { formatCurrency } from "@/lib/currency";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from "recharts";
import { Download, Key, Terminal, Plus, Award, UtensilsCrossed } from "lucide-react";
import { ReportExportBar } from "@/components/ReportExportBar";
import { exportToExcel, exportToPdfReport } from "@/lib/export-reports";

interface ScorecardRow {
  branchId: number;
  code: string;
  nameAr: string;
  nameEn: string;
  salesBhd: number;
  purchasesBhd: number;
  laborBhd: number;
  wasteBhd: number;
  foodCostPct: number;
  laborPct: number;
  primeCostPct: number;
  estimatedProfitBhd: number;
  status: "GREEN" | "AMBER" | "RED" | "NO_SALES";
}

interface DishChannelRow {
  recipeId: number;
  code: string;
  nameAr: string;
  nameEn: string;
  sellingPriceBhd: number;
  recipeCostBhd: number;
  packagingBhd: number;
  dineInProfitBhd: number;
  dineInMarginPct: number;
  talabatProfitBhd: number;
  keetaProfitBhd: number;
  jahezProfitBhd: number;
  ahlanProfitBhd: number;
  suggestedDeliveryPriceBhd: number;
  status: "HEALTHY" | "LOW_MARGIN" | "LOSS";
}

export default function LuqmaInsightsPage() {
  const { isAr, currency } = useLocale();
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [packagingBhd, setPackagingBhd] = useState("0.150");
  const [scorecard, setScorecard] = useState<ScorecardRow[]>([]);
  const [dishes, setDishes] = useState<DishChannelRow[]>([]);
  const [commRates, setCommRates] = useState({ talabatPct: 25, keetaPct: 20, jahezPct: 22, ahlanPct: 20 });
  const [keys, setKeys] = useState<{ id: number; label: string; keyPrefix: string }[]>([]);
  const [newKeyLabel, setNewKeyLabel] = useState("");
  const [apiOutput, setApiOutput] = useState("");

  const loadExecutiveData = useCallback(async () => {
    const [scRes, chRes, kRes] = await Promise.all([
      fetch(`/api/reports/branch-scorecard?month=${month}`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch(`/api/reports/channel-profitability?packagingBhd=${packagingBhd}`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch("/api/developer/keys").then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);
    if (scRes?.scorecard) setScorecard(scRes.scorecard);
    if (chRes?.dishes) {
      setDishes(chRes.dishes);
      if (chRes.commissions) setCommRates(chRes.commissions);
    }
    if (kRes?.apiKeys) setKeys(kRes.apiKeys);
  }, [month, packagingBhd]);

  useEffect(() => {
    loadExecutiveData();
  }, [loadExecutiveData]);

  async function generateKey() {
    await fetch("/api/developer/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: newKeyLabel || "ERP Accounting Key" }),
    });
    setNewKeyLabel("");
    loadExecutiveData();
  }

  function exportJsonStream() {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), month, scorecard, dishes }, null, 2)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `luqma-executive-${month}.json`; a.click();
  }

  async function testEndpoint() {
    const res = await fetch("/api/operations/overview").catch(() => null);
    if (res && res.ok) setApiOutput(JSON.stringify(await res.json(), null, 2).slice(0, 800));
  }

  return (
    <AppShell>
      <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
        <div>
          <h1 className="text-xl font-bold text-[#091E36]">
            {isAr ? "Ù„Ù‚Ù…Ø© - Ù„ÙˆØ­Ø© Ø§Ù„Ù…Ø¯ÙŠØ± Ø§Ù„Ø¥Ù‚Ù„ÙŠÙ…ÙŠ ÙˆØ§Ù„ØªÙ‚Ø§Ø±ÙŠØ± ÙˆØ§Ù„Ø°ÙƒØ§Ø¡" : "Luqma Executive Regional Manager Dashboard & BI"}
          </h1>
          <p className="text-xs text-slate-500">
            {isAr ? "Ù…Ù‚Ø§Ø±Ù†Ø© Ø§Ù„ÙØ±ÙˆØ¹ (Prime Cost %) + Ø±Ø¨Ø­ÙŠØ© ÙƒÙ„ Ø·Ø¨Ù‚ Ø­Ø³Ø¨ Ù‚Ù†ÙˆØ§Øª Ø§Ù„ØªÙˆØµÙŠÙ„ + Ø§Ù„ØªÙ†Ø¨Ø¤ Ø¨Ø§Ù„Ø·Ù„Ø¨ Ø¨Ø§Ù„Ø°ÙƒØ§Ø¡ Ø§Ù„Ø§ØµØ·Ù†Ø§Ø¹ÙŠ" : "Multi-Branch Prime Cost Scorecard + Dish Channel Profitability + AI Demand Forecast"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="border rounded-lg px-2.5 py-1.5 text-xs bg-white font-bold" />
          <ReportExportBar
            onExportExcel={() =>
              exportToExcel(
                `luqma-executive-${month}`,
                [
                  { sheetName: "Branch Prime Cost", rows: scorecard as unknown as Record<string, string | number | boolean | null | undefined>[] },
                  { sheetName: "Channel Profitability", rows: dishes as unknown as Record<string, string | number | boolean | null | undefined>[] },
                ],
                isAr
              )
            }
            onExportPdf={() =>
              exportToPdfReport({
                titleAr: `ØªÙ‚Ø±ÙŠØ± Ù…Ù‚Ø§Ø±Ù†Ø© Ø§Ù„ÙØ±ÙˆØ¹ Ø§Ù„ØªÙ†ÙÙŠØ°ÙŠ (Prime Cost Scorecard) â€” ${month}`,
                titleEn: `Multi-Branch Prime Cost Scorecard â€” ${month}`,
                isAr, currency,
                columns: [
                  { key: isAr ? "nameAr" : "nameEn", label: isAr ? "Ø§Ù„ÙØ±Ø¹" : "Branch" },
                  { key: "salesBhd", label: isAr ? "Ø§Ù„Ù…Ø¨ÙŠØ¹Ø§Øª (BHD)" : "Sales (BHD)" },
                  { key: "foodCostPct", label: "Food Cost %" },
                  { key: "laborPct", label: "Labor %" },
                  { key: "primeCostPct", label: "Prime Cost %" },
                  { key: "status", label: isAr ? "Ø§Ù„ØªÙ‚ÙŠÙŠÙ…" : "Status" },
                ],
                rows: scorecard as unknown as Record<string, string | number | boolean | null | undefined>[],
              })
            }
          />
          <button onClick={exportJsonStream} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#009B4D] text-white text-xs font-bold">
            <Download className="w-3.5 h-3.5" /> JSON
          </button>
        </div>
      </div>

      {/* 1. MULTI-BRANCH PRIME COST SCORECARD & CHARTS */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 mb-6 space-y-4">
        <div className="flex flex-wrap justify-between items-center gap-2">
          <h2 className="text-sm font-bold text-[#091E36] flex items-center gap-2">
            <Award className="w-4 h-4 text-[#F59500]" />
            {isAr ? `Ù„ÙˆØ­Ø© Ù…Ù‚Ø§Ø±Ù†Ø© Ø§Ù„ÙØ±ÙˆØ¹ Ø§Ù„ØªÙ†ÙÙŠØ°ÙŠØ© (Prime Cost Scorecard) â€” ${month}` : `Multi-Branch Prime Cost Scorecard â€” ${month}`}
          </h2>
          <div className="text-[11px] flex gap-2 font-bold">
            <span className="px-2 py-0.5 rounded bg-emerald-100 text-[#009B4D]">â‰¤ 55% {isAr ? "Ù…Ù…ØªØ§Ø²" : "Optimal"}</span>
            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900">55%â€“62% {isAr ? "Ø§Ù†ØªØ¨Ø§Ù‡" : "Watch"}</span>
            <span className="px-2 py-0.5 rounded bg-red-600 text-white">&gt; 62% {isAr ? "Ø®Ø·Ø±" : "Action Needed"}</span>
          </div>
        </div>

        <div className="overflow-x-auto border rounded-lg">
          <table className="w-full text-xs text-right tabular-nums">
            <thead className="bg-[#091E36] text-white">
              <tr>
                <th className="p-2.5">{isAr ? "Ø§Ù„ÙØ±Ø¹" : "Branch"}</th>
                <th className="p-2.5">{isAr ? "Ø§Ù„Ù…Ø¨ÙŠØ¹Ø§Øª" : "Sales"}</th>
                <th className="p-2.5">Food Cost %</th>
                <th className="p-2.5">Labor %</th>
                <th className="p-2.5">Prime Cost %</th>
                <th className="p-2.5">{isAr ? "Ø§Ù„Ù‡Ø¯Ø±" : "Waste"}</th>
                <th className="p-2.5">{isAr ? "Ø§Ù„Ø±Ø¨Ø­ Ø§Ù„ØªØ´ØºÙŠÙ„ÙŠ Ø§Ù„ØªÙ‚Ø¯ÙŠØ±ÙŠ" : "Est. Operating Profit"}</th>
                <th className="p-2.5">{isAr ? "Ø§Ù„ØªÙ‚ÙŠÙŠÙ…" : "Status"}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {scorecard.map((b) => (
                <tr key={b.branchId} className={b.status === "RED" ? "bg-red-50/50" : ""}>
                  <td className="p-2.5 font-bold text-[#091E36]">{isAr ? b.nameAr : b.nameEn}</td>
                  <td className="p-2.5 font-bold">{formatCurrency(b.salesBhd, currency)}</td>
                  <td className="p-2.5">{b.foodCostPct}%</td>
                  <td className="p-2.5">{b.laborPct}%</td>
                  <td className="p-2.5 font-bold text-sm">{b.primeCostPct}%</td>
                  <td className="p-2.5 text-red-600">{formatCurrency(b.wasteBhd, currency)}</td>
                  <td className={`p-2.5 font-bold ${b.estimatedProfitBhd >= 0 ? "text-[#009B4D]" : "text-red-600"}`}>{formatCurrency(b.estimatedProfitBhd, currency)}</td>
                  <td className="p-2.5">
                    <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${b.status === "GREEN" ? "bg-emerald-100 text-[#009B4D]" : b.status === "AMBER" ? "bg-amber-100 text-amber-900" : b.status === "RED" ? "bg-red-600 text-white" : "bg-slate-100 text-slate-600"}`}>
                      {b.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {scorecard.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
            <div dir="ltr" className="w-full min-w-0 border rounded-xl p-3 bg-slate-50/50">
              <div className="text-xs font-bold text-[#091E36] mb-2 text-center">
                {isAr ? "Ù†Ø³Ø¨ Ø§Ù„ØªÙƒÙ„ÙØ© Ø§Ù„Ø£Ø³Ø§Ø³ÙŠØ© Ù„ÙƒÙ„ ÙØ±Ø¹ (Food % / Labor % / Prime Cost %)" : "Branch Cost Ratios (Food % / Labor % / Prime Cost %)"}
              </div>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={scorecard}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey={isAr ? "nameAr" : "nameEn"} fontSize={12} />
                  <YAxis fontSize={12} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="foodCostPct" name="Food Cost %" fill="#009B4D" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="laborPct" name="Labor %" fill="#F59500" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="primeCostPct" name="Prime Cost %" fill="#091E36" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div dir="ltr" className="w-full min-w-0 border rounded-xl p-3 bg-slate-50/50">
              <div className="text-xs font-bold text-[#091E36] mb-2 text-center">
                {isAr ? "Ø§Ù„Ù…Ø¨ÙŠØ¹Ø§Øª Ù…Ù‚Ø§Ø¨Ù„ Ø§Ù„Ù…Ø´ØªØ±ÙŠØ§Øª ÙˆØ§Ù„Ø¹Ù…Ø§Ù„Ø© ÙˆØ§Ù„Ø±Ø¨Ø­ Ø§Ù„ØªÙ‚Ø¯ÙŠØ±ÙŠ (BHD)" : "Sales vs Purchases, Labor & Profit (BHD)"}
              </div>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={scorecard}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey={isAr ? "nameAr" : "nameEn"} fontSize={12} />
                  <YAxis fontSize={12} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="salesBhd" name={isAr ? "Ø§Ù„Ù…Ø¨ÙŠØ¹Ø§Øª" : "Sales"} fill="#0284C7" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="purchasesBhd" name={isAr ? "Ø§Ù„Ù…Ø´ØªØ±ÙŠØ§Øª" : "Purchases"} fill="#F59500" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="laborBhd" name={isAr ? "Ø§Ù„Ø¹Ù…Ø§Ù„Ø©" : "Labor"} fill="#091E36" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="estimatedProfitBhd" name={isAr ? "Ø§Ù„Ø±Ø¨Ø­ Ø§Ù„ØªÙ‚Ø¯ÙŠØ±ÙŠ" : "Est. Profit"} fill="#009B4D" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>

      {/* 2. CHANNEL PROFITABILITY PER DISH + CHART */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 mb-6 space-y-4">
        <div className="flex flex-wrap justify-between items-end gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#091E36] flex items-center gap-2">
              <UtensilsCrossed className="w-4 h-4 text-[#009B4D]" />
              {isAr ? "Ù„ÙˆØ­Ø© Ø§Ù„Ø±Ø¨Ø­ Ø§Ù„Ø­Ù‚ÙŠÙ‚ÙŠ Ù„ÙƒÙ„ Ø·Ø¨Ù‚ Ø­Ø³Ø¨ Ù‚Ù†Ø§Ø© Ø§Ù„Ø¨ÙŠØ¹ (Channel Profitability)" : "True Net Profit per Dish by Sales Channel"}
            </h2>
            <p className="text-[11px] text-slate-500">
              {isAr
                ? `ÙŠØ®ØµÙ… ØªÙ„Ù‚Ø§Ø¦ÙŠØ§Ù‹: ØªÙƒÙ„ÙØ© Ø§Ù„ÙˆØµÙØ© + Ø§Ù„ØªØºÙ„ÙŠÙ + Ø¹Ù…ÙˆÙ„Ø§Øª Ø§Ù„ØªØ·Ø¨ÙŠÙ‚Ø§Øª (Ø·Ù„Ø¨Ø§Øª ${commRates.talabatPct}% Â· ÙƒÙŠØªØ§ ${commRates.keetaPct}% Â· Ø¬Ø§Ù‡Ø² ${commRates.jahezPct}% Â· Ø£Ù‡Ù„Ø§Ù‹ ${commRates.ahlanPct}%)`
                : `Auto-deducts: Recipe Cost + Packaging + Commissions (Talabat ${commRates.talabatPct}%, Keeta ${commRates.keetaPct}%, Jahez ${commRates.jahezPct}%, Ahlan ${commRates.ahlanPct}%)`}
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <label className="font-bold text-slate-600">{isAr ? "ØªÙƒÙ„ÙØ© Ø§Ù„ØªØºÙ„ÙŠÙ Ù„Ù„Ø·Ù„Ø¨ (BHD):" : "Packaging Cost / Order (BHD):"}</label>
            <input type="number" step="0.010" value={packagingBhd} onChange={(e) => setPackagingBhd(e.target.value)} className="w-24 border rounded-lg px-2.5 py-1.5 font-bold bg-slate-50" />
          </div>
        </div>

        <div className="overflow-x-auto border rounded-lg">
          <table className="w-full text-xs text-right tabular-nums">
            <thead className="bg-slate-50 border-b">
              <tr>
                <th className="p-2">{isAr ? "Ø§Ù„Ø·Ø¨Ù‚" : "Menu Dish"}</th>
                <th className="p-2">{isAr ? "Ø§Ù„Ø³Ø¹Ø±" : "Price"}</th>
                <th className="p-2">{isAr ? "ØªÙƒÙ„ÙØ© Ø§Ù„ÙˆØµÙØ©" : "Recipe Cost"}</th>
                <th className="p-2">{isAr ? "Ø±Ø¨Ø­ Ø§Ù„ØµØ§Ù„Ø©" : "Dine-In Profit"}</th>
                <th className="p-2">Talabat ({commRates.talabatPct}%)</th>
                <th className="p-2">Keeta ({commRates.keetaPct}%)</th>
                <th className="p-2">Jahez ({commRates.jahezPct}%)</th>
                <th className="p-2">Ahlan ({commRates.ahlanPct}%)</th>
                <th className="p-2">{isAr ? "Ø§Ù„ØªÙˆØµÙŠØ© / Ø§Ù„Ø³Ø¹Ø± Ø§Ù„Ù…Ù‚ØªØ±Ø­ Ù„Ù„ØªØ·Ø¨ÙŠÙ‚Ø§Øª" : "Recommendation"}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {dishes.map((d) => (
                <tr key={d.recipeId} className={d.status === "LOSS" ? "bg-red-50/50" : d.status === "LOW_MARGIN" ? "bg-amber-50/40" : ""}>
                  <td className="p-2 font-bold text-[#091E36]">{isAr ? d.nameAr : d.nameEn}</td>
                  <td className="p-2 font-semibold">{formatCurrency(d.sellingPriceBhd, currency)}</td>
                  <td className="p-2 text-slate-600">{formatCurrency(d.recipeCostBhd, currency)}</td>
                  <td className="p-2 font-bold text-[#009B4D]">{formatCurrency(d.dineInProfitBhd, currency)} ({d.dineInMarginPct}%)</td>
                  <td className={`p-2 font-bold ${d.talabatProfitBhd <= 0 ? "text-red-600" : "text-[#091E36]"}`}>{formatCurrency(d.talabatProfitBhd, currency)}</td>
                  <td className={`p-2 font-bold ${d.keetaProfitBhd <= 0 ? "text-red-600" : "text-[#091E36]"}`}>{formatCurrency(d.keetaProfitBhd, currency)}</td>
                  <td className={`p-2 font-bold ${d.jahezProfitBhd <= 0 ? "text-red-600" : "text-[#091E36]"}`}>{formatCurrency(d.jahezProfitBhd, currency)}</td>
                  <td className={`p-2 font-bold ${d.ahlanProfitBhd <= 0 ? "text-red-600" : "text-[#091E36]"}`}>{formatCurrency(d.ahlanProfitBhd, currency)}</td>
                  <td className="p-2">
                    {d.status === "HEALTHY" ? (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-[#009B4D] font-bold">{isAr ? "Ø±Ø¨Ø­ÙŠØ© Ù…Ù…ØªØ§Ø²Ø©" : "Healthy"}</span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-bold">
                        {isAr ? `Ø§Ø±ÙØ¹ Ø³Ø¹Ø± Ø§Ù„ØªØ·Ø¨ÙŠÙ‚ Ø¥Ù„Ù‰ ${formatCurrency(d.suggestedDeliveryPriceBhd, currency)}` : `Raise App Price to ${formatCurrency(d.suggestedDeliveryPriceBhd, currency)}`}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {dishes.length > 0 && (
          <div dir="ltr" className="w-full min-w-0 border rounded-xl p-3 bg-slate-50/50">
            <div className="text-xs font-bold text-[#091E36] mb-2 text-center">
              {isAr ? "Ù…Ù‚Ø§Ø±Ù†Ø© ØµØ§ÙÙŠ Ø±Ø¨Ø­ Ø§Ù„Ø·Ø¨Ù‚ Ø¨ÙŠÙ† Ø§Ù„ØµØ§Ù„Ø© ÙˆØªØ·Ø¨ÙŠÙ‚Ø§Øª Ø§Ù„ØªÙˆØµÙŠÙ„ (BHD)" : "Net Dish Profit Comparison Across Channels (BHD)"}
            </div>
            <ResponsiveContainer width="100%" height={270}>
              <BarChart data={dishes}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey={isAr ? "nameAr" : "nameEn"} fontSize={11} />
                <YAxis fontSize={11} />
                <Tooltip />
                <Legend />
                <Bar dataKey="dineInProfitBhd" name={isAr ? "Ø§Ù„ØµØ§Ù„Ø©" : "Dine-In"} fill="#009B4D" radius={[4, 4, 0, 0]} />
                <Bar dataKey="talabatProfitBhd" name="Talabat" fill="#F59500" radius={[4, 4, 0, 0]} />
                <Bar dataKey="keetaProfitBhd" name="Keeta" fill="#0284C7" radius={[4, 4, 0, 0]} />
                <Bar dataKey="jahezProfitBhd" name="Jahez" fill="#091E36" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* 3. AI DEMAND FORECASTING ENGINE & CHART */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 mb-6">
        <AiForecastPanel onApplied={loadExecutiveData} />
      </div>

      {/* 4. DEVELOPER HUB & LIVE API KEYS */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 text-xs">
        <div className="flex flex-wrap justify-between gap-2">
          <h2 className="text-sm font-bold text-[#091E36] flex items-center gap-2"><Key className="w-4 h-4 text-[#F59500]" /> Developer Hub &amp; Live API Keys</h2>
          <div className="flex gap-2">
            <input value={newKeyLabel} onChange={(e) => setNewKeyLabel(e.target.value)} placeholder="Key Label..." className="border rounded-lg px-2.5 py-1" />
            <button onClick={generateKey} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#009B4D] text-white font-bold"><Plus className="w-3.5 h-3.5" /> Generate Key</button>
            <button onClick={testEndpoint} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#091E36] text-white font-bold"><Terminal className="w-3.5 h-3.5" /> Test Live API</button>
          </div>
        </div>
        {keys.map((k) => <div key={k.id} className="p-2.5 rounded border bg-slate-50 font-mono"><strong>{k.label}</strong>: {k.keyPrefix}</div>)}
        {apiOutput && <pre className="text-[11px] bg-[#091E36] text-emerald-300 p-4 rounded-xl overflow-x-auto dir-ltr text-left">{apiOutput}</pre>}
      </div>
    </AppShell>
  );
}

