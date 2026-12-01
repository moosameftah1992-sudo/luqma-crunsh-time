"use client";
import React, { useState, useEffect, useCallback } from "react";
import { useLocale } from "@/components/LocaleProvider";
import { formatCurrency } from "@/lib/currency";
import { ReportExportBar } from "@/components/ReportExportBar";
import { exportToExcel, exportToPdfReport } from "@/lib/export-reports";
import { Calculator, Plus, Trash2, Percent, FileSpreadsheet } from "lucide-react";

interface PnlData {
  month: string;
  grossSalesBhd: number;
  deliveryCommissionsBhd: number;
  netRevenueBhd: number;
  openingInventoryBhd: number;
  monthPurchasesBhd: number;
  closingInventoryBhd: number;
  actualCogsBhd: number;
  theoreticalCogsBhd: number;
  avtVarianceBhd: number;
  grossProfitBhd: number;
  grossMarginPct: number;
  totalPayrollBhd: number;
  fixedExpensesBhd: number;
  variableExpensesBhd: number;
  totalWasteBhd: number;
  netProfitBhd: number;
  netMarginPct: number;
}

interface ExpenseRow {
  id: number;
  expenseMonth: string;
  costType: string;
  category: string;
  description: string;
  amountBhd: string;
  recordedBy: string;
}

