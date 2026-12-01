"use client";
import React, { useState, useEffect } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { AiForecastPanel } from "@/components/AiForecastPanel";
import { ProfitAndLossPanel } from "@/components/ProfitAndLossPanel";
import { AvtAndPriceAlertsPanel } from "@/components/AvtAndPriceAlertsPanel";
import { CommissaryTransfersPanel } from "@/components/CommissaryTransfersPanel";
import { ReportExportBar } from "@/components/ReportExportBar";
import { exportToExcel, exportToPdfReport } from "@/lib/export-reports";
import { useLocale } from "@/components/LocaleProvider";
import { formatCurrency } from "@/lib/currency";
import { Trash2, Lock, Plus, CheckCircle2, FileSpreadsheet, ClipboardList, Printer, Calendar, Calculator, Upload, Building2, Pencil, X } from "lucide-react";

const TABS = [
  { id: "purchasing", ar: "المشتريات وفواتير الموردين", en: "Purchasing & Supplier Invoices" },
  { id: "inventory", ar: "الجرد الفعلي والتقرير الشامل", en: "Physical Count & Master Report" },
  { id: "sales", ar: "المبيعات (صنف صنف + يومي)", en: "Sales (Itemized + Daily)" },
  { id: "production", ar: "الإنتاج والتحضير والتحويلات", en: "Production & Transfers" },
  { id: "labor", ar: "العمالة والرواتب والغيابات", en: "Staff Payroll & Absences" },
  { id: "gl", ar: "الأرباح والخسائر والمصاريف (P&L)", en: "Profit & Loss (P&L) & Expenses" },
  { id: "files", ar: "رفع/تنزيل والخزنة", en: "Files & Safe Log" },
];

const WEEK_DAYS = [
  { val: "Mon", ar: "الإثنين", en: "Monday" }, { val: "Tue", ar: "الثلاثاء", en: "Tuesday" },
  { val: "Wed", ar: "الأربعاء", en: "Wednesday" }, { val: "Thu", ar: "الخميس", en: "Thursday" },
  { val: "Fri", ar: "الجمعة", en: "Friday" }, { val: "Sat", ar: "السبت", en: "Saturday" },
  { val: "Sun", ar: "الأحد", en: "Sunday" },
];

const INITIAL_START_MONTH = "2026-11";

const EMPTY_CHANNEL_FORM = (dateStr: string) => ({
  businessDate: dateStr,
  talabatBhd: "0", talabatGuests: "0",
  keetaBhd: "0", keetaGuests: "0",
  jahezBhd: "0", jahezGuests: "0",
  ahlanBhd: "0", ahlanGuests: "0",
  cardBhd: "0", cardGuests: "0",
  cashBhd: "0", cashGuests: "0",
});

function getNextMonthStr(ym: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(ym.trim());
  if (!m) return INITIAL_START_MONTH;
  let y = Number(m[1]);
  let mo = Number(m[2]) + 1;
  if (mo > 12) {
    mo = 1;
    y += 1;
  }
  return `${y}-${String(mo).padStart(2, "0")}`;
}

function getMonthBounds(ym: string): { start: string; end: string } {
  const m = /^(\d{4})-(\d{2})$/.exec(ym.trim());
  if (!m) return { start: `${INITIAL_START_MONTH}-01`, end: `${INITIAL_START_MONTH}-30` };
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const lastDay = new Date(y, mo, 0).getDate();
  return {
    start: `${y}-${String(mo).padStart(2, "0")}-01`,
    end: `${y}-${String(mo).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`,
  };
}

interface PayrollEmployee {
  id: number; restaurantId?: number; fullNameAr: string; fullNameEn: string; jobTitle: string;
  basicSalaryBhd: string; allowancesBhd?: string; overtimeHours?: string; overtimePayBhd?: number;
  bonusesBhd?: string; advancesBhd?: string; sioDeductionBhd?: string;
  payrollStartDay: number; payrollEndDay: number;
  totalAbsenceDays: number; absenceDeductionsBhd?: number; totalDeductionsBhd: number; netPayableBhd: number;
}

interface ReconReport {
  currentMonth: string;
  todayDate: string;
  daysRemainingInMonth: number;
  shouldShowMonthEndAlert: boolean;
  countedInventoryValueBhd: number;
  totalPurchasesBhd: number;
  totalSalesBhd: number;
  totalWasteBhd: number;
  netReconciliationBhd: number;
}

interface DailySaleRecord {
  id: number;
  businessDate: string;
  totalSalesBhd: string;
  totalGuests: number;
  talabatBhd: string;
  talabatGuests: number;
  keetaBhd: string;
  keetaGuests: number;
  jahezBhd: string;
  jahezGuests: number;
  ahlanBhd: string;
  ahlanGuests: number;
  cardBhd: string;
  cardGuests: number;
  cashBhd: string;
  cashGuests: number;
}

export default function LuqmaOperationsPage() {
  const { isAr, currency } = useLocale();
  const [activeTab, setActiveTab] = useState("inventory");
  const [blindCount, setBlindCount] = useState(true);
  const [postUpMessage, setPostUpMessage] = useState("");
  const [wasteProductId, setWasteProductId] = useState("");
  const [wasteQty, setWasteQty] = useState("1.5");
  const [wasteReason, setWasteReason] = useState("Overproduction");
  const [safeDrop, setSafeDrop] = useState("420");
  const [safePayout, setSafePayout] = useState("18.5");

  const [recon, setRecon] = useState<ReconReport | null>(null);

  const [suppliersList, setSuppliersList] = useState<{ id: number; nameAr: string; nameEn: string }[]>([]);
  const [poItemsList, setPoItemsList] = useState<{ id: number; poId: number; productId: number; unit?: string; receivedQty: string; unitPriceBhd: string }[]>([]);
  const [newSupplierName, setNewSupplierName] = useState("");
  const [invSupplierId, setInvSupplierId] = useState("");
  const [invNumber, setInvNumber] = useState("");
  const [invDate, setInvDate] = useState("2026-11-01");
  const [invTempC, setInvTempC] = useState("3.0");
  const [invNotes, setInvNotes] = useState("");
  const [invLines, setInvLines] = useState<{ productId: string; unit: string; qty: string; unitPriceBhd: string }[]>([
    { productId: "", unit: "KG", qty: "10", unitPriceBhd: "1.850" },
  ]);

  const [itemSalesDate, setItemSalesDate] = useState("2026-11-01");
  const [itemSalesChannel, setItemSalesChannel] = useState("Dine-In");
  const [dishSoldQtys, setDishSoldQtys] = useState<Record<number, string>>({});
  const [manualSalesList, setManualSalesList] = useState<DailySaleRecord[]>([]);
  const [msForm, setMsForm] = useState(EMPTY_CHANNEL_FORM("2026-11-01"));
  const [editingSaleId, setEditingSaleId] = useState<number | null>(null);

  const initialBounds = getMonthBounds(INITIAL_START_MONTH);
  const [salesRangeMode, setSalesRangeMode] = useState<"DAILY" | "WEEKLY" | "MONTHLY" | "CUSTOM">("MONTHLY");
  const [salesFromDate, setSalesFromDate] = useState(initialBounds.start);
  const [salesToDate, setSalesToDate] = useState(initialBounds.end);

  const [completedCountTypeFilter, setCompletedCountTypeFilter] = useState<"ALL" | "MONTHLY" | "WEEKLY" | "DAILY">("ALL");
  const [completedCountSearch, setCompletedCountSearch] = useState("");
  const [countCycleMonth, setCountCycleMonth] = useState(INITIAL_START_MONTH);
  const [closedCountMonths, setClosedCountMonths] = useState<string[]>([]);

  const [countFreq, setCountFreq] = useState<"MONTHLY" | "WEEKLY" | "DAILY">("MONTHLY");
  const [weekStartDay, setWeekStartDay] = useState("Mon");
  const [weekEndDay, setWeekEndDay] = useState("Sun");
  const [sheetQuantities, setSheetQuantities] = useState<Record<number, string>>({});

  const [payrollMonth, setPayrollMonth] = useState(INITIAL_START_MONTH);
  const [closedPayrollMonths, setClosedPayrollMonths] = useState<string[]>([]);
  const [payrollEmployees, setPayrollEmployees] = useState<PayrollEmployee[]>([]);
  const [empForm, setEmpForm] = useState({ fullNameAr: "", fullNameEn: "", jobTitle: "Chef / طباخ", basicSalaryBhd: "250.000", allowancesBhd: "30.000", overtimeHours: "0", bonusesBhd: "0.000", advancesBhd: "0.000", sioDeductionBhd: "0.000", payrollStartDay: "1", payrollEndDay: "30" });
  const [absenceForm, setAbsenceForm] = useState({ employeeId: "", absenceDate: "2026-11-01", daysCount: "1", reason: "Absence" });
  const [editingEmp, setEditingEmp] = useState<{
    id: number;
    fullNameAr: string;
    fullNameEn: string;
    jobTitle: string;
    basicSalaryBhd: string;
    allowancesBhd: string;
    overtimeHours: string;
    bonusesBhd: string;
    advancesBhd: string;
    sioDeductionBhd: string;
    payrollStartDay: string;
    payrollEndDay: string;
  } | null>(null);

  const [isSuperAdminUser, setIsSuperAdminUser] = useState(false);
  const [restaurantsList, setRestaurantsList] = useState<{ id: number; code?: string; nameAr: string; nameEn: string; crNumber?: string; logoUrl?: string | null }[]>([]);
  const [selectedRestaurantId, setSelectedRestaurantId] = useState<number | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [editingCr, setEditingCr] = useState(false);
  const [crInput, setCrInput] = useState("");

  const [dbData, setDbData] = useState<{
    purchaseOrders: { id: number; poNumber: string; supplierId: number; invoiceNumber?: string; invoiceDate?: string; status: string; totalBhd: string }[];
    counts: { id: number; productId: number; countType: string; bookQty: string; physicalQty: string; varianceQty: string; varianceValueBhd: string }[];
    waste: { id: number; reasonCode: string; quantity: string; costImpactBhd: string }[];
    safeLogs: { id: number; businessDate: string; openingBalanceBhd: string; cashDropsBhd: string; payoutsBhd: string; closingBalanceBhd: string }[];
    products: { id: number; sku: string; nameAr: string; nameEn: string; storageZone: string; unitCostBhd: string; inventoryUnit?: string }[];
    recipes: { id: number; code: string; nameAr: string; nameEn: string; isSubRecipe: boolean; portionCostBhd: string; sellingPriceBhd: string }[];
  }>({ purchaseOrders: [], counts: [], waste: [], safeLogs: [], products: [], recipes: [] });

  async function refreshLive(overrideRestId?: number | null, overridePayrollMonth?: string) {
    const activePayMonth = overridePayrollMonth || payrollMonth;
    const me = await fetch("/api/auth/me").then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const superFlag = Boolean(me?.user && (me.user.role === "SUPER_ADMIN" || me.user.isProtectedSuperAdmin));
    if (me?.user) {
      setIsSuperAdminUser(superFlag);
    }
    const ov = await fetch("/api/operations/overview").then((r) => (r.ok ? r.json() : null)).catch(() => null);
    let targetRestId: number | null = overrideRestId !== undefined ? overrideRestId : selectedRestaurantId;
    if (ov?.restaurants && Array.isArray(ov.restaurants)) {
      setRestaurantsList(ov.restaurants);
      if (!superFlag && me?.user?.restaurantId) {
        targetRestId = Number(me.user.restaurantId);
        setSelectedRestaurantId(targetRestId);
      } else if (!targetRestId && ov.restaurants.length > 0) {
        targetRestId = ov.restaurants[0].id;
        setSelectedRestaurantId(targetRestId);
      }
    }
    const restParam = targetRestId ? `restaurantId=${targetRestId}&` : "";
    const payrollUrl = `/api/labor/payroll?${restParam}month=${encodeURIComponent(activePayMonth)}`;
    const [pay, purch, ms, rec] = await Promise.all([
      fetch(payrollUrl).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch("/api/inventory/purchasing").then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch("/api/sales/manual").then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch("/api/reports/reconciliation").then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);
    if (ov?.products) setDbData(ov);
    if (pay?.employees) {
      setPayrollEmployees(pay.employees);
    }
    if (Array.isArray(pay?.approvals)) {
      const approvedMonths = pay.approvals.map((a: { payrollMonth?: string }) => a.payrollMonth).filter(Boolean) as string[];
      if (approvedMonths.length > 0) {
        setClosedPayrollMonths((prev) => Array.from(new Set([...prev, ...approvedMonths])));
      }
    }
    if (purch?.suppliers) setSuppliersList(purch.suppliers);
    if (purch?.items) setPoItemsList(purch.items);
    if (ms?.sales) setManualSalesList(ms.sales);
    if (rec?.currentMonth) setRecon(rec);
  }

  useEffect(() => { refreshLive(); }, []);

  function handlePayrollMonthChange(nextMonth: string) {
    if (!nextMonth) return;
    if (nextMonth > payrollMonth && !closedPayrollMonths.includes(payrollMonth)) {
      setPostUpMessage(
        isAr
          ? `لا يمكن الانتقال إلى شهر (${nextMonth}) قبل إغلاق واعتماد ملف رواتب شهر (${payrollMonth}).`
          : `Cannot move to (${nextMonth}) before closing and approving payroll for (${payrollMonth}).`
      );
      return;
    }
    setPayrollMonth(nextMonth);
    refreshLive(activeRestaurant?.id, nextMonth);
  }

  function handleCountCycleMonthChange(nextMonth: string) {
    if (!nextMonth) return;
    if (nextMonth > countCycleMonth && !closedCountMonths.includes(countCycleMonth)) {
      setPostUpMessage(
        isAr
          ? `لا يمكن الانتقال إلى شهر جرد (${nextMonth}) قبل إغلاق واعتماد جرد شهر (${countCycleMonth}).`
          : `Cannot move count cycle to (${nextMonth}) before closing and approving count for (${countCycleMonth}).`
      );
      return;
    }
    setCountCycleMonth(nextMonth);
  }

  async function closeAndApproveCountMonth() {
    const closedM = countCycleMonth;
    const nextM = getNextMonthStr(closedM);
    await fetch("/api/operations/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "CLOSE_COUNT_MONTH", restaurantId: activeRestaurant?.id, countMonth: closedM }),
    }).catch(() => null);
    setClosedCountMonths((prev) => (prev.includes(closedM) ? prev : [...prev, closedM]));
    setCountCycleMonth(nextM);
    setPostUpMessage(
      isAr
        ? `تم إغلاق واعتماد جرد شهر (${closedM}) والانتقال إلى شهر (${nextM}).`
        : `Closed & approved inventory count for (${closedM}) and moved to (${nextM}).`
    );
  }

  function applySalesPreset(mode: "DAILY" | "WEEKLY" | "MONTHLY" | "CUSTOM") {
    setSalesRangeMode(mode);
    const refDate = msForm.businessDate || `${payrollMonth}-01`;
    if (mode === "DAILY") {
      setSalesFromDate(refDate);
      setSalesToDate(refDate);
    } else if (mode === "WEEKLY") {
      const baseMs = new Date(`${refDate}T00:00:00`).getTime();
      const fromStr = Number.isNaN(baseMs) ? `${refDate.slice(0, 7)}-01` : new Date(baseMs - 6 * 86400000).toISOString().slice(0, 10);
      setSalesFromDate(fromStr);
      setSalesToDate(refDate);
    } else if (mode === "MONTHLY") {
      const bounds = getMonthBounds(refDate.slice(0, 7));
      setSalesFromDate(bounds.start);
      setSalesToDate(bounds.end);
    }
  }

  const effectiveFromDate = salesRangeMode === "DAILY" ? msForm.businessDate : salesFromDate;
  const effectiveToDate = salesRangeMode === "DAILY" ? msForm.businessDate : salesToDate;

  const filteredSales = manualSalesList.filter((s) => {
    const d = (s.businessDate || "").slice(0, 10);
    if (!d) return false;
    if (effectiveFromDate && d < effectiveFromDate) return false;
    if (effectiveToDate && d > effectiveToDate) return false;
    return true;
  });

  const salesSummary = filteredSales.reduce(
    (acc, s) => ({
      totalSales: acc.totalSales + Number(s.totalSalesBhd || 0),
      totalGuests: acc.totalGuests + Number(s.totalGuests || 0),
    }),
    { totalSales: 0, totalGuests: 0 }
  );

  const filteredCompletedCounts = dbData.counts.filter((c) => {
    const typeMatch = completedCountTypeFilter === "ALL" || (c.countType || "").toUpperCase() === completedCountTypeFilter;
    if (!typeMatch) return false;
    if (!completedCountSearch.trim()) return true;
    const prod = dbData.products.find((p) => p.id === c.productId);
    const q = completedCountSearch.trim().toLowerCase();
    const label = `${prod?.nameAr || ""} ${prod?.nameEn || ""} ${prod?.sku || ""} ${c.countType || ""}`.toLowerCase();
    return label.includes(q);
  });

  async function addQuickSupplier() {
    if (!newSupplierName.trim()) return;
    const res = await fetch("/api/inventory/purchasing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "CREATE_SUPPLIER", nameAr: newSupplierName.trim(), nameEn: newSupplierName.trim() }) });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      setPostUpMessage(isAr ? (err.errorAr || err.error || "تعذر حفظ المورد") : (err.errorEn || err.error || "Failed to save supplier"));
      return;
    }
    setNewSupplierName("");
    setPostUpMessage(isAr ? "تمت إضافة المورد وحفظه في قاعدة البيانات بنجاح." : "Supplier added and saved to database.");
    refreshLive();
  }

  async function submitPurchaseInvoice(e: React.FormEvent) {
    e.preventDefault();
    const validLines = invLines.filter((l) => l.productId && Number(l.qty) > 0).map((l) => ({ productId: Number(l.productId), unit: l.unit || "KG", qty: Number(l.qty), unitPriceBhd: Number(l.unitPriceBhd) }));
    if (!invSupplierId || validLines.length === 0) return;
    const res = await fetch("/api/inventory/purchasing", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ supplierId: Number(invSupplierId), invoiceNumber: invNumber, invoiceDate: invDate, deliveryTempC: invTempC, notes: invNotes, items: validLines }),
    });
    if (res.status === 423) {
      const err = await res.json().catch(() => ({}));
      setPostUpMessage(isAr ? (err.errorAr || "الفترة مغلقة") : (err.errorEn || "Period is locked"));
      return;
    }
    if (res.ok) {
      setInvNumber(""); setInvNotes("");
      setInvLines([{ productId: "", unit: "KG", qty: "10", unitPriceBhd: "1.850" }]);
      setPostUpMessage(isAr ? "تم حفظ فاتورة المشتريات وتحديث أسعار المواد الخام وتكلفة الوصفات تلقائياً." : "Purchase invoice saved; raw material prices & recipe costs auto-updated.");
      refreshLive();
    }
  }

  async function submitItemizedDishSales() {
    const duplicateExists = manualSalesList.some((s) => (s.businessDate || "").slice(0, 10) === itemSalesDate);
    if (duplicateExists) {
      setPostUpMessage(
        isAr
          ? `مبيعات تاريخ (${itemSalesDate}) مسجلة مسبقاً! لا يمكن إدخال نفس التاريخ مرتين؛ يمكنك تعديل أو حذف السجل الموجود.`
          : `Sales for (${itemSalesDate}) are already recorded! Duplicate dates are blocked; edit or delete the existing record.`
      );
      return;
    }
    const items = Object.entries(dishSoldQtys)
      .filter(([, q]) => Number(q) > 0)
      .map(([recipeId, q]) => ({ recipeId: Number(recipeId), quantitySold: Number(q) }));
    if (items.length === 0) return;
    const res = await fetch("/api/sales/itemized", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ businessDate: itemSalesDate, channel: itemSalesChannel, items }),
    });
    if (res.ok) {
      const j = await res.json();
      setDishSoldQtys({});
      setPostUpMessage(isAr ? `تم حفظ مبيعات (${j.created} أطباق) وخصم (${j.deductedIngredientsCount} مكون) تلقائياً من المخزون.` : `Saved sales for ${j.created} dishes & auto-deducted ${j.deductedIngredientsCount} ingredients from stock.`);
      refreshLive();
    }
  }

  async function handleSaveChannelSales(e: React.FormEvent) {
    e.preventDefault();
    const targetDate = (msForm.businessDate || "").slice(0, 10);
    if (!targetDate) return;

    if (!editingSaleId) {
      const exists = manualSalesList.some((s) => (s.businessDate || "").slice(0, 10) === targetDate);
      if (exists) {
        setPostUpMessage(
          isAr
            ? `مبيعات تاريخ (${targetDate}) مسجلة مسبقاً! لا يمكن إدخال نفس التاريخ مرتين. استخدم زر "تعديل" بجانب السجل إذا أردت تعديله.`
            : `Sales for (${targetDate}) already exist! Entering the same date twice is not allowed. Use Edit on the row instead.`
        );
        return;
      }
    }

    if (editingSaleId) {
      const patchRes = await fetch("/api/sales/manual", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: editingSaleId, restaurantId: activeRestaurant?.id, ...msForm }),
      }).catch(() => null);
      if (!patchRes || !patchRes.ok) {
        await fetch(`/api/sales/manual?id=${editingSaleId}`, { method: "DELETE" }).catch(() => null);
        await fetch("/api/sales/manual", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ restaurantId: activeRestaurant?.id, ...msForm }),
        });
      }
      setEditingSaleId(null);
      setMsForm(EMPTY_CHANNEL_FORM(targetDate));
      setPostUpMessage(isAr ? `تم تعديل وحفظ مبيعات تاريخ (${targetDate}) وتصفير خانات الإدخال.` : `Updated sales for (${targetDate}) and reset inputs.`);
      refreshLive();
      return;
    }

    const res = await fetch("/api/sales/manual", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restaurantId: activeRestaurant?.id, ...msForm }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      setPostUpMessage(
        isAr
          ? (err.errorAr || err.error || `تعذر حفظ مبيعات تاريخ (${targetDate})، تأكد من عدم تكرار التاريخ.`)
          : (err.errorEn || err.error || `Failed to save sales for (${targetDate}).`)
      );
      return;
    }

    setMsForm(EMPTY_CHANNEL_FORM(targetDate));
    setPostUpMessage(isAr ? `تم حفظ مبيعات تاريخ (${targetDate}) وتصفير خانات الإدخال.` : `Saved sales for (${targetDate}) and reset input fields.`);
    refreshLive();
  }

  function startEditSaleRow(sale: DailySaleRecord) {
    setEditingSaleId(sale.id);
    setMsForm({
      businessDate: (sale.businessDate || "").slice(0, 10),
      talabatBhd: String(sale.talabatBhd ?? "0"),
      talabatGuests: String(sale.talabatGuests ?? "0"),
      keetaBhd: String(sale.keetaBhd ?? "0"),
      keetaGuests: String(sale.keetaGuests ?? "0"),
      jahezBhd: String(sale.jahezBhd ?? "0"),
      jahezGuests: String(sale.jahezGuests ?? "0"),
      ahlanBhd: String(sale.ahlanBhd ?? "0"),
      ahlanGuests: String(sale.ahlanGuests ?? "0"),
      cardBhd: String(sale.cardBhd ?? "0"),
      cardGuests: String(sale.cardGuests ?? "0"),
      cashBhd: String(sale.cashBhd ?? "0"),
      cashGuests: String(sale.cashGuests ?? "0"),
    });
    setPostUpMessage(
      isAr
        ? `جاري تعديل مبيعات تاريخ (${(sale.businessDate || "").slice(0, 10)})...`
        : `Editing sales for (${(sale.businessDate || "").slice(0, 10)})...`
    );
  }

  async function deleteSaleRow(sale: DailySaleRecord) {
    const dStr = (sale.businessDate || "").slice(0, 10);
    const confirmed = window.confirm(
      isAr
        ? `هل أنت متأكد من حذف سجل مبيعات تاريخ (${dStr})؟`
        : `Are you sure you want to delete sales record for (${dStr})?`
    );
    if (!confirmed) return;
    const res = await fetch(`/api/sales/manual?id=${sale.id}`, { method: "DELETE" });
    if (res.ok) {
      if (editingSaleId === sale.id) {
        setEditingSaleId(null);
        setMsForm(EMPTY_CHANNEL_FORM(dStr));
      }
      setPostUpMessage(isAr ? `تم حذف سجل مبيعات تاريخ (${dStr}).` : `Deleted sales record for (${dStr}).`);
      refreshLive();
    }
  }

  async function submitFullCountSheet() {
    const entries = dbData.products.filter((p) => sheetQuantities[p.id] !== undefined && sheetQuantities[p.id] !== "").map((p) => ({ productId: p.id, physicalQty: Number(sheetQuantities[p.id]), unitCostBhd: Number(p.unitCostBhd) }));
    if (entries.length === 0) return;
    const periodLabel = countFreq === "MONTHLY" ? countCycleMonth : countFreq === "WEEKLY" ? `${weekStartDay}-${weekEndDay}` : new Date().toISOString().slice(0, 10);
    await fetch("/api/operations/actions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "SUBMIT_BATCH_COUNT", restaurantId: activeRestaurant?.id, countType: countFreq, periodLabel, entries }) });
    setSheetQuantities({});
    setPostUpMessage(isAr ? `تم حفظ كشف الجرد الفعلي (${countFreq} — ${periodLabel}) وتحديث التقرير الشامل.` : `Saved ${countFreq} physical count sheet (${periodLabel}) & updated Master Report.`);
    refreshLive();
  }

  async function saveEditedEmployee(e: React.FormEvent) {
    e.preventDefault();
    if (!editingEmp) return;
    const res = await fetch("/api/labor/payroll", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...editingEmp, payrollMonth, restaurantId: activeRestaurant?.id }),
    });
    if (res.ok) {
      setEditingEmp(null);
      setPostUpMessage(isAr ? `تم تعديل بيانات وراتب الموظف لشهر (${payrollMonth}) بنجاح.` : `Employee salary & details updated for (${payrollMonth}).`);
      refreshLive(activeRestaurant?.id, payrollMonth);
    }
  }

  async function deleteEmployee(empId: number, empName: string) {
    const confirmed = window.confirm(
      isAr
        ? `هل أنت متأكد من حذف الموظف (${empName}) من كشف الرواتب؟`
        : `Are you sure you want to delete employee (${empName}) from payroll?`
    );
    if (!confirmed) return;
    const res = await fetch(
      `/api/labor/payroll?id=${empId}${activeRestaurant?.id ? `&restaurantId=${activeRestaurant.id}` : ""}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      setPostUpMessage(isAr ? `تم حذف الموظف (${empName}) من كشف الرواتب.` : `Deleted employee (${empName}) from payroll.`);
      refreshLive(activeRestaurant?.id, payrollMonth);
    }
  }

  async function approveMonthlyPayroll() {
    const totalBasic = payrollEmployees.reduce((s, e) => s + Number(e.basicSalaryBhd), 0);
    const totalDed = payrollEmployees.reduce((s, e) => s + e.totalDeductionsBhd, 0);
    const totalNet = payrollEmployees.reduce((s, e) => s + e.netPayableBhd, 0);
    const closedMonthNow = payrollMonth;
    const nextMonthNow = getNextMonthStr(closedMonthNow);
    const res = await fetch("/api/labor/payroll", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "APPROVE_PAYROLL", restaurantId: activeRestaurant?.id, payrollMonth: closedMonthNow, employeeCount: payrollEmployees.length, totalBasicBhd: totalBasic, totalDeductionsBhd: totalDed, totalNetPayableBhd: totalNet }),
    });
    if (res.ok) {
      setClosedPayrollMonths((prev) => (prev.includes(closedMonthNow) ? prev : [...prev, closedMonthNow]));
      setPayrollMonth(nextMonthNow);
      setPostUpMessage(
        isAr
          ? `تم إغلاق واعتماد ملف الرواتب لشهر (${closedMonthNow}) والانتقال تلقائياً إلى شهر (${nextMonthNow}).`
          : `Closed & approved payroll for (${closedMonthNow}) and moved to (${nextMonthNow}).`
      );
      refreshLive(activeRestaurant?.id, nextMonthNow);
    } else {
      const err = await res.json().catch(() => ({}));
      setPostUpMessage(
        isAr
          ? (err.errorAr || err.error || "تعذر إغلاق واعتماد الشهر الحالي.")
          : (err.errorEn || err.error || "Failed to close and approve payroll month.")
      );
    }
  }

  function printCountSheetPdf() {
    exportToPdfReport({
      titleAr: `كشف الجرد الفعلي للمخزون — ${countCycleMonth}`,
      titleEn: `Physical Inventory Count Sheet — ${countCycleMonth}`,
      isAr, currency,
      columns: [
        { key: "sku", label: "SKU" },
        { key: isAr ? "nameAr" : "nameEn", label: isAr ? "الصنف" : "Product" },
        { key: "storageZone", label: isAr ? "المخزن" : "Storage" },
        { key: "inventoryUnit", label: isAr ? "الوحدة" : "Unit" },
        { key: "enteredQty", label: isAr ? "الكمية الفعلية" : "Physical Qty" },
      ],
      rows: dbData.products.map((p) => ({ ...p, inventoryUnit: p.inventoryUnit || "KG", enteredQty: sheetQuantities[p.id] || "____________" })),
    });
  }

  function exportMasterReconciliationExcel() {
    if (!recon) return;
    exportToExcel("luqma-master-reconciliation", [{
      sheetName: "Master Formula",
      rows: [
        { Item: isAr ? "قيمة المواد المجرودة في المخازن (+)" : "Counted Inventory Value (+)", Amount_BHD: recon.countedInventoryValueBhd },
        { Item: isAr ? "إجمالي المشتريات (+)" : "Total Purchases (+)", Amount_BHD: recon.totalPurchasesBhd },
        { Item: isAr ? "إجمالي المبيعات (-)" : "Total Sales (-)", Amount_BHD: -recon.totalSalesBhd },
        { Item: isAr ? "إجمالي الهدر (-)" : "Total Waste (-)", Amount_BHD: -recon.totalWasteBhd },
        { Item: isAr ? "صافي المعادلة (المجرود + المشتريات - المبيعات - الهدر)" : "Net Formula (Inventory + Purchases - Sales - Waste)", Amount_BHD: recon.netReconciliationBhd },
      ],
    }], isAr);
  }

  function exportMasterReconciliationPdf() {
    if (!recon) return;
    exportToPdfReport({
      titleAr: `التقرير المالي الشامل للمخزون والتشغيل — ${countCycleMonth}`,
      titleEn: `Master Inventory & Operations Reconciliation Report — ${countCycleMonth}`,
      subtitle: isAr ? "المعادلة: قيمة المواد المجرودة + المشتريات - المبيعات - الهدر" : "Formula: Counted Inventory + Purchases - Sales - Waste",
      isAr, currency,
      columns: [
        { key: "label", label: isAr ? "البند" : "Line Item" },
        { key: "value", label: isAr ? "القيمة" : "Amount" },
      ],
      rows: [
        { label: isAr ? "قيمة المواد المجرودة في المخازن (+)" : "Counted Inventory Value (+)", value: formatCurrency(recon.countedInventoryValueBhd, currency) },
        { label: isAr ? "إجمالي المشتريات (+)" : "Total Purchases (+)", value: formatCurrency(recon.totalPurchasesBhd, currency) },
        { label: isAr ? "إجمالي المبيعات (-)" : "Total Sales (-)", value: `-${formatCurrency(recon.totalSalesBhd, currency)}` },
        { label: isAr ? "إجمالي الهدر (-)" : "Total Waste (-)", value: `-${formatCurrency(recon.totalWasteBhd, currency)}` },
        { label: isAr ? "الصافي النهائي (=)" : "Final Net (=)", value: formatCurrency(recon.netReconciliationBhd, currency) },
      ],
    });
  }

  const activeRestaurant =
    restaurantsList.find((r) => r.id === selectedRestaurantId) || restaurantsList[0] || null;

  async function handleRestaurantLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !activeRestaurant) return;
    setUploadingLogo(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const img = new Image();
          img.onload = () => {
            const maxDim = 320;
            const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
            const canvas = document.createElement("canvas");
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            const ctx = canvas.getContext("2d");
            if (!ctx) return resolve(String(reader.result));
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL("image/png", 0.9));
          };
          img.onerror = reject;
          img.src = String(reader.result);
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      const res = await fetch("/api/enterprise/restaurants", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: activeRestaurant.id, logoUrl: dataUrl }),
      });
      if (res.ok) {
        const j = await res.json();
        if (j.restaurant) {
          setRestaurantsList((prev) =>
            prev.map((r) => (r.id === j.restaurant.id ? { ...r, ...j.restaurant } : r))
          );
        }
        window.dispatchEvent(new Event("luqma:restaurant-updated"));
        setPostUpMessage(
          isAr
            ? "تم رفع شعار المطعم من الاستيديو بنجاح وسيظهر في الداشبورد وكشوف رواتب الموظفين."
            : "Restaurant logo uploaded successfully and applied to dashboard & employee payslips."
        );
      }
    } finally {
      setUploadingLogo(false);
      e.target.value = "";
    }
  }

  async function saveRestaurantCrNumber() {
    if (!activeRestaurant) return;
    const res = await fetch("/api/enterprise/restaurants", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restaurantId: activeRestaurant.id, crNumber: crInput }),
    });
    if (res.ok) {
      const j = await res.json();
      if (j.restaurant) {
        setRestaurantsList((prev) =>
          prev.map((r) => (r.id === j.restaurant.id ? { ...r, ...j.restaurant } : r))
        );
      }
      setEditingCr(false);
      window.dispatchEvent(new Event("luqma:restaurant-updated"));
      setPostUpMessage(
        isAr ? "تم تحديث رقم السجل التجاري بنجاح." : "Commercial Registration (CR) number updated."
      );
    }
  }

  const payrollTotals = payrollEmployees.reduce(
    (acc, e) => {
      const basic = Number(e.basicSalaryBhd || 0);
      const allowances = Number(e.allowancesBhd || 0);
      const overtime = Number(e.overtimePayBhd || 0);
      const bonuses = Number(e.bonusesBhd || 0);
      const gross = basic + allowances + overtime + bonuses;
      const absDed = Number(e.absenceDeductionsBhd || 0);
      const advances = Number(e.advancesBhd || 0);
      const sio = Number(e.sioDeductionBhd || 0);
      const deductions = Number(e.totalDeductionsBhd || 0);
      const net = Number(e.netPayableBhd || 0);
      return {
        basic: acc.basic + basic,
        allowances: acc.allowances + allowances,
        overtime: acc.overtime + overtime,
        bonuses: acc.bonuses + bonuses,
        gross: acc.gross + gross,
        absDed: acc.absDed + absDed,
        advances: acc.advances + advances,
        sio: acc.sio + sio,
        deductions: acc.deductions + deductions,
        net: acc.net + net,
      };
    },
    { basic: 0, allowances: 0, overtime: 0, bonuses: 0, gross: 0, absDed: 0, advances: 0, sio: 0, deductions: 0, net: 0 }
  );

  function exportAllEmployeesPayrollExcel() {
    const restLabel = isAr
      ? activeRestaurant?.nameAr || "المطعم / المؤسسة"
      : activeRestaurant?.nameEn || "Restaurant / Establishment";
    const crLabel = activeRestaurant?.crNumber || "—";
    const safeSlug = (activeRestaurant?.code || "restaurant").toLowerCase().replace(/[^a-z0-9-]+/g, "-");

    const rows: Record<string, string | number>[] = payrollEmployees.map((e, idx) => {
      const gross =
        Number(e.basicSalaryBhd || 0) +
        Number(e.allowancesBhd || 0) +
        Number(e.overtimePayBhd || 0) +
        Number(e.bonusesBhd || 0);
      return {
        [isAr ? "#" : "#"]: idx + 1,
        [isAr ? "اسم الموظف (عربي)" : "Employee Name (AR)"]: e.fullNameAr,
        [isAr ? "اسم الموظف (إنجليزي)" : "Employee Name (EN)"]: e.fullNameEn,
        [isAr ? "المسمى الوظيفي" : "Job Title"]: e.jobTitle,
        [isAr ? "دورة الراتب" : "Pay Cycle"]: `${e.payrollStartDay} → ${e.payrollEndDay}`,
        [isAr ? "الراتب الأساسي" : "Basic Salary"]: Number(Number(e.basicSalaryBhd || 0).toFixed(3)),
        [isAr ? "البدلات" : "Allowances"]: Number(Number(e.allowancesBhd || 0).toFixed(3)),
        [isAr ? "ساعات إضافية" : "Overtime Hrs"]: Number(e.overtimeHours || 0),
        [isAr ? "قيمة الإضافي" : "Overtime Pay"]: Number(Number(e.overtimePayBhd || 0).toFixed(3)),
        [isAr ? "المكافآت" : "Bonuses"]: Number(Number(e.bonusesBhd || 0).toFixed(3)),
        [isAr ? "إجمالي المستحقات" : "Gross Earnings"]: Number(gross.toFixed(3)),
        [isAr ? "أيام الغياب" : "Absence Days"]: Number(e.totalAbsenceDays || 0),
        [isAr ? "خصم الغياب" : "Absence Deduction"]: Number(Number(e.absenceDeductionsBhd || 0).toFixed(3)),
        [isAr ? "السُلف" : "Advances"]: Number(Number(e.advancesBhd || 0).toFixed(3)),
        [isAr ? "التأمينات (SIO)" : "SIO Deduction"]: Number(Number(e.sioDeductionBhd || 0).toFixed(3)),
        [isAr ? "إجمالي الخصومات" : "Total Deductions"]: Number(Number(e.totalDeductionsBhd || 0).toFixed(3)),
        [isAr ? "صافي الراتب المستحق" : "Net Payable"]: Number(Number(e.netPayableBhd || 0).toFixed(3)),
      };
    });

    rows.push({
      [isAr ? "#" : "#"]: isAr ? "المجموع الإجمالي" : "TOTAL",
      [isAr ? "اسم الموظف (عربي)" : "Employee Name (AR)"]: `${restLabel} (${isAr ? "س.ت" : "CR"}: ${crLabel})`,
      [isAr ? "اسم الموظف (إنجليزي)" : "Employee Name (EN)"]: `${payrollEmployees.length} ${isAr ? "موظف" : "Employees"}`,
      [isAr ? "المسمى الوظيفي" : "Job Title"]: "—",
      [isAr ? "دورة الراتب" : "Pay Cycle"]: payrollMonth,
      [isAr ? "الراتب الأساسي" : "Basic Salary"]: Number(payrollTotals.basic.toFixed(3)),
      [isAr ? "البدلات" : "Allowances"]: Number(payrollTotals.allowances.toFixed(3)),
      [isAr ? "ساعات إضافية" : "Overtime Hrs"]: "—",
      [isAr ? "قيمة الإضافي" : "Overtime Pay"]: Number(payrollTotals.overtime.toFixed(3)),
      [isAr ? "المكافآت" : "Bonuses"]: Number(payrollTotals.bonuses.toFixed(3)),
      [isAr ? "إجمالي المستحقات" : "Gross Earnings"]: Number(payrollTotals.gross.toFixed(3)),
      [isAr ? "أيام الغياب" : "Absence Days"]: "—",
      [isAr ? "خصم الغياب" : "Absence Deduction"]: Number(payrollTotals.absDed.toFixed(3)),
      [isAr ? "السُلف" : "Advances"]: Number(payrollTotals.advances.toFixed(3)),
      [isAr ? "التأمينات (SIO)" : "SIO Deduction"]: Number(payrollTotals.sio.toFixed(3)),
      [isAr ? "إجمالي الخصومات" : "Total Deductions"]: Number(payrollTotals.deductions.toFixed(3)),
      [isAr ? "صافي الراتب المستحق" : "Net Payable"]: Number(payrollTotals.net.toFixed(3)),
    });

    const summaryRows: Record<string, string | number>[] = [
      { [isAr ? "البيان" : "Field"]: isAr ? "اسم المطعم / المؤسسة" : "Restaurant / Establishment", [isAr ? "القيمة" : "Value"]: restLabel },
      { [isAr ? "البيان" : "Field"]: isAr ? "رقم السجل التجاري (CR)" : "Commercial Registration (CR)", [isAr ? "القيمة" : "Value"]: crLabel },
      { [isAr ? "البيان" : "Field"]: isAr ? "شهر كشف الرواتب" : "Payroll Month", [isAr ? "القيمة" : "Value"]: payrollMonth },
      { [isAr ? "البيان" : "Field"]: isAr ? "إجمالي عدد الموظفين" : "Total Employees", [isAr ? "القيمة" : "Value"]: payrollEmployees.length },
      { [isAr ? "البيان" : "Field"]: isAr ? "مجموع الرواتب الأساسية" : "Total Basic Salaries", [isAr ? "القيمة" : "Value"]: Number(payrollTotals.basic.toFixed(3)) },
      { [isAr ? "البيان" : "Field"]: isAr ? "مجموع البدلات" : "Total Allowances", [isAr ? "القيمة" : "Value"]: Number(payrollTotals.allowances.toFixed(3)) },
      { [isAr ? "البيان" : "Field"]: isAr ? "مجموع الساعات الإضافية" : "Total Overtime Pay", [isAr ? "القيمة" : "Value"]: Number(payrollTotals.overtime.toFixed(3)) },
      { [isAr ? "البيان" : "Field"]: isAr ? "مجموع المكافآت" : "Total Bonuses", [isAr ? "القيمة" : "Value"]: Number(payrollTotals.bonuses.toFixed(3)) },
      { [isAr ? "البيان" : "Field"]: isAr ? "مجموع الخصومات" : "Total Deductions", [isAr ? "القيمة" : "Value"]: Number(payrollTotals.deductions.toFixed(3)) },
      { [isAr ? "البيان" : "Field"]: isAr ? "المجموع النهائي لصافي الرواتب" : "Grand Total Net Payable", [isAr ? "القيمة" : "Value"]: Number(payrollTotals.net.toFixed(3)) },
    ];

    exportToExcel(
      `payroll-${safeSlug}-${payrollMonth}`,
      [
        { sheetName: `Payroll-${payrollMonth}`, rows },
        { sheetName: isAr ? "ملخص الرواتب" : "Summary", rows: summaryRows },
      ],
      isAr
    );
  }

  function exportAllEmployeesPayrollPdf() {
    const pdfRows = payrollEmployees.map((e, idx) => {
      const gross =
        Number(e.basicSalaryBhd || 0) +
        Number(e.allowancesBhd || 0) +
        Number(e.overtimePayBhd || 0) +
        Number(e.bonusesBhd || 0);
      return {
        idx: String(idx + 1),
        name: isAr ? `${e.fullNameAr} (${e.jobTitle})` : `${e.fullNameEn} (${e.jobTitle})`,
        cycle: `${e.payrollStartDay} → ${e.payrollEndDay}`,
        basic: formatCurrency(e.basicSalaryBhd, currency),
        allowances: formatCurrency(e.allowancesBhd || 0, currency),
        overtimeBonus: formatCurrency(Number(e.overtimePayBhd || 0) + Number(e.bonusesBhd || 0), currency),
        gross: formatCurrency(gross, currency),
        absences: `${e.totalAbsenceDays} d`,
        deductions: `-${formatCurrency(e.totalDeductionsBhd, currency)}`,
        net: formatCurrency(e.netPayableBhd, currency),
      };
    });

    pdfRows.push({
      idx: isAr ? "المجموع" : "TOTAL",
      name: isAr ? `إجمالي الموظفين (${payrollEmployees.length})` : `Total Staff (${payrollEmployees.length})`,
      cycle: payrollMonth,
      basic: formatCurrency(payrollTotals.basic, currency),
      allowances: formatCurrency(payrollTotals.allowances, currency),
      overtimeBonus: formatCurrency(payrollTotals.overtime + payrollTotals.bonuses, currency),
      gross: formatCurrency(payrollTotals.gross, currency),
      absences: "—",
      deductions: `-${formatCurrency(payrollTotals.deductions, currency)}`,
      net: formatCurrency(payrollTotals.net, currency),
    });

    exportToPdfReport({
      titleAr: `كشف رواتب وتفاصيل جميع الموظفين — شهر (${payrollMonth})`,
      titleEn: `Complete Staff Payroll Roster — (${payrollMonth})`,
      subtitle: isAr
        ? `يشمل تفاصيل كل موظف والمجموع الإجمالي للرواتب المستحقة`
        : `Includes individual employee breakdown and total payroll summary`,
      isAr,
      currency,
      restaurantNameAr: activeRestaurant?.nameAr,
      restaurantNameEn: activeRestaurant?.nameEn,
      crNumber: activeRestaurant?.crNumber || "",
      logoUrl: activeRestaurant?.logoUrl || null,
      whiteLabelOnly: true,
      kpis: [
        { label: isAr ? "عدد الموظفين" : "Total Employees", value: String(payrollEmployees.length) },
        { label: isAr ? "مجموع الرواتب الأساسية" : "Total Basic Salaries", value: formatCurrency(payrollTotals.basic, currency) },
        { label: isAr ? "مجموع الخصومات" : "Total Deductions", value: formatCurrency(payrollTotals.deductions, currency) },
        { label: isAr ? "المجموع النهائي للرواتب" : "Total Net Payroll", value: formatCurrency(payrollTotals.net, currency) },
      ],
      columns: [
        { key: "idx", label: "#" },
        { key: "name", label: isAr ? "الموظف والوظيفة" : "Employee & Role" },
        { key: "cycle", label: isAr ? "الدورة" : "Cycle" },
        { key: "basic", label: isAr ? "الأساسي" : "Basic" },
        { key: "allowances", label: isAr ? "البدلات" : "Allowances" },
        { key: "overtimeBonus", label: isAr ? "الإضافي والمكافآت" : "OT & Bonus" },
        { key: "gross", label: isAr ? "الإجمالي" : "Gross" },
        { key: "absences", label: isAr ? "الغياب" : "Absences" },
        { key: "deductions", label: isAr ? "الخصومات" : "Deductions" },
        { key: "net", label: isAr ? "صافي الراتب" : "Net Payable" },
      ],
      rows: pdfRows,
    });
  }

  const invoiceDraftTotal = invLines.reduce((sum, l) => sum + (Number(l.qty) || 0) * (Number(l.unitPriceBhd) || 0), 0);

  return (
    <AppShell>
      {recon && (
        <div className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-bold ${recon.shouldShowMonthEndAlert ? "bg-red-50 border-red-300 text-red-800" : "bg-sky-50 border-sky-200 text-sky-900"}`}>
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 shrink-0" />
            <span>
              {isAr
                ? `التاريخ الحالي: ${recon.todayDate} · شهر الرواتب النشط: ${payrollMonth} · شهر الجرد النشط: ${countCycleMonth}`
                : `Today: ${recon.todayDate} · Active Payroll Month: ${payrollMonth} · Active Count Month: ${countCycleMonth}`}
            </span>
          </div>
          <Link href="/pos" className="px-3 py-1 rounded-lg bg-[#091E36] text-white">{isAr ? "مركز نقاط البيع" : "POS Hub"}</Link>
        </div>
      )}

      {activeRestaurant && (
        <div className="mb-4 p-3.5 rounded-xl border border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {activeRestaurant.logoUrl ? (
              <img
                src={activeRestaurant.logoUrl}
                alt={activeRestaurant.nameAr}
                className="w-12 h-12 rounded-xl object-contain border border-slate-200 bg-slate-50 p-1"
              />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-[#091E36] text-white flex items-center justify-center font-bold text-base">
                {(isAr ? activeRestaurant.nameAr : activeRestaurant.nameEn).charAt(0)}
              </div>
            )}
            <div className="text-xs">
              <div className="font-bold text-sm text-[#091E36] flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[#009B4D]" />
                <span>{isAr ? activeRestaurant.nameAr : activeRestaurant.nameEn}</span>
              </div>
              <div className="text-slate-600 font-semibold mt-0.5 flex flex-wrap items-center gap-2">
                {editingCr ? (
                  <span className="inline-flex items-center gap-1.5">
                    <input
                      value={crInput}
                      onChange={(e) => setCrInput(e.target.value)}
                      placeholder="CR-XXXXXX-X"
                      className="border rounded px-2 py-0.5 text-xs bg-white"
                    />
                    <button
                      type="button"
                      onClick={saveRestaurantCrNumber}
                      className="px-2 py-0.5 rounded bg-[#009B4D] text-white font-bold"
                    >
                      {isAr ? "حفظ" : "Save"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingCr(false)}
                      className="px-2 py-0.5 rounded border text-slate-500"
                    >
                      {isAr ? "إلغاء" : "Cancel"}
                    </button>
                  </span>
                ) : (
                  <>
                    <span>
                      {isAr
                        ? `رقم السجل التجاري (CR): ${activeRestaurant.crNumber || "غير مسجل"}`
                        : `Commercial Registration (CR): ${activeRestaurant.crNumber || "Not set"}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setCrInput(activeRestaurant.crNumber || "");
                        setEditingCr(true);
                      }}
                      className="text-[11px] text-[#0284C7] underline font-bold"
                    >
                      {isAr ? "تعديل السجل" : "Edit CR"}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {isSuperAdminUser && restaurantsList.length > 1 && (
              <select
                value={activeRestaurant.id}
                onChange={(e) => {
                  const nextId = Number(e.target.value);
                  setSelectedRestaurantId(nextId);
                  refreshLive(nextId);
                }}
                className="border border-slate-300 rounded-lg px-2.5 py-2 bg-slate-50 font-bold text-[#091E36]"
              >
                {restaurantsList.map((r) => (
                  <option key={r.id} value={r.id}>
                    {isAr ? r.nameAr : r.nameEn} {r.crNumber ? `(${r.crNumber})` : ""}
                  </option>
                ))}
              </select>
            )}
            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#091E36] text-white font-bold cursor-pointer hover:bg-slate-800 transition">
              <Upload className="w-3.5 h-3.5 text-[#F59500]" />
              <span>
                {uploadingLogo
                  ? isAr ? "جاري رفع الشعار..." : "Uploading..."
                  : isAr ? "رفع شعار المطعم من الاستيديو" : "Upload Logo from Gallery"}
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={handleRestaurantLogoUpload}
                disabled={uploadingLogo}
                className="hidden"
              />
            </label>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3 mb-5 tabular-nums">
        <div className="bg-white rounded-xl border p-4"><div className="text-xs text-slate-500">{isAr ? "قيمة المجرود بالمخازن" : "Counted Stock Value"}</div><div className="text-lg font-bold text-[#091E36] mt-1">{formatCurrency(recon?.countedInventoryValueBhd || 0, currency)}</div></div>
        <div className="bg-white rounded-xl border p-4"><div className="text-xs text-slate-500">{isAr ? "إجمالي المشتريات" : "Total Purchases"}</div><div className="text-lg font-bold text-[#0284C7] mt-1">{formatCurrency(recon?.totalPurchasesBhd || 0, currency)}</div></div>
        <div className="bg-white rounded-xl border p-4"><div className="text-xs text-slate-500">{isAr ? "إجمالي المبيعات" : "Total Sales"}</div><div className="text-lg font-bold text-[#009B4D] mt-1">{formatCurrency(recon?.totalSalesBhd || 0, currency)}</div></div>
        <div className="bg-white rounded-xl border p-4"><div className="text-xs text-slate-500">{isAr ? "إجمالي الهدر" : "Total Waste"}</div><div className="text-lg font-bold text-red-600 mt-1">{formatCurrency(recon?.totalWasteBhd || 0, currency)}</div></div>
        <div className="bg-[#091E36] text-white rounded-xl p-4"><div className="text-xs text-slate-300">{isAr ? "صافي المعادلة الشاملة" : "Net Reconciliation"}</div><div className="text-lg font-bold text-[#F59500] mt-1">{formatCurrency(recon?.netReconciliationBhd || 0, currency)}</div></div>
      </div>

      {postUpMessage && <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-bold text-[#009B4D]">{postUpMessage}</div>}

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="flex overflow-x-auto border-b border-slate-200 bg-slate-50 px-2">
          {TABS.map((tab) => (
            <button key={tab.id} onClick={() => setActiveTab(tab.id)} className={`px-4 py-3 text-sm font-semibold whitespace-nowrap border-b-2 transition ${activeTab === tab.id ? "border-[#009B4D] text-[#091E36] bg-white" : "border-transparent text-slate-500"}`}>
              {isAr ? tab.ar : tab.en}
            </button>
          ))}
        </div>

        <div className="p-5">
          {activeTab === "purchasing" && (
            <div className="space-y-6 text-xs">
              <div className="flex flex-wrap justify-between items-end gap-3">
                <h2 className="font-bold text-sm text-[#091E36]">{isAr ? "إضافة فاتورة مشتريات (تحدّث أسعار المواد الخام والوصفات تلقائياً)" : "Add Purchase Invoice (Auto-Updates Raw Material & Recipe Costs)"}</h2>
                <div className="flex items-end gap-2">
                  <div>
                    <label className="block font-bold mb-1 text-slate-600">{isAr ? "إضافة مورد جديد" : "New Supplier Name"}</label>
                    <input value={newSupplierName} onChange={(e) => setNewSupplierName(e.target.value)} className="border rounded-lg px-2.5 py-1.5" />
                  </div>
                  <button type="button" onClick={addQuickSupplier} className="h-[34px] px-3 rounded-lg bg-[#091E36] text-white font-bold">+ {isAr ? "حفظ المورد" : "Add Supplier"}</button>
                </div>
              </div>

              <form onSubmit={submitPurchaseInvoice} className="p-4 rounded-xl border bg-slate-50 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                  <div>
                    <label className="block font-bold mb-1 text-slate-600">{isAr ? "المورد (إجباري)" : "Supplier (Required)"}</label>
                    <select required value={invSupplierId} onChange={(e) => setInvSupplierId(e.target.value)} className="w-full border rounded-lg px-2.5 py-2 bg-white font-bold">
                      <option value="">-- {isAr ? "اختر المورد" : "Select Supplier"} --</option>
                      {suppliersList.map((s) => <option key={s.id} value={s.id}>{isAr ? s.nameAr : s.nameEn}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold mb-1 text-slate-600">{isAr ? "تاريخ الفاتورة (إجباري)" : "Invoice Date (Required)"}</label>
                    <input required type="date" value={invDate} onChange={(e) => setInvDate(e.target.value)} className="w-full border rounded-lg px-2.5 py-2 bg-white font-bold" />
                  </div>
                  <div>
                    <label className="block font-bold mb-1 text-slate-600">{isAr ? "رقم الفاتورة" : "Invoice Number"}</label>
                    <input required value={invNumber} onChange={(e) => setInvNumber(e.target.value)} className="w-full border rounded-lg px-2.5 py-2 bg-white" />
                  </div>
                  <div>
                    <label className="block font-bold mb-1 text-slate-600">{isAr ? "حرارة الاستلام (°C)" : "Delivery Temp (°C)"}</label>
                    <input type="number" step="0.1" value={invTempC} onChange={(e) => setInvTempC(e.target.value)} className="w-full border rounded-lg px-2.5 py-2 bg-white" />
                  </div>
                  <div>
                    <label className="block font-bold mb-1 text-slate-600">{isAr ? "ملاحظات الفاتورة" : "Invoice Notes"}</label>
                    <input value={invNotes} onChange={(e) => setInvNotes(e.target.value)} className="w-full border rounded-lg px-2.5 py-2 bg-white" />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="hidden md:grid grid-cols-6 gap-2 text-[11px] font-bold text-slate-500 px-1">
                    <span className="col-span-2">{isAr ? "المادة الخام / الصنف" : "Raw Material"}</span>
                    <span>{isAr ? "وحدة القياس" : "Unit"}</span>
                    <span>{isAr ? "الكمية" : "Quantity"}</span>
                    <span>{isAr ? "سعر الوحدة (BHD)" : "Unit Price (BHD)"}</span>
                    <span>{isAr ? "إجمالي الصنف" : "Line Total"}</span>
                  </div>
                  {invLines.map((line, idx) => {
                    const lineTotal = (Number(line.qty) || 0) * (Number(line.unitPriceBhd) || 0);
                    return (
                      <div key={idx} className="grid grid-cols-1 md:grid-cols-6 gap-2 items-center">
                        <select required value={line.productId} onChange={(e) => { const prod = dbData.products.find((p) => String(p.id) === e.target.value); setInvLines((prev) => prev.map((r, i) => i === idx ? { ...r, productId: e.target.value, unit: prod?.inventoryUnit || r.unit, unitPriceBhd: prod ? prod.unitCostBhd : r.unitPriceBhd } : r)); }} className="border rounded-lg px-2.5 py-2 bg-white md:col-span-2">
                          <option value="">-- {isAr ? "اختر الصنف" : "Select Item"} --</option>
                          {dbData.products.map((p) => <option key={p.id} value={p.id}>{isAr ? p.nameAr : p.nameEn} ({p.sku})</option>)}
                        </select>
                        <select value={line.unit} onChange={(e) => setInvLines((prev) => prev.map((r, i) => i === idx ? { ...r, unit: e.target.value } : r))} className="border rounded-lg px-2 py-2 bg-white font-bold">
                          <option value="KG">KG ({isAr ? "كيلو" : "Kg"})</option>
                          <option value="G">G ({isAr ? "غرام" : "Gram"})</option>
                          <option value="L">L ({isAr ? "لتر" : "Liter"})</option>
                          <option value="ML">ML ({isAr ? "مل" : "ML"})</option>
                          <option value="PCS">PCS ({isAr ? "بالحبة" : "Unit"})</option>
                          <option value="BOX">BOX ({isAr ? "كرتون" : "Box"})</option>
                        </select>
                        <input type="number" step="0.001" value={line.qty} onChange={(e) => setInvLines((prev) => prev.map((r, i) => i === idx ? { ...r, qty: e.target.value } : r))} className="border rounded-lg px-2.5 py-2 bg-white" />
                        <input type="number" step="0.001" value={line.unitPriceBhd} onChange={(e) => setInvLines((prev) => prev.map((r, i) => i === idx ? { ...r, unitPriceBhd: e.target.value } : r))} className="border rounded-lg px-2.5 py-2 bg-white" />
                        <div className="flex justify-between items-center px-2 font-bold tabular-nums text-[#009B4D]">
                          <span>{formatCurrency(lineTotal, currency)}</span>
                          {invLines.length > 1 && <button type="button" onClick={() => setInvLines((prev) => prev.filter((_, i) => i !== idx))} className="text-red-600">×</button>}
                        </div>
                      </div>
                    );
                  })}
                  <div className="flex flex-wrap justify-between items-center pt-2 border-t">
                    <button type="button" onClick={() => setInvLines((prev) => [...prev, { productId: "", unit: "KG", qty: "1", unitPriceBhd: "1.000" }])} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border bg-white font-bold"><Plus className="w-3.5 h-3.5" /> {isAr ? "إضافة صنف آخر" : "Add Line Item"}</button>
                    <div className="flex items-center gap-4 tabular-nums">
                      <span className="font-bold text-sm">{isAr ? "إجمالي الفاتورة:" : "Total:"} {formatCurrency(invoiceDraftTotal, currency)}</span>
                      <button type="submit" className="px-4 py-2 rounded-lg bg-[#009B4D] text-white font-bold">{isAr ? "حفظ الفاتورة" : "Save Invoice"}</button>
                    </div>
                  </div>
                </div>
              </form>

              <table className="w-full text-xs text-right tabular-nums">
                <thead className="bg-slate-50 border-b">
                  <tr><th className="p-2">{isAr ? "التاريخ" : "Date"}</th><th className="p-2">{isAr ? "رقم الفاتورة" : "Invoice #"}</th><th className="p-2">{isAr ? "المورد" : "Supplier"}</th><th className="p-2">{isAr ? "الأصناف" : "Items"}</th><th className="p-2">{isAr ? "الإجمالي" : "Total"}</th></tr>
                </thead>
                <tbody className="divide-y">
                  {dbData.purchaseOrders.map((po) => {
                    const sup = suppliersList.find((s) => s.id === po.supplierId);
                    const itemsForPo = poItemsList.filter((i) => i.poId === po.id);
                    return (
                      <tr key={po.id}>
                        <td className="p-2 font-semibold">{po.invoiceDate || "—"}</td>
                        <td className="p-2 font-bold">{po.invoiceNumber || po.poNumber}</td>
                        <td className="p-2">{sup ? (isAr ? sup.nameAr : sup.nameEn) : `#${po.supplierId}`}</td>
                        <td className="p-2 text-[11px]">{itemsForPo.map((it) => { const pr = dbData.products.find((p) => p.id === it.productId); return `${pr ? (isAr ? pr.nameAr : pr.nameEn) : `#${it.productId}`} (${it.receivedQty} ${it.unit || "KG"} × ${it.unitPriceBhd})`; }).join(" | ") || "—"}</td>
                        <td className="p-2 font-bold text-[#009B4D]">{formatCurrency(po.totalBhd, currency)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === "inventory" && (
            <div className="space-y-6 text-xs">
              {recon && (
                <div className="p-4 rounded-xl border-2 border-[#091E36] bg-slate-50 space-y-3">
                  <div className="flex flex-wrap justify-between items-center gap-2">
                    <h2 className="font-bold text-sm text-[#091E36] flex items-center gap-2">
                      <Calculator className="w-4 h-4 text-[#F59500]" />
                      {isAr ? `التقرير الشامل للمخزون (${countCycleMonth}): المجرود + المشتريات - المبيعات - الهدر` : `Master Reconciliation (${countCycleMonth}): Inventory + Purchases - Sales - Waste`}
                    </h2>
                    <ReportExportBar compact onExportExcel={exportMasterReconciliationExcel} onExportPdf={exportMasterReconciliationPdf} />
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-5 gap-2 tabular-nums">
                    <div className="p-2.5 rounded-lg bg-white border"><div className="text-slate-500">{isAr ? "قيمة المواد المجرودة (+)" : "Counted Stock (+)"}</div><div className="font-bold text-sm mt-0.5">{formatCurrency(recon.countedInventoryValueBhd, currency)}</div></div>
                    <div className="p-2.5 rounded-lg bg-white border"><div className="text-slate-500">{isAr ? "المشتريات (+)" : "Purchases (+)"}</div><div className="font-bold text-sm text-[#0284C7] mt-0.5">+{formatCurrency(recon.totalPurchasesBhd, currency)}</div></div>
                    <div className="p-2.5 rounded-lg bg-white border"><div className="text-slate-500">{isAr ? "المبيعات (-)" : "Sales (-)"}</div><div className="font-bold text-sm text-[#009B4D] mt-0.5">-{formatCurrency(recon.totalSalesBhd, currency)}</div></div>
                    <div className="p-2.5 rounded-lg bg-white border"><div className="text-slate-500">{isAr ? "الهدر (-)" : "Waste (-)"}</div><div className="font-bold text-sm text-red-600 mt-0.5">-{formatCurrency(recon.totalWasteBhd, currency)}</div></div>
                    <div className="p-2.5 rounded-lg bg-[#091E36] text-white"><div className="text-slate-300">{isAr ? "صافي المعادلة (=)" : "Final Net (=)"}</div><div className="font-bold text-sm text-[#F59500] mt-0.5">{formatCurrency(recon.netReconciliationBhd, currency)}</div></div>
                  </div>
                </div>
              )}

              <AvtAndPriceAlertsPanel />

              <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-3">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <div>
                    <h3 className="font-bold text-sm text-[#091E36]">
                      {isAr ? `سجل الجرود المكتملة (${filteredCompletedCounts.length})` : `Completed Counts Archive (${filteredCompletedCounts.length})`}
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      {isAr ? "استعرض جميع الجرود المكتملة حسب النوع أو الصنف مع الكميات الفعلية والدفترية والفروقات" : "Browse every completed count by type or item with book qty, physical qty, and variance"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={completedCountTypeFilter}
                      onChange={(e) => setCompletedCountTypeFilter(e.target.value as "ALL" | "MONTHLY" | "WEEKLY" | "DAILY")}
                      className="border rounded-lg px-2.5 py-1.5 bg-slate-50 font-bold"
                    >
                      <option value="ALL">{isAr ? "كل الأنواع" : "All Types"}</option>
                      <option value="MONTHLY">{isAr ? "شهري (MONTHLY)" : "Monthly"}</option>
                      <option value="WEEKLY">{isAr ? "أسبوعي (WEEKLY)" : "Weekly"}</option>
                      <option value="DAILY">{isAr ? "يومي (DAILY)" : "Daily"}</option>
                    </select>
                    <input
                      value={completedCountSearch}
                      onChange={(e) => setCompletedCountSearch(e.target.value)}
                      placeholder={isAr ? "بحث باسم الصنف أو SKU..." : "Search item or SKU..."}
                      className="border rounded-lg px-2.5 py-1.5 bg-white w-48"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto border rounded-lg max-h-72">
                  <table className="w-full text-xs text-right tabular-nums">
                    <thead className="bg-slate-50 border-b sticky top-0">
                      <tr>
                        <th className="p-2">#</th>
                        <th className="p-2">{isAr ? "نوع الجرد" : "Count Type"}</th>
                        <th className="p-2">{isAr ? "الصنف" : "Product"}</th>
                        <th className="p-2">{isAr ? "الرصيد الدفتري" : "Book Qty"}</th>
                        <th className="p-2">{isAr ? "الكمية الفعلية" : "Physical Qty"}</th>
                        <th className="p-2">{isAr ? "الفرق (الكمية)" : "Variance Qty"}</th>
                        <th className="p-2">{isAr ? "قيمة الفرق" : "Variance Value"}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {filteredCompletedCounts.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="p-4 text-center text-slate-400">
                            {isAr ? "لا توجد جرود مكتملة مطابقة للتصفية الحالية." : "No completed counts match the current filter."}
                          </td>
                        </tr>
                      ) : (
                        filteredCompletedCounts.map((c) => {
                          const prod = dbData.products.find((p) => p.id === c.productId);
                          const varQty = Number(c.varianceQty || 0);
                          const varVal = Number(c.varianceValueBhd || 0);
                          return (
                            <tr key={c.id}>
                              <td className="p-2 font-mono text-slate-500">#{c.id}</td>
                              <td className="p-2"><span className="px-2 py-0.5 rounded bg-slate-100 font-bold">{c.countType}</span></td>
                              <td className="p-2 font-bold text-[#091E36]">{prod ? (isAr ? prod.nameAr : prod.nameEn) : `#${c.productId}`}</td>
                              <td className="p-2">{c.bookQty}</td>
                              <td className="p-2 font-bold">{c.physicalQty}</td>
                              <td className={`p-2 font-bold ${varQty < 0 ? "text-red-600" : varQty > 0 ? "text-[#009B4D]" : "text-slate-600"}`}>{c.varianceQty}</td>
                              <td className={`p-2 font-bold ${varVal < 0 ? "text-red-600" : "text-[#091E36]"}`}>{formatCurrency(varVal, currency)}</td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex flex-wrap justify-between items-center gap-3 pt-2 border-t">
                <h2 className="font-bold text-sm text-[#091E36] flex items-center gap-2"><ClipboardList className="w-4 h-4 text-[#009B4D]" /> {isAr ? "كشف الجرد الفعلي للأصناف" : "Physical Inventory Count Sheet"}</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <button onClick={printCountSheetPdf} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#091E36] text-white font-bold"><Printer className="w-3.5 h-3.5 text-[#F59500]" /> {isAr ? "طباعة كشف الجرد" : "Print Sheet"}</button>
                  <button onClick={() => setBlindCount(!blindCount)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border font-semibold"><Lock className="w-3.5 h-3.5 text-[#F59500]" /> {blindCount ? (isAr ? "الجرد الأعمى: مفعل" : "Blind Count: ON") : (isAr ? "الجرد الأعمى: معطل" : "Blind Count: OFF")}</button>
                  <button type="button" onClick={closeAndApproveCountMonth} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#009B4D] text-white font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {isAr ? `إغلاق واعتماد جرد (${countCycleMonth})` : `Close & Approve Count (${countCycleMonth})`}
                  </button>
                </div>
              </div>

              <div className="p-3 rounded-xl border bg-slate-50 flex flex-wrap items-center gap-3">
                <label className="font-bold">{isAr ? "شهر الجرد :" : "Count Month:"}</label>
                <input
                  type="month"
                  value={countCycleMonth}
                  onChange={(e) => handleCountCycleMonthChange(e.target.value)}
                  className="border rounded-lg px-3 py-1.5 bg-white font-bold"
                />
                <label className="font-bold">{isAr ? "نوع الجرد:" : "Count Type:"}</label>
                <select value={countFreq} onChange={(e) => setCountFreq(e.target.value as "MONTHLY" | "WEEKLY" | "DAILY")} className="border rounded-lg px-3 py-1.5 bg-white font-bold">
                  <option value="MONTHLY">{isAr ? "جرد شهري (إجباري)" : "Monthly Count (Mandatory)"}</option>
                  <option value="WEEKLY">{isAr ? "جرد أسبوعي (اختياري)" : "Weekly Count (Optional)"}</option>
                  <option value="DAILY">{isAr ? "جرد يومي (اختياري)" : "Daily Count (Optional)"}</option>
                </select>
                {countFreq === "WEEKLY" && (
                  <div className="flex items-center gap-2">
                    <span>{isAr ? "من:" : "From:"}</span>
                    <select value={weekStartDay} onChange={(e) => setWeekStartDay(e.target.value)} className="border rounded px-2 py-1 bg-white">{WEEK_DAYS.map((d) => <option key={d.val} value={d.val}>{isAr ? d.ar : d.en}</option>)}</select>
                    <span>{isAr ? "إلى:" : "To:"}</span>
                    <select value={weekEndDay} onChange={(e) => setWeekEndDay(e.target.value)} className="border rounded px-2 py-1 bg-white">{WEEK_DAYS.map((d) => <option key={d.val} value={d.val}>{isAr ? d.ar : d.en}</option>)}</select>
                  </div>
                )}
              </div>

              <div className="overflow-x-auto border rounded-xl">
                <table className="w-full text-xs text-right tabular-nums">
                  <thead className="bg-[#091E36] text-white">
                    <tr><th className="p-2.5">SKU</th><th className="p-2.5">{isAr ? "الصنف" : "Product"}</th><th className="p-2.5">{isAr ? "المخزن" : "Storage"}</th><th className="p-2.5">{isAr ? "الوحدة" : "Unit"}</th><th className="p-2.5">{isAr ? "آخر سعر شراء" : "Unit Cost"}</th><th className="p-2.5">{isAr ? "الكمية الفعلية المجردة" : "Enter Physical Qty"}</th></tr>
                  </thead>
                  <tbody className="divide-y">
                    {dbData.products.map((p) => (
                      <tr key={p.id}>
                        <td className="p-2.5 font-mono">{p.sku}</td>
                        <td className="p-2.5 font-bold">{isAr ? p.nameAr : p.nameEn}</td>
                        <td className="p-2.5">{p.storageZone}</td>
                        <td className="p-2.5">{p.inventoryUnit || "KG"}</td>
                        <td className="p-2.5">{formatCurrency(p.unitCostBhd, currency)}</td>
                        <td className="p-2.5"><input type="number" step="0.001" placeholder="0.000" value={sheetQuantities[p.id] ?? ""} onChange={(e) => setSheetQuantities((prev) => ({ ...prev, [p.id]: e.target.value }))} className="w-32 border rounded-lg px-2.5 py-1.5 font-bold bg-white" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex justify-end">
                <button onClick={submitFullCountSheet} className="px-5 py-2.5 rounded-lg bg-[#009B4D] text-white font-bold">{isAr ? "حفظ كشف الجرد الفعلي" : "Save Physical Count Sheet"}</button>
              </div>

              <div className="border-t pt-4">
                <h3 className="font-bold text-[#091E36] mb-2">{isAr ? "تسجيل الهدر اليومي" : "Daily Waste Log"}</h3>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-2 items-end">
                  <div>
                    <label className="block font-bold mb-1 text-slate-600">{isAr ? "الصنف المهدور" : "Wasted Product"}</label>
                    <select value={wasteProductId} onChange={(e) => setWasteProductId(e.target.value)} className="w-full border rounded-lg px-2.5 py-1.5 bg-white">
                      <option value="">-- {isAr ? "اختر الصنف" : "Select Product"} --</option>
                      {dbData.products.map((p) => <option key={p.id} value={p.id}>{isAr ? p.nameAr : p.nameEn}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold mb-1 text-slate-600">{isAr ? "الكمية المهدورة" : "Wasted Quantity"}</label>
                    <input value={wasteQty} onChange={(e) => setWasteQty(e.target.value)} type="number" step="0.1" className="w-full border rounded-lg px-3 py-1.5" />
                  </div>
                  <div>
                    <label className="block font-bold mb-1 text-slate-600">{isAr ? "سبب الهدر" : "Waste Reason"}</label>
                    <select value={wasteReason} onChange={(e) => setWasteReason(e.target.value)} className="w-full border rounded-lg px-3 py-1.5 bg-white">
                      <option value="Overproduction">{isAr ? "فائض إنتاج" : "Overproduction"}</option>
                      <option value="Spoilage">{isAr ? "تلف" : "Spoilage"}</option>
                      <option value="Burned/Dropped">{isAr ? "حرق أو سقوط" : "Burned/Dropped"}</option>
                      <option value="Expired">{isAr ? "منتهي الصلاحية" : "Expired"}</option>
                    </select>
                  </div>
                  <button onClick={async () => { const prod = dbData.products.find((p) => String(p.id) === wasteProductId) || dbData.products[0]; const q = Number(wasteQty) || 0; if (!prod || q <= 0) return; await fetch("/api/operations/actions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "LOG_WASTE", restaurantId: activeRestaurant?.id, productId: prod.id, quantity: q, reasonCode: wasteReason, costImpactBhd: q * Number(prod.unitCostBhd) }) }); refreshLive(); }} className="h-[34px] rounded-lg bg-red-600 text-white font-bold">{isAr ? "تسجيل الهدر" : "Log Waste"}</button>
                </div>
              </div>
            </div>
          )}

          {activeTab === "sales" && (
            <div className="space-y-6 text-xs">
              <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-3">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <div>
                    <h2 className="font-bold text-sm text-[#091E36]">
                      {isAr ? "استعراض سجلات المبيعات حسب الفترة (يومي / أسبوعي / شهري / مخصص)" : "Sales Records Browser (Daily / Weekly / Monthly / Custom Range)"}
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      {isAr ? `الفترة المعروضة: من ${effectiveFromDate} إلى ${effectiveToDate}` : `Showing range: ${effectiveFromDate} to ${effectiveToDate}`}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(["DAILY", "WEEKLY", "MONTHLY", "CUSTOM"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => applySalesPreset(m)}
                        className={`px-3 py-1.5 rounded-lg font-bold border transition ${salesRangeMode === m ? "bg-[#091E36] text-white border-[#091E36]" : "bg-slate-50 text-slate-700 hover:bg-slate-100"}`}
                      >
                        {m === "DAILY"
                          ? isAr ? "يومي" : "Daily"
                          : m === "WEEKLY"
                          ? isAr ? "أسبوعي" : "Weekly"
                          : m === "MONTHLY"
                          ? isAr ? "شهري" : "Monthly"
                          : isAr ? "تواريخ مخصصة" : "Custom"}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 items-end bg-slate-50 p-3 rounded-lg border">
                  <div>
                    <label className="block font-bold mb-1 text-slate-600">{isAr ? "من تاريخ" : "From Date"}</label>
                    <input
                      type="date"
                      value={effectiveFromDate}
                      onChange={(e) => {
                        setSalesRangeMode("CUSTOM");
                        setSalesFromDate(e.target.value);
                      }}
                      className="w-full border rounded-lg px-2.5 py-1.5 bg-white font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1 text-slate-600">{isAr ? "إلى تاريخ" : "To Date"}</label>
                    <input
                      type="date"
                      value={effectiveToDate}
                      onChange={(e) => {
                        setSalesRangeMode("CUSTOM");
                        setSalesToDate(e.target.value);
                      }}
                      className="w-full border rounded-lg px-2.5 py-1.5 bg-white font-bold"
                    />
                  </div>
                  <div className="p-2 rounded-lg bg-white border tabular-nums">
                    <div className="text-[11px] text-slate-500">{isAr ? "إجمالي المبيعات للفترة" : "Period Total Sales"}</div>
                    <div className="font-bold text-sm text-[#009B4D]">{formatCurrency(salesSummary.totalSales, currency)}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-white border tabular-nums">
                    <div className="text-[11px] text-slate-500">{isAr ? "عدد الأيام / إجمالي الزبائن" : "Days / Total Guests"}</div>
                    <div className="font-bold text-sm text-[#091E36]">{filteredSales.length} {isAr ? "أيام" : "days"} · {salesSummary.totalGuests}</div>
                  </div>
                </div>

                <div className="overflow-x-auto border rounded-lg max-h-64">
                  <table className="w-full text-xs text-right tabular-nums">
                    <thead className="bg-slate-50 border-b sticky top-0">
                      <tr>
                        <th className="p-2">{isAr ? "التاريخ" : "Date"}</th>
                        <th className="p-2">{isAr ? "إجمالي المبيعات" : "Total Sales"}</th>
                        <th className="p-2">{isAr ? "الزبائن" : "Guests"}</th>
                        <th className="p-2">Talabat</th>
                        <th className="p-2">Keeta</th>
                        <th className="p-2">Jahez</th>
                        <th className="p-2">Ahlan</th>
                        <th className="p-2">Card</th>
                        <th className="p-2">Cash</th>
                        <th className="p-2">{isAr ? "تحكم" : "Actions"}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {filteredSales.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="p-4 text-center text-slate-400">
                            {isAr ? "لا توجد سجلات مبيعات ضمن الفترة المحددة." : "No sales records found in the selected range."}
                          </td>
                        </tr>
                      ) : (
                        filteredSales.map((s) => (
                          <tr key={s.id}>
                            <td className="p-2 font-bold">{(s.businessDate || "").slice(0, 10)}</td>
                            <td className="p-2 font-bold text-[#009B4D]">{formatCurrency(s.totalSalesBhd, currency)}</td>
                            <td className="p-2">{s.totalGuests}</td>
                            <td className="p-2">{formatCurrency(s.talabatBhd, currency)}</td>
                            <td className="p-2">{formatCurrency(s.keetaBhd, currency)}</td>
                            <td className="p-2">{formatCurrency(s.jahezBhd, currency)}</td>
                            <td className="p-2">{formatCurrency(s.ahlanBhd, currency)}</td>
                            <td className="p-2">{formatCurrency(s.cardBhd, currency)}</td>
                            <td className="p-2">{formatCurrency(s.cashBhd, currency)}</td>
                            <td className="p-2 flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => startEditSaleRow(s)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-100 text-amber-900 font-bold hover:bg-amber-200"
                              >
                                <Pencil className="w-3 h-3" /> {isAr ? "تعديل" : "Edit"}
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteSaleRow(s)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-red-100 text-red-700 font-bold hover:bg-red-200"
                              >
                                <Trash2 className="w-3 h-3" /> {isAr ? "حذف" : "Delete"}
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="p-4 rounded-xl border-2 border-emerald-200 bg-emerald-50/30 space-y-3">
                <div className="flex flex-wrap justify-between items-end gap-3">
                  <div>
                    <h2 className="font-bold text-sm text-[#091E36]">{isAr ? "إدخال مبيعات الأطباق (صنف صنف) — تُخصم مكوناتها تلقائياً من المخزون" : "Itemized Dish Sales (Auto-Deducts Recipe Ingredients from Inventory)"}</h2>
                    <p className="text-[11px] text-slate-500">{isAr ? "أدخل الكمية المباعة لكل طبق ليتم خصم مكوناته من رصيد المخزون تلقائياً" : "Enter sold quantity per dish to automatically deduct ingredients from stock"}</p>
                  </div>
                  <div className="flex gap-2">
                    <div>
                      <label className="block font-bold mb-1 text-slate-600">{isAr ? "تاريخ المبيعات" : "Sales Date"}</label>
                      <input type="date" value={itemSalesDate} onChange={(e) => setItemSalesDate(e.target.value)} className="border rounded-lg px-2.5 py-1.5 bg-white font-bold" />
                    </div>
                    <div>
                      <label className="block font-bold mb-1 text-slate-600">{isAr ? "القناة" : "Channel"}</label>
                      <select value={itemSalesChannel} onChange={(e) => setItemSalesChannel(e.target.value)} className="border rounded-lg px-2.5 py-1.5 bg-white font-bold">
                        <option value="Dine-In">Dine-In</option><option value="Talabat">Talabat</option><option value="Keeta">Keeta</option><option value="Jahez">Jahez</option><option value="Ahlan">Ahlan</option>
                      </select>
                    </div>
                  </div>
                </div>

                <table className="w-full text-xs text-right tabular-nums bg-white border rounded-lg overflow-hidden">
                  <thead className="bg-slate-100 border-b">
                    <tr><th className="p-2">{isAr ? "الطبق (قائمة الطعام)" : "Menu Dish"}</th><th className="p-2">{isAr ? "سعر البيع" : "Price"}</th><th className="p-2">{isAr ? "التكلفة التلقائية" : "Auto Cost"}</th><th className="p-2">{isAr ? "الكمية المباعة" : "Qty Sold"}</th></tr>
                  </thead>
                  <tbody className="divide-y">
                    {dbData.recipes.filter((r) => !r.isSubRecipe).map((r) => (
                      <tr key={r.id}>
                        <td className="p-2 font-bold">{isAr ? r.nameAr : r.nameEn}</td>
                        <td className="p-2">{formatCurrency(r.sellingPriceBhd, currency)}</td>
                        <td className="p-2 text-slate-500">{formatCurrency(r.portionCostBhd, currency)}</td>
                        <td className="p-2"><input type="number" min="0" placeholder="0" value={dishSoldQtys[r.id] ?? ""} onChange={(e) => setDishSoldQtys((p) => ({ ...p, [r.id]: e.target.value }))} className="w-24 border rounded px-2 py-1 font-bold" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="flex justify-end">
                  <button onClick={submitItemizedDishSales} className="px-4 py-2 rounded-lg bg-[#009B4D] text-white font-bold">
                    {isAr ? "حفظ مبيعات الأصناف وخصم المكونات من المخزون" : "Save Itemized Sales & Deduct Inventory"}
                  </button>
                </div>
              </div>

              <form onSubmit={handleSaveChannelSales} className="p-4 rounded-xl border bg-slate-50 space-y-3">
                <div className="flex flex-wrap justify-between items-end gap-2">
                  <div className="font-bold text-sm text-[#091E36]">
                    {editingSaleId
                      ? isAr ? `تعديل ملخص المبيعات اليومية (${msForm.businessDate})` : `Edit Daily Channel Sales (${msForm.businessDate})`
                      : isAr ? "ملخص المبيعات اليومية حسب قنوات التوصيل والدفع" : "Daily Sales Summary by Channel & Guests"}
                  </div>
                  <div className="flex items-end gap-2">
                    <div>
                      <label className="block font-bold mb-1 text-slate-600">{isAr ? "تاريخ اليوم" : "Business Date"}</label>
                      <input type="date" value={msForm.businessDate} onChange={(e) => setMsForm({ ...msForm, businessDate: e.target.value })} className="border rounded-lg px-2.5 py-1.5 bg-white font-bold" />
                    </div>
                    {editingSaleId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSaleId(null);
                          setMsForm(EMPTY_CHANNEL_FORM(msForm.businessDate));
                        }}
                        className="h-[34px] px-3 rounded-lg border bg-white font-bold text-slate-600"
                      >
                        {isAr ? "إلغاء التعديل" : "Cancel Edit"}
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {[{ key: "talabat", ar: "طلبات (Talabat)", en: "Talabat" }, { key: "keeta", ar: "كيتا (Keeta)", en: "Keeta" }, { key: "jahez", ar: "جاهز (Jahez)", en: "Jahez" }, { key: "ahlan", ar: "أهلاً (Ahlan)", en: "Ahlan" }, { key: "card", ar: "البطاقة (Card)", en: "Card" }, { key: "cash", ar: "كاش (Cash)", en: "Cash" }].map((ch) => (
                    <div key={ch.key} className="p-2.5 rounded-lg bg-white border space-y-1">
                      <div className="font-bold text-[#091E36]">{isAr ? ch.ar : ch.en}</div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <div><label className="block text-[10px] text-slate-500">{isAr ? "المبلغ (BHD)" : "Amount (BHD)"}</label><input type="number" step="0.001" value={(msForm as Record<string, string>)[`${ch.key}Bhd`]} onChange={(e) => setMsForm({ ...msForm, [`${ch.key}Bhd`]: e.target.value })} className="w-full border rounded px-2 py-1" /></div>
                        <div><label className="block text-[10px] text-slate-500">{isAr ? "عدد الزبائن" : "Guests"}</label><input type="number" value={(msForm as Record<string, string>)[`${ch.key}Guests`]} onChange={(e) => setMsForm({ ...msForm, [`${ch.key}Guests`]: e.target.value })} className="w-full border rounded px-2 py-1" /></div>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex justify-end">
                  <button type="submit" className="px-4 py-2 rounded-lg bg-[#091E36] text-white font-bold">
                    {editingSaleId
                      ? isAr ? "حفظ تعديل المبيعات" : "Save Edited Sales"
                      : isAr ? "حفظ ملخص القنوات" : "Save Channel Summary"}
                  </button>
                </div>
              </form>

              <div className="border-t pt-5"><AiForecastPanel onApplied={refreshLive} restaurantId={activeRestaurant?.id} /></div>
            </div>
          )}

          {activeTab === "production" && (
            <div className="space-y-6">
              <div className="p-3 rounded-lg border bg-emerald-50/50 flex justify-between items-center text-xs">
                <strong>{isAr ? "تنفيذ دفعة تحضير يومي (Daily Prep)" : "Execute Daily Prep Batch"}</strong>
                <button onClick={async () => { await fetch("/api/operations/actions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "EXECUTE_PREP", restaurantId: activeRestaurant?.id, recipeId: 2, batchCount: 1, totalCostBhd: 4.5 }) }); setPostUpMessage(isAr ? "تم تنفيذ دفعة التحضير." : "Prep executed."); }} className="px-3 py-1.5 rounded-lg bg-[#009B4D] text-white font-bold inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> {isAr ? "تنفيذ" : "Execute"}</button>
              </div>
              <CommissaryTransfersPanel />
            </div>
          )}

          {activeTab === "labor" && (
            <div className="space-y-6 text-xs">
              {activeRestaurant && (
                <div className="p-4 rounded-xl border border-slate-200 bg-white flex flex-wrap justify-between items-center gap-4">
                  <div className="flex items-center gap-3.5">
                    {activeRestaurant.logoUrl ? (
                      <img
                        src={activeRestaurant.logoUrl}
                        alt={activeRestaurant.nameAr}
                        className="w-14 h-14 rounded-xl object-contain border border-slate-200 bg-slate-50 p-1"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-xl bg-[#091E36] text-white flex items-center justify-center font-bold text-lg">
                        {(isAr ? activeRestaurant.nameAr : activeRestaurant.nameEn).charAt(0)}
                      </div>
                    )}
                    <div>
                      <div className="font-bold text-sm text-[#091E36]">
                        {isAr ? activeRestaurant.nameAr : activeRestaurant.nameEn}
                      </div>
                      <div className="text-slate-700 font-semibold mt-0.5">
                        {isAr
                          ? `رقم السجل التجاري (CR): ${activeRestaurant.crNumber || "غير مسجل"}`
                          : `Commercial Registration (CR): ${activeRestaurant.crNumber || "Not set"}`}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {isAr
                          ? "يظهر اسم المطعم ورقم السجل التجاري والشعار فقط في الداشبورد وكشوف رواتب الموظفين"
                          : "Only your restaurant name, CR number, and logo appear in the dashboard and employee payslips"}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isSuperAdminUser && restaurantsList.length > 1 && (
                      <select
                        value={activeRestaurant.id}
                        onChange={(e) => {
                          const nextId = Number(e.target.value);
                          setSelectedRestaurantId(nextId);
                          refreshLive(nextId);
                        }}
                        className="border border-slate-300 rounded-lg px-3 py-2 bg-slate-50 font-bold text-[#091E36]"
                      >
                        {restaurantsList.map((r) => (
                          <option key={r.id} value={r.id}>
                            {isAr ? r.nameAr : r.nameEn} {r.crNumber ? `(${r.crNumber})` : ""}
                          </option>
                        ))}
                      </select>
                    )}
                    <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#091E36] text-white font-bold cursor-pointer hover:bg-slate-800 transition">
                      <Upload className="w-3.5 h-3.5 text-[#F59500]" />
                      <span>
                        {uploadingLogo
                          ? isAr ? "جاري رفع الشعار..." : "Uploading..."
                          : isAr ? "رفع شعار المطعم من الاستيديو" : "Upload Logo from Gallery"}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleRestaurantLogoUpload}
                        disabled={uploadingLogo}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              )}

              <div className="p-4 rounded-xl border bg-slate-50 flex flex-wrap justify-between items-center gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div>
                    <label className="block font-bold mb-1 text-slate-600">
                      {isAr ? "شهر الرواتب (إدخال يدوي — البداية 2026-11)" : "Payroll Month (Manual Start 2026-11)"}
                    </label>
                    <input
                      type="month"
                      value={payrollMonth}
                      onChange={(e) => handlePayrollMonthChange(e.target.value)}
                      className="border rounded-lg px-3 py-1.5 bg-white font-bold text-[#091E36]"
                    />
                  </div>
                  <div>
                    <div className="font-bold text-sm text-[#091E36]">
                      {isAr ? `ملف الرواتب — شهر (${payrollMonth})` : `Payroll Roster — (${payrollMonth})`}
                    </div>
                    <div className="text-slate-600 mt-0.5">
                      {isAr
                        ? `عدد الموظفين: ${payrollEmployees.length} · مجموع صافي الرواتب المستحقة: ${formatCurrency(payrollTotals.net, currency)}`
                        : `Employees: ${payrollEmployees.length} · Total Net Payable: ${formatCurrency(payrollTotals.net, currency)}`}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <ReportExportBar
                    onExportExcel={exportAllEmployeesPayrollExcel}
                    onExportPdf={exportAllEmployeesPayrollPdf}
                  />
                  <button onClick={approveMonthlyPayroll} className="px-4 py-2 rounded-lg bg-[#091E36] text-white font-bold">
                    {isAr ? `إغلاق واعتماد رواتب شهر ${payrollMonth}` : `Close & Approve ${payrollMonth} Payroll`}
                  </button>
                </div>
              </div>

              <form onSubmit={async (e) => { e.preventDefault(); await fetch("/api/labor/payroll", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...empForm, payrollMonth, restaurantId: activeRestaurant?.id }) }); setEmpForm({ fullNameAr: "", fullNameEn: "", jobTitle: "Chef", basicSalaryBhd: "250.000", allowancesBhd: "30.000", overtimeHours: "0", bonusesBhd: "0.000", advancesBhd: "0.000", sioDeductionBhd: "0.000", payrollStartDay: "1", payrollEndDay: "30" }); refreshLive(activeRestaurant?.id, payrollMonth); }} className="p-4 rounded-xl border bg-slate-50 grid grid-cols-2 md:grid-cols-5 gap-2.5 items-end">
                <div><label className="block font-bold mb-1 text-slate-600">{isAr ? "اسم الموظف (عربي)" : "Name (AR)"}</label><input required value={empForm.fullNameAr} onChange={(e) => setEmpForm({ ...empForm, fullNameAr: e.target.value })} className="w-full border rounded-lg px-2.5 py-2 bg-white" /></div>
                <div><label className="block font-bold mb-1 text-slate-600">{isAr ? "اسم الموظف (إنجليزي)" : "Name (EN)"}</label><input required value={empForm.fullNameEn} onChange={(e) => setEmpForm({ ...empForm, fullNameEn: e.target.value })} className="w-full border rounded-lg px-2.5 py-2 bg-white" /></div>
                <div><label className="block font-bold mb-1 text-slate-600">{isAr ? "الوظيفة" : "Job Title"}</label><input required value={empForm.jobTitle} onChange={(e) => setEmpForm({ ...empForm, jobTitle: e.target.value })} className="w-full border rounded-lg px-2.5 py-2 bg-white" /></div>
                <div><label className="block font-bold mb-1 text-slate-600">{isAr ? "الراتب الأساسي (BHD)" : "Basic Salary"}</label><input required type="number" step="0.001" value={empForm.basicSalaryBhd} onChange={(e) => setEmpForm({ ...empForm, basicSalaryBhd: e.target.value })} className="w-full border rounded-lg px-2.5 py-2 bg-white" /></div>
                <div><label className="block font-bold mb-1 text-slate-600">{isAr ? "البدلات (سكن/مواصلات)" : "Allowances (BHD)"}</label><input type="number" step="0.001" value={empForm.allowancesBhd} onChange={(e) => setEmpForm({ ...empForm, allowancesBhd: e.target.value })} className="w-full border rounded-lg px-2.5 py-2 bg-white" /></div>
                <div><label className="block font-bold mb-1 text-slate-600">{isAr ? "ساعات إضافية (1.25x)" : "Overtime Hours"}</label><input type="number" step="0.5" value={empForm.overtimeHours} onChange={(e) => setEmpForm({ ...empForm, overtimeHours: e.target.value })} className="w-full border rounded-lg px-2.5 py-2 bg-white" /></div>
                <div><label className="block font-bold mb-1 text-slate-600">{isAr ? "مكافآت (BHD)" : "Bonuses (BHD)"}</label><input type="number" step="0.001" value={empForm.bonusesBhd} onChange={(e) => setEmpForm({ ...empForm, bonusesBhd: e.target.value })} className="w-full border rounded-lg px-2.5 py-2 bg-white" /></div>
                <div><label className="block font-bold mb-1 text-slate-600">{isAr ? "سُلف وخصومات (BHD)" : "Advances (BHD)"}</label><input type="number" step="0.001" value={empForm.advancesBhd} onChange={(e) => setEmpForm({ ...empForm, advancesBhd: e.target.value })} className="w-full border rounded-lg px-2.5 py-2 bg-white" /></div>
                <div><label className="block font-bold mb-1 text-slate-600">{isAr ? "التأمينات الاجتماعية (SIO)" : "SIO Deduction"}</label><input type="number" step="0.001" value={empForm.sioDeductionBhd} onChange={(e) => setEmpForm({ ...empForm, sioDeductionBhd: e.target.value })} className="w-full border rounded-lg px-2.5 py-2 bg-white" /></div>
                <button type="submit" className="h-[38px] rounded-lg bg-[#009B4D] text-white font-bold">+ {isAr ? "إضافة موظف" : "Add Staff"}</button>
              </form>

              <form onSubmit={async (e) => { e.preventDefault(); if (!absenceForm.employeeId) return; await fetch("/api/labor/payroll", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "ADD_ABSENCE", restaurantId: activeRestaurant?.id, ...absenceForm }) }); refreshLive(activeRestaurant?.id, payrollMonth); }} className="p-4 rounded-xl border bg-red-50/40 border-red-100 grid grid-cols-1 md:grid-cols-5 gap-2.5 items-end">
                <div><label className="block font-bold mb-1 text-red-800">{isAr ? "الموظف" : "Employee"}</label><select required value={absenceForm.employeeId} onChange={(e) => setAbsenceForm({ ...absenceForm, employeeId: e.target.value })} className="w-full border rounded-lg px-2.5 py-2 bg-white font-semibold"><option value="">-- {isAr ? "اختر" : "Select"} --</option>{payrollEmployees.map((e) => <option key={e.id} value={e.id}>{isAr ? e.fullNameAr : e.fullNameEn}</option>)}</select></div>
                <div><label className="block font-bold mb-1 text-red-800">{isAr ? "تاريخ الغياب" : "Absence Date"}</label><input required type="date" value={absenceForm.absenceDate} onChange={(e) => setAbsenceForm({ ...absenceForm, absenceDate: e.target.value })} className="w-full border rounded-lg px-2.5 py-2 bg-white" /></div>
                <div><label className="block font-bold mb-1 text-red-800">{isAr ? "عدد الأيام" : "Days"}</label><input required type="number" step="0.5" min="0.5" value={absenceForm.daysCount} onChange={(e) => setAbsenceForm({ ...absenceForm, daysCount: e.target.value })} className="w-full border rounded-lg px-2.5 py-2 bg-white" /></div>
                <div><label className="block font-bold mb-1 text-red-800">{isAr ? "السبب" : "Reason"}</label><input value={absenceForm.reason} onChange={(e) => setAbsenceForm({ ...absenceForm, reason: e.target.value })} className="w-full border rounded-lg px-2.5 py-2 bg-white" /></div>
                <button type="submit" className="h-[38px] rounded-lg bg-red-600 text-white font-bold">{isAr ? "تسجيل الغياب والخصم" : "Record Absence"}</button>
              </form>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-right tabular-nums">
                  <thead className="bg-slate-50 border-b">
                    <tr>
                      <th className="p-2">{isAr ? "الموظف" : "Employee"}</th>
                      <th className="p-2">{isAr ? "الوظيفة" : "Role"}</th>
                      <th className="p-2">{isAr ? "الأساسي" : "Basic"}</th>
                      <th className="p-2">{isAr ? "البدلات" : "Allowances"}</th>
                      <th className="p-2">{isAr ? "الإضافي" : "Overtime"}</th>
                      <th className="p-2">{isAr ? "الغياب (هذا الشهر)" : "Absences (Month)"}</th>
                      <th className="p-2">{isAr ? "إجمالي الخصم" : "Total Deductions"}</th>
                      <th className="p-2">{isAr ? "الصافي المستحق" : "Net Payable"}</th>
                      <th className="p-2">{isAr ? "قسيمة راتب / تحكم" : "Payslip / Actions"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {payrollEmployees.map((e) => {
                      const empRest = restaurantsList.find((r) => r.id === e.restaurantId) || activeRestaurant;
                      return (
                        <tr key={e.id}>
                          <td className="p-2 font-bold">{isAr ? e.fullNameAr : e.fullNameEn}</td>
                          <td className="p-2 text-slate-600">{e.jobTitle}</td>
                          <td className="p-2">{formatCurrency(e.basicSalaryBhd, currency)}</td>
                          <td className="p-2">{formatCurrency(e.allowancesBhd || 0, currency)}</td>
                          <td className="p-2 text-sky-700 font-semibold">+{formatCurrency(e.overtimePayBhd || 0, currency)}</td>
                          <td className="p-2 text-red-600 font-bold">{e.totalAbsenceDays} d</td>
                          <td className="p-2 text-red-600 font-bold">-{formatCurrency(e.totalDeductionsBhd, currency)}</td>
                          <td className="p-2 font-bold text-[#009B4D]">{formatCurrency(e.netPayableBhd, currency)}</td>
                          <td className="p-2 flex flex-wrap items-center gap-1.5">
                            <button
                              onClick={() =>
                                exportToPdfReport({
                                  titleAr: `قسيمة راتب شهر ${payrollMonth} — ${e.fullNameAr}`,
                                  titleEn: `Employee Payslip (${payrollMonth}) — ${e.fullNameEn}`,
                                  subtitle: `${e.jobTitle} · ${isAr ? "دورة الراتب:" : "Pay Cycle:"} ${e.payrollStartDay} → ${e.payrollEndDay}`,
                                  isAr,
                                  currency,
                                  restaurantNameAr: empRest?.nameAr,
                                  restaurantNameEn: empRest?.nameEn,
                                  crNumber: empRest?.crNumber || "",
                                  logoUrl: empRest?.logoUrl || null,
                                  whiteLabelOnly: true,
                                  columns: [
                                    { key: "item", label: isAr ? "البند" : "Item" },
                                    { key: "val", label: isAr ? "المبلغ" : "Amount" },
                                  ],
                                  rows: [
                                    { item: isAr ? "الراتب الأساسي" : "Basic Salary", val: formatCurrency(e.basicSalaryBhd, currency) },
                                    { item: isAr ? "البدلات (سكن/مواصلات)" : "Allowances", val: formatCurrency(e.allowancesBhd || 0, currency) },
                                    { item: isAr ? "الساعات الإضافية (1.25x)" : "Overtime Pay (1.25x)", val: formatCurrency(e.overtimePayBhd || 0, currency) },
                                    { item: isAr ? "المكافآت" : "Bonuses", val: formatCurrency(e.bonusesBhd || 0, currency) },
                                    { item: isAr ? `خصم الغياب (${e.totalAbsenceDays} يوم)` : `Absence Deduction (${e.totalAbsenceDays}d)`, val: `-${formatCurrency(e.absenceDeductionsBhd || 0, currency)}` },
                                    { item: isAr ? "السُلف والخصومات" : "Advances", val: `-${formatCurrency(e.advancesBhd || 0, currency)}` },
                                    { item: isAr ? "التأمينات الاجتماعية (SIO)" : "SIO Deduction", val: `-${formatCurrency(e.sioDeductionBhd || 0, currency)}` },
                                    { item: isAr ? "صافي الراتب المستحق" : "Net Payable Salary", val: formatCurrency(e.netPayableBhd, currency) },
                                  ],
                                })
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#091E36] text-white font-bold"
                            >
                              <Printer className="w-3 h-3 text-[#F59500]" /> {isAr ? "طباعة" : "Print"}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setEditingEmp({
                                  id: e.id,
                                  fullNameAr: e.fullNameAr,
                                  fullNameEn: e.fullNameEn,
                                  jobTitle: e.jobTitle,
                                  basicSalaryBhd: String(e.basicSalaryBhd || "0.000"),
                                  allowancesBhd: String(e.allowancesBhd || "0.000"),
                                  overtimeHours: String(e.overtimeHours || "0"),
                                  bonusesBhd: String(e.bonusesBhd || "0.000"),
                                  advancesBhd: String(e.advancesBhd || "0.000"),
                                  sioDeductionBhd: String(e.sioDeductionBhd || "0.000"),
                                  payrollStartDay: String(e.payrollStartDay || 1),
                                  payrollEndDay: String(e.payrollEndDay || 30),
                                })
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-100 text-amber-900 font-bold hover:bg-amber-200"
                            >
                              <Pencil className="w-3 h-3" /> {isAr ? "تعديل" : "Edit"}
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteEmployee(e.id, isAr ? e.fullNameAr : e.fullNameEn)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-red-100 text-red-700 font-bold hover:bg-red-200"
                            >
                              <Trash2 className="w-3 h-3" /> {isAr ? "حذف" : "Delete"}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  {payrollEmployees.length > 0 && (
                    <tfoot className="bg-slate-100 border-t-2 border-[#091E36] font-extrabold text-[#091E36]">
                      <tr>
                        <td className="p-2.5" colSpan={2}>
                          {isAr ? `المجموع الإجمالي (${payrollEmployees.length} موظف)` : `Total (${payrollEmployees.length} Staff)`}
                        </td>
                        <td className="p-2.5">{formatCurrency(payrollTotals.basic, currency)}</td>
                        <td className="p-2.5">{formatCurrency(payrollTotals.allowances, currency)}</td>
                        <td className="p-2.5 text-sky-700">+{formatCurrency(payrollTotals.overtime, currency)}</td>
                        <td className="p-2.5">—</td>
                        <td className="p-2.5 text-red-600">-{formatCurrency(payrollTotals.deductions, currency)}</td>
                        <td className="p-2.5 text-[#009B4D]">{formatCurrency(payrollTotals.net, currency)}</td>
                        <td className="p-2.5">—</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          )}

          {activeTab === "gl" && <ProfitAndLossPanel />}

          {activeTab === "files" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs tabular-nums">
              <div className="p-4 rounded-xl border bg-slate-50 space-y-2">
                <h3 className="font-bold text-sm flex items-center gap-2"><FileSpreadsheet className="w-4 h-4 text-[#009B4D]" /> {isAr ? "قوالب استيراد المبيعات (CSV/Excel)" : "Smart PMIX CSV/Excel Templates"}</h3>
                <Link href="/pos" className="inline-block px-3 py-1.5 rounded-lg bg-[#009B4D] text-white font-bold">{isAr ? "فتح مركز نقاط البيع" : "Open POS Hub"}</Link>
              </div>
              <div className="p-4 rounded-xl border bg-white space-y-3">
                <h3 className="font-bold text-sm">{isAr ? "سجل الخزنة اليومي (Safe Log)" : "Daily Safe Log"}</h3>
                <div className="grid grid-cols-3 gap-2 items-end">
                  <div><label className="block font-bold mb-1 text-slate-600">{isAr ? "الإيداعات (Drops)" : "Drops (BHD)"}</label><input value={safeDrop} onChange={(e) => setSafeDrop(e.target.value)} className="w-full border rounded px-2 py-1.5" /></div>
                  <div><label className="block font-bold mb-1 text-slate-600">{isAr ? "المصروفات (Payouts)" : "Payouts (BHD)"}</label><input value={safePayout} onChange={(e) => setSafePayout(e.target.value)} className="w-full border rounded px-2 py-1.5" /></div>
                  <button onClick={async () => { await fetch("/api/operations/actions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "LOG_SAFE", restaurantId: activeRestaurant?.id, openingBalanceBhd: 250, cashDropsBhd: Number(safeDrop), payoutsBhd: Number(safePayout) }) }); refreshLive(); }} className="h-[34px] rounded bg-[#091E36] text-white font-bold">{isAr ? "حفظ" : "Save"}</button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {editingEmp && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={saveEditedEmployee} className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 text-xs shadow-2xl">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="font-bold text-sm text-[#091E36]">
                {isAr ? `تعديل بيانات وراتب الموظف: ${editingEmp.fullNameAr}` : `Edit Employee Payroll: ${editingEmp.fullNameEn}`}
              </h3>
              <button type="button" onClick={() => setEditingEmp(null)} className="p-1 text-slate-500 hover:text-red-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-bold mb-1 text-slate-600">{isAr ? "الاسم بالعربي" : "Name (AR)"}</label>
                <input required value={editingEmp.fullNameAr} onChange={(e) => setEditingEmp({ ...editingEmp, fullNameAr: e.target.value })} className="w-full border rounded-lg px-2.5 py-2" />
              </div>
              <div>
                <label className="block font-bold mb-1 text-slate-600">{isAr ? "الاسم بالإنجليزي" : "Name (EN)"}</label>
                <input required value={editingEmp.fullNameEn} onChange={(e) => setEditingEmp({ ...editingEmp, fullNameEn: e.target.value })} className="w-full border rounded-lg px-2.5 py-2" />
              </div>
              <div>
                <label className="block font-bold mb-1 text-slate-600">{isAr ? "الوظيفة" : "Job Title"}</label>
                <input required value={editingEmp.jobTitle} onChange={(e) => setEditingEmp({ ...editingEmp, jobTitle: e.target.value })} className="w-full border rounded-lg px-2.5 py-2" />
              </div>
              <div>
                <label className="block font-bold mb-1 text-slate-600">{isAr ? "الراتب الأساسي (BHD)" : "Basic Salary"}</label>
                <input required type="number" step="0.001" value={editingEmp.basicSalaryBhd} onChange={(e) => setEditingEmp({ ...editingEmp, basicSalaryBhd: e.target.value })} className="w-full border rounded-lg px-2.5 py-2" />
              </div>
              <div>
                <label className="block font-bold mb-1 text-slate-600">{isAr ? "البدلات (BHD)" : "Allowances"}</label>
                <input type="number" step="0.001" value={editingEmp.allowancesBhd} onChange={(e) => setEditingEmp({ ...editingEmp, allowancesBhd: e.target.value })} className="w-full border rounded-lg px-2.5 py-2" />
              </div>
              <div>
                <label className="block font-bold mb-1 text-slate-600">{isAr ? "ساعات إضافية (1.25x)" : "Overtime Hours"}</label>
                <input type="number" step="0.5" value={editingEmp.overtimeHours} onChange={(e) => setEditingEmp({ ...editingEmp, overtimeHours: e.target.value })} className="w-full border rounded-lg px-2.5 py-2" />
              </div>
              <div>
                <label className="block font-bold mb-1 text-slate-600">{isAr ? "المكافآت (BHD)" : "Bonuses"}</label>
                <input type="number" step="0.001" value={editingEmp.bonusesBhd} onChange={(e) => setEditingEmp({ ...editingEmp, bonusesBhd: e.target.value })} className="w-full border rounded-lg px-2.5 py-2" />
              </div>
              <div>
                <label className="block font-bold mb-1 text-slate-600">{isAr ? "السُلف (BHD)" : "Advances"}</label>
                <input type="number" step="0.001" value={editingEmp.advancesBhd} onChange={(e) => setEditingEmp({ ...editingEmp, advancesBhd: e.target.value })} className="w-full border rounded-lg px-2.5 py-2" />
              </div>
              <div>
                <label className="block font-bold mb-1 text-slate-600">{isAr ? "التأمينات (SIO)" : "SIO Deduction"}</label>
                <input type="number" step="0.001" value={editingEmp.sioDeductionBhd} onChange={(e) => setEditingEmp({ ...editingEmp, sioDeductionBhd: e.target.value })} className="w-full border rounded-lg px-2.5 py-2" />
              </div>
              <div>
                <label className="block font-bold mb-1 text-slate-600">{isAr ? "بداية دورة الراتب (يوم)" : "Pay Cycle Start Day"}</label>
                <input type="number" min="1" max="31" value={editingEmp.payrollStartDay} onChange={(e) => setEditingEmp({ ...editingEmp, payrollStartDay: e.target.value })} className="w-full border rounded-lg px-2.5 py-2" />
              </div>
              <div>
                <label className="block font-bold mb-1 text-slate-600">{isAr ? "نهاية دورة الراتب (يوم)" : "Pay Cycle End Day"}</label>
                <input type="number" min="1" max="31" value={editingEmp.payrollEndDay} onChange={(e) => setEditingEmp({ ...editingEmp, payrollEndDay: e.target.value })} className="w-full border rounded-lg px-2.5 py-2" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <button type="button" onClick={() => setEditingEmp(null)} className="px-4 py-2 rounded-lg border font-bold text-slate-600">
                {isAr ? "إلغاء" : "Cancel"}
              </button>
              <button type="submit" className="px-5 py-2 rounded-lg bg-[#009B4D] text-white font-bold">
                {isAr ? "حفظ التعديلات" : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}