export function ProfitAndLossPanel() {
  const { isAr, currency } = useLocale();
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [pnl, setPnl] = useState<PnlData | null>(null);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [comm, setComm] = useState({ talabatPct: "25.00", keetaPct: "20.00", jahezPct: "22.00", ahlanPct: "20.00" });
  const [expForm, setExpForm] = useState({ costType: "FIXED", category: "Rent", description: "", amountBhd: "" });
  const [msg, setMsg] = useState("");

  const loadAll = useCallback(async () => {
    const [pRes, eRes] = await Promise.all([
      fetch(`/api/reports/pnl?month=${month}`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch(`/api/expenses?month=${month}`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);
    if (pRes?.month) setPnl(pRes);
    if (eRes?.expenses) {
      setExpenses(eRes.expenses);
      if (eRes.commissions) {
        setComm({
          talabatPct: String(eRes.commissions.talabatPct),
          keetaPct: String(eRes.commissions.keetaPct),
          jahezPct: String(eRes.commissions.jahezPct),
          ahlanPct: String(eRes.commissions.ahlanPct),
        });
      }
    }
  }, [month]);

  useEffect(() => { loadAll(); }, [loadAll]);

  async function addExpense(e: React.FormEvent) {
    e.preventDefault();
    if (!expForm.amountBhd) return;
    await fetch("/api/expenses", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...expForm, expenseMonth: month }),
    });
    setExpForm({ ...expForm, description: "", amountBhd: "" });
    setMsg(isAr ? "تمت إضافة المصروف وتحديث قائمة الأرباح والخسائر." : "Expense added and P&L updated.");
    loadAll();
  }

  async function saveCommissions(e: React.FormEvent) {
    e.preventDefault();
    await fetch("/api/expenses", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "SAVE_COMMISSIONS", ...comm }),
    });
    setMsg(isAr ? "تم حفظ نسب عمولات تطبيقات التوصيل وتحديث صافي الربح." : "Delivery commission rates saved & P&L updated.");
    loadAll();
  }

  async function deleteExpense(id: number) {
    await fetch(`/api/expenses?id=${id}`, { method: "DELETE" });
    loadAll();
  }


  async function exportGlJournal() {
    const res = await fetch(`/api/reports/gl-journal?month=${month}`).catch(() => null);
    if (!res || !res.ok) return;
    const j = await res.json();
    exportToExcel(
      `luqma-gl-journal-${month}`,
      [{ sheetName: "GL Journal (Odoo-Zoho-QB)", rows: j.entries || [] }],
      false
    );
    setMsg(
      isAr
        ? `تم تصدير قيود اليومية المحاسبية المتوازنة (${j.journalRef}) — مدين: ${j.totalDebitBhd} / دائن: ${j.totalCreditBhd} BHD.`
        : `Exported balanced GL Journal (${j.journalRef}) — Debit: ${j.totalDebitBhd} / Credit: ${j.totalCreditBhd} BHD.`
    );
  }

  function exportPnlExcel() {
    if (!pnl) return;
    exportToExcel(
      `luqma-pnl-${month}`,
      [
        {
          sheetName: "Profit & Loss",
          rows: [
            { LineItem: isAr ? "إجمالي المبيعات (Gross Sales)" : "Gross Sales", Amount_BHD: pnl.grossSalesBhd },
            { LineItem: isAr ? "عمولات تطبيقات التوصيل (-)" : "Delivery Aggregator Commissions (-)", Amount_BHD: -pnl.deliveryCommissionsBhd },
            { LineItem: isAr ? "صافي الإيرادات (Net Revenue)" : "Net Revenue", Amount_BHD: pnl.netRevenueBhd },
            { LineItem: isAr ? "المخزون الافتتاحي" : "Opening Inventory", Amount_BHD: pnl.openingInventoryBhd },
            { LineItem: isAr ? "مشتريات الشهر" : "Month Purchases", Amount_BHD: pnl.monthPurchasesBhd },
            { LineItem: isAr ? "المخزون الختامي" : "Closing Inventory", Amount_BHD: pnl.closingInventoryBhd },
            { LineItem: isAr ? "تكلفة البضاعة المباعة الفعلية (Actual COGS) (-)" : "Actual COGS (-)", Amount_BHD: -pnl.actualCogsBhd },
            { LineItem: isAr ? "مجمل الربح (Gross Profit)" : "Gross Profit", Amount_BHD: pnl.grossProfitBhd },
            { LineItem: isAr ? "رواتب الموظفين (-)" : "Monthly Payroll (-)", Amount_BHD: -pnl.totalPayrollBhd },
            { LineItem: isAr ? "المصاريف الثابتة (إيجار، كهرباء، LMRA) (-)" : "Fixed Expenses (-)", Amount_BHD: -pnl.fixedExpensesBhd },
            { LineItem: isAr ? "المصاريف المتغيرة (تغليف، صيانة، تسويق) (-)" : "Variable Expenses (-)", Amount_BHD: -pnl.variableExpensesBhd },
            { LineItem: isAr ? "الهدر (-)" : "Waste (-)", Amount_BHD: -pnl.totalWasteBhd },
            { LineItem: isAr ? "صافي الربح / (الخسارة)" : "Net Profit / (Loss)", Amount_BHD: pnl.netProfitBhd },
          ],
        },
        { sheetName: "Operating Expenses", rows: expenses as unknown as Record<string, string | number | boolean | null | undefined>[] },
      ],
      isAr
    );
  }

  function exportPnlPdf() {
    if (!pnl) return;
    exportToPdfReport({
      titleAr: `قائمة الدخل وصافي الربح والخسارة (P&L) — شهر ${month}`,
      titleEn: `Monthly Profit & Loss Statement (P&L) — ${month}`,
      isAr, currency,
      kpis: [
        { label: isAr ? "صافي الإيرادات" : "Net Revenue", value: formatCurrency(pnl.netRevenueBhd, currency) },
        { label: isAr ? "الاستهلاك الفعلي (COGS)" : "Actual COGS", value: formatCurrency(pnl.actualCogsBhd, currency) },
        { label: isAr ? "هامش الربح الإجمالي" : "Gross Margin %", value: `${pnl.grossMarginPct}%` },
        { label: isAr ? "صافي الربح / الخسارة" : "Net Profit / (Loss)", value: `${formatCurrency(pnl.netProfitBhd, currency)} (${pnl.netMarginPct}%)` },
      ],
      columns: [
        { key: "item", label: isAr ? "البند المالي" : "Financial Line Item" },
        { key: "val", label: isAr ? "المبلغ" : "Amount" },
      ],
      rows: [
        { item: isAr ? "إجمالي المبيعات (Gross Sales)" : "Gross Sales", val: formatCurrency(pnl.grossSalesBhd, currency) },
        { item: isAr ? "(-) عمولات تطبيقات التوصيل" : "(-) Delivery Commissions", val: `-${formatCurrency(pnl.deliveryCommissionsBhd, currency)}` },
        { item: isAr ? "(=) صافي الإيرادات (Net Revenue)" : "(=) Net Revenue", val: formatCurrency(pnl.netRevenueBhd, currency) },
        { item: isAr ? "(-) الاستهلاك الفعلي (الافتتاحي + المشتريات - الختامي)" : "(-) Actual COGS (Opening + Purchases - Closing)", val: `-${formatCurrency(pnl.actualCogsBhd, currency)}` },
        { item: isAr ? "(=) مجمل الربح (Gross Profit)" : "(=) Gross Profit", val: formatCurrency(pnl.grossProfitBhd, currency) },
        { item: isAr ? "(-) رواتب الموظفين الشهرية" : "(-) Monthly Payroll", val: `-${formatCurrency(pnl.totalPayrollBhd, currency)}` },
        { item: isAr ? "(-) التكاليف الثابتة (إيجار، كهرباء، LMRA...)" : "(-) Fixed Costs (Rent, EWA, LMRA...)", val: `-${formatCurrency(pnl.fixedExpensesBhd, currency)}` },
        { item: isAr ? "(-) التكاليف المتغيرة (تغليف، صيانة، تسويق...)" : "(-) Variable Costs (Packaging, Marketing...)", val: `-${formatCurrency(pnl.variableExpensesBhd, currency)}` },
        { item: isAr ? "(-) تكلفة الهدر" : "(-) Waste Cost", val: `-${formatCurrency(pnl.totalWasteBhd, currency)}` },
        { item: isAr ? "(=) صافي الربح / (الخسارة)" : "(=) Net Profit / (Loss)", val: formatCurrency(pnl.netProfitBhd, currency) },
      ],
    });
  }

  return (
    <div className="space-y-6 text-xs">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h2 className="font-bold text-sm text-[#091E36] flex items-center gap-2">
            <Calculator className="w-4 h-4 text-[#009B4D]" />
            {isAr ? "قائمة الدخل وصافي الربح والخسارة (P&L) والتكاليف الثابتة والمتغيرة" : "Profit & Loss Statement (P&L), Fixed & Variable Costs"}
          </h2>
          <p className="text-[11px] text-slate-500">
            {isAr ? "تشمل الإيجار، الكهرباء، LMRA، عمولات تطبيقات التوصيل، الرواتب، والاستهلاك الفعلي (COGS)" : "Includes Rent, EWA, LMRA, Delivery Commissions, Payroll & Actual COGS"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="border rounded-lg px-2.5 py-1.5 bg-white font-bold" />
          <button type="button" onClick={exportGlJournal} className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#F59500] text-white font-bold text-[11px] hover:bg-amber-600">
            <FileSpreadsheet className="w-3.5 h-3.5" />
            {isAr ? "تصدير قيود اليومية (Odoo / Zoho / QB)" : "Export GL Journal (Odoo / Zoho / QB)"}
          </button>
          <ReportExportBar compact onExportExcel={exportPnlExcel} onExportPdf={exportPnlPdf} />
        </div>
      </div>

      {msg && <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 font-bold text-[#009B4D]">{msg}</div>}

      {/* Complete P&L Statement Card */}
      {pnl && (
        <div className="rounded-xl border-2 border-[#091E36] overflow-hidden">
          <div className="bg-[#091E36] text-white px-4 py-3 flex flex-wrap justify-between items-center">
            <span className="font-bold text-sm">{isAr ? `قائمة الأرباح والخسائر — ${pnl.month}` : `Profit & Loss Statement — ${pnl.month}`}</span>
            <span className={`px-3 py-1 rounded-full font-bold text-sm tabular-nums ${pnl.netProfitBhd >= 0 ? "bg-[#009B4D] text-white" : "bg-red-600 text-white"}`}>
              {isAr ? "صافي الربح / (الخسارة):" : "Net Profit / (Loss):"} {formatCurrency(pnl.netProfitBhd, currency)} ({pnl.netMarginPct}%)
            </span>
          </div>
          <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 bg-white tabular-nums">
            <div className="space-y-1.5">
              <div className="flex justify-between py-1 border-b"><span>{isAr ? "إجمالي المبيعات (Gross Sales)" : "Gross Sales"}</span><strong>{formatCurrency(pnl.grossSalesBhd, currency)}</strong></div>
              <div className="flex justify-between py-1 border-b text-red-600"><span>{isAr ? "(-) عمولات تطبيقات التوصيل" : "(-) Delivery Commissions"}</span><strong>-{formatCurrency(pnl.deliveryCommissionsBhd, currency)}</strong></div>
              <div className="flex justify-between py-1 border-b font-bold text-[#091E36]"><span>{isAr ? "(=) صافي الإيرادات (Net Revenue)" : "(=) Net Revenue"}</span><span>{formatCurrency(pnl.netRevenueBhd, currency)}</span></div>
              <div className="flex justify-between py-1 border-b text-slate-600"><span>{isAr ? "(-) الاستهلاك الفعلي COGS (افتتاحي + مشتريات - ختامي)" : "(-) Actual COGS (Open + Purch - Close)"}</span><strong>-{formatCurrency(pnl.actualCogsBhd, currency)}</strong></div>
              <div className="flex justify-between py-1 font-bold text-[#009B4D]"><span>{isAr ? `(=) مجمل الربح (${pnl.grossMarginPct}%)` : `(=) Gross Profit (${pnl.grossMarginPct}%)`}</span><span>{formatCurrency(pnl.grossProfitBhd, currency)}</span></div>
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between py-1 border-b text-slate-700"><span>{isAr ? "(-) رواتب الموظفين الشهرية" : "(-) Monthly Staff Payroll"}</span><strong>-{formatCurrency(pnl.totalPayrollBhd, currency)}</strong></div>
              <div className="flex justify-between py-1 border-b text-slate-700"><span>{isAr ? "(-) التكاليف الثابتة (إيجار، كهرباء، LMRA...)" : "(-) Fixed Operating Costs"}</span><strong>-{formatCurrency(pnl.fixedExpensesBhd, currency)}</strong></div>
              <div className="flex justify-between py-1 border-b text-slate-700"><span>{isAr ? "(-) التكاليف المتغيرة (تغليف، صيانة، تسويق...)" : "(-) Variable Operating Costs"}</span><strong>-{formatCurrency(pnl.variableExpensesBhd, currency)}</strong></div>
              <div className="flex justify-between py-1 border-b text-red-600"><span>{isAr ? "(-) الهدر اليومي" : "(-) Logged Waste"}</span><strong>-{formatCurrency(pnl.totalWasteBhd, currency)}</strong></div>
              <div className="flex justify-between py-1 text-[11px] text-amber-800 bg-amber-50 px-2 rounded"><span>{isAr ? "فرق الفعلي عن النظري (AvT Variance):" : "Actual vs Theoretical (AvT):"}</span><strong>{formatCurrency(pnl.avtVarianceBhd, currency)}</strong></div>
            </div>
          </div>
        </div>
      )}

      {/* Delivery Aggregator Commissions Settings */}
      <form onSubmit={saveCommissions} className="p-4 rounded-xl border bg-slate-50 space-y-3">
        <div className="font-bold text-[#091E36] flex items-center gap-1.5">
          <Percent className="w-4 h-4 text-[#F59500]" />
          {isAr ? "نسب عمولات تطبيقات التوصيل (%) — تُخصم تلقائياً من مبيعات كل تطبيق" : "Delivery Aggregator Commission Rates (%)"}
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2 items-end">
          <div><label className="block font-bold mb-1 text-slate-600">Talabat %</label><input type="number" step="0.1" value={comm.talabatPct} onChange={(e) => setComm({ ...comm, talabatPct: e.target.value })} className="w-full border rounded-lg px-2.5 py-1.5 bg-white" /></div>
          <div><label className="block font-bold mb-1 text-slate-600">Keeta %</label><input type="number" step="0.1" value={comm.keetaPct} onChange={(e) => setComm({ ...comm, keetaPct: e.target.value })} className="w-full border rounded-lg px-2.5 py-1.5 bg-white" /></div>
          <div><label className="block font-bold mb-1 text-slate-600">Jahez %</label><input type="number" step="0.1" value={comm.jahezPct} onChange={(e) => setComm({ ...comm, jahezPct: e.target.value })} className="w-full border rounded-lg px-2.5 py-1.5 bg-white" /></div>
          <div><label className="block font-bold mb-1 text-slate-600">Ahlan %</label><input type="number" step="0.1" value={comm.ahlanPct} onChange={(e) => setComm({ ...comm, ahlanPct: e.target.value })} className="w-full border rounded-lg px-2.5 py-1.5 bg-white" /></div>
          <button type="submit" className="h-[34px] rounded-lg bg-[#091E36] text-white font-bold">{isAr ? "حفظ النسب" : "Save Rates"}</button>
        </div>
      </form>

      {/* Add Fixed / Variable Operating Expense Form */}
      <form onSubmit={addExpense} className="p-4 rounded-xl border bg-slate-50 grid grid-cols-1 md:grid-cols-5 gap-2.5 items-end">
        <div>
          <label className="block font-bold mb-1 text-slate-600">{isAr ? "نوع التكلفة" : "Cost Type"}</label>
          <select value={expForm.costType} onChange={(e) => setExpForm({ ...expForm, costType: e.target.value })} className="w-full border rounded-lg px-2.5 py-2 bg-white font-bold">
            <option value="FIXED">{isAr ? "تكلفة ثابتة (Fixed)" : "Fixed Cost"}</option>
            <option value="VARIABLE">{isAr ? "تكلفة متغيرة (Variable)" : "Variable Cost"}</option>
          </select>
        </div>
        <div>
          <label className="block font-bold mb-1 text-slate-600">{isAr ? "البند / التصنيف" : "Category"}</label>
          <select value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value })} className="w-full border rounded-lg px-2.5 py-2 bg-white">
            <option value="Rent">{isAr ? "الإيجار (Rent)" : "Rent"}</option>
            <option value="EWA">{isAr ? "الكهرباء والماء (EWA)" : "Electricity & Water (EWA)"}</option>
            <option value="LMRA_SIO">{isAr ? "رسوم LMRA والتأمينات" : "LMRA & SIO Fees"}</option>
            <option value="Internet">{isAr ? "الإنترنت والاتصالات" : "Internet & Telecom"}</option>
            <option value="Municipality">{isAr ? "رسوم البلدية والسجل" : "CR & Municipality"}</option>
            <option value="Packaging">{isAr ? "مواد التغليف" : "Packaging"}</option>
            <option value="Maintenance">{isAr ? "الصيانة والنظافة" : "Maintenance & Cleaning"}</option>
            <option value="Marketing">{isAr ? "التسويق والإعلانات" : "Marketing & Ads"}</option>
            <option value="Other">{isAr ? "مصاريف أخرى" : "Other"}</option>
          </select>
        </div>
        <div>
          <label className="block font-bold mb-1 text-slate-600">{isAr ? "الوصف / ملاحظة" : "Description"}</label>
          <input value={expForm.description} onChange={(e) => setExpForm({ ...expForm, description: e.target.value })} className="w-full border rounded-lg px-2.5 py-2 bg-white" />
        </div>
        <div>
          <label className="block font-bold mb-1 text-slate-600">{isAr ? "المبلغ (BHD)" : "Amount (BHD)"}</label>
          <input required type="number" step="0.001" value={expForm.amountBhd} onChange={(e) => setExpForm({ ...expForm, amountBhd: e.target.value })} className="w-full border rounded-lg px-2.5 py-2 bg-white font-bold" />
        </div>
        <button type="submit" className="h-[38px] inline-flex items-center justify-center gap-1 rounded-lg bg-[#009B4D] text-white font-bold">
          <Plus className="w-4 h-4" /> {isAr ? "إضافة مصروف" : "Add Expense"}
        </button>
      </form>

      {/* Operating Expenses Table */}
      <div className="overflow-x-auto border rounded-xl">
        <table className="w-full text-xs text-right tabular-nums">
          <thead className="bg-slate-50 border-b">
            <tr>
              <th className="p-2">{isAr ? "النوع" : "Type"}</th>
              <th className="p-2">{isAr ? "البند" : "Category"}</th>
              <th className="p-2">{isAr ? "الوصف" : "Description"}</th>
              <th className="p-2">{isAr ? "المبلغ" : "Amount"}</th>
              <th className="p-2">{isAr ? "المنفّذ" : "By"}</th>
              <th className="p-2">{isAr ? "حذف" : "Delete"}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {expenses.map((ex) => (
              <tr key={ex.id}>
                <td className="p-2"><span className={`px-2 py-0.5 rounded font-bold ${ex.costType === "FIXED" ? "bg-slate-200 text-slate-800" : "bg-amber-100 text-amber-900"}`}>{ex.costType}</span></td>
                <td className="p-2 font-bold">{ex.category}</td>
                <td className="p-2 text-slate-600">{ex.description || "—"}</td>
                <td className="p-2 font-bold text-red-600">{formatCurrency(ex.amountBhd, currency)}</td>
                <td className="p-2 text-slate-500">{ex.recordedBy}</td>
                <td className="p-2"><button onClick={() => deleteExpense(ex.id)} className="text-red-600 hover:underline inline-flex items-center gap-1"><Trash2 className="w-3.5 h-3.5" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}