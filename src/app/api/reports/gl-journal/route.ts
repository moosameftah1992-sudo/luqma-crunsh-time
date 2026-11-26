export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { inArray, desc } from "drizzle-orm";
import { db } from "@/db";
import { requirePermission, getTenantContext } from "@/lib/session";

export async function GET(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const { searchParams } = new URL(req.url);
  const now = new Date();
  const targetMonth = searchParams.get("month") || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  const ctx = await getTenantContext(actor, searchParams.get("restaurantId"));
  if (!ctx) return NextResponse.json({ month: targetMonth, entries: [] });
  const t = ctx.tables;

  const branchFilter = ctx.allowedBranchIds !== null;
  const safeBranchIds = ctx.allowedBranchIds && ctx.allowedBranchIds.length > 0 ? ctx.allowedBranchIds : [-1];

  const [products, counts, periods, pos, itemSales, manSales, waste, expenses, commRows, emps, abs] = await Promise.all([
    db.select().from(t.companyProducts),
    branchFilter
      ? db.select().from(t.inventoryCounts).where(inArray(t.inventoryCounts.branchId, safeBranchIds)).orderBy(desc(t.inventoryCounts.id))
      : db.select().from(t.inventoryCounts).orderBy(desc(t.inventoryCounts.id)),
    branchFilter
      ? db.select().from(t.inventoryPeriods).where(inArray(t.inventoryPeriods.branchId, safeBranchIds)).orderBy(desc(t.inventoryPeriods.id))
      : db.select().from(t.inventoryPeriods).orderBy(desc(t.inventoryPeriods.id)),
    branchFilter
      ? db.select().from(t.purchaseOrders).where(inArray(t.purchaseOrders.branchId, safeBranchIds))
      : db.select().from(t.purchaseOrders),
    branchFilter
      ? db.select().from(t.itemizedSales).where(inArray(t.itemizedSales.branchId, safeBranchIds))
      : db.select().from(t.itemizedSales),
    branchFilter
      ? db.select().from(t.manualDailySales).where(inArray(t.manualDailySales.branchId, safeBranchIds))
      : db.select().from(t.manualDailySales),
    branchFilter
      ? db.select().from(t.wasteLogs).where(inArray(t.wasteLogs.branchId, safeBranchIds))
      : db.select().from(t.wasteLogs),
    db.select().from(t.operatingExpenses),
    db.select().from(t.deliveryCommissionSettings).limit(1),
    db.select().from(t.staffEmployees),
    db.select().from(t.staffAbsences),
  ]);

  const monthItemSales = itemSales.filter((s) => (s.businessDate || "").startsWith(targetMonth));
  const monthManSales = manSales.filter((s) => (s.businessDate || "").startsWith(targetMonth));
  const grossSales = monthItemSales.reduce((s, r) => s + Number(r.totalSalesBhd || 0), 0)
    + monthManSales.reduce((s, r) => s + Number(r.totalSalesBhd || 0), 0);

  const comm = commRows[0] || { talabatPct: "25.00", keetaPct: "20.00", jahezPct: "22.00", ahlanPct: "20.00" };
  const talabatSales = monthManSales.reduce((s, r) => s + Number(r.talabatBhd || 0), 0) + monthItemSales.filter((r) => r.channel === "Talabat").reduce((s, r) => s + Number(r.totalSalesBhd || 0), 0);
  const keetaSales = monthManSales.reduce((s, r) => s + Number(r.keetaBhd || 0), 0) + monthItemSales.filter((r) => r.channel === "Keeta").reduce((s, r) => s + Number(r.totalSalesBhd || 0), 0);
  const jahezSales = monthManSales.reduce((s, r) => s + Number(r.jahezBhd || 0), 0) + monthItemSales.filter((r) => r.channel === "Jahez").reduce((s, r) => s + Number(r.totalSalesBhd || 0), 0);
  const ahlanSales = monthManSales.reduce((s, r) => s + Number(r.ahlanBhd || 0), 0) + monthItemSales.filter((r) => r.channel === "Ahlan").reduce((s, r) => s + Number(r.totalSalesBhd || 0), 0);
  const deliveryComm = (talabatSales * Number(comm.talabatPct) + keetaSales * Number(comm.keetaPct) + jahezSales * Number(comm.jahezPct) + ahlanSales * Number(comm.ahlanPct)) / 100;

  const prevClosed = periods.find((p) => p.periodMonth < targetMonth);
  const openingInv = prevClosed ? Number(prevClosed.closingValueBhd) : 0;
  const monthPurchases = pos.filter((p) => !p.invoiceDate || p.invoiceDate.startsWith(targetMonth)).reduce((s, p) => s + Number(p.totalBhd || 0), 0);
  const latestMap = new Map<number, number>();
  for (const c of counts) { if (!latestMap.has(c.productId)) latestMap.set(c.productId, Number(c.physicalQty)); }
  const closingInv = products.reduce((s, p) => s + (latestMap.get(p.id) ?? 0) * Number(p.unitCostBhd), 0);
  const actualCogs = Math.max(0, openingInv + monthPurchases - closingInv);

  let totalPayroll = 0;
  for (const e of emps) {
    const basic = Number(e.basicSalaryBhd || 0);
    const allow = Number(e.allowancesBhd || 0);
    const otPay = (basic / 240) * 1.25 * Number(e.overtimeHours || 0);
    const bonus = Number(e.bonusesBhd || 0);
    const adv = Number(e.advancesBhd || 0);
    const sio = Number(e.sioDeductionBhd || 0);
    const empAbsDed = abs.filter((a) => a.employeeId === e.id && (a.absenceDate || "").startsWith(targetMonth)).reduce((s, a) => s + Number(a.deductionBhd || 0), 0);
    totalPayroll += Math.max(0, basic + allow + otPay + bonus - empAbsDed - adv - sio);
  }

  const monthExp = expenses.filter((e) => e.expenseMonth === targetMonth);
  const fixedExp = monthExp.filter((e) => e.costType === "FIXED").reduce((s, e) => s + Number(e.amountBhd || 0), 0);
  const varExp = monthExp.filter((e) => e.costType === "VARIABLE").reduce((s, e) => s + Number(e.amountBhd || 0), 0);
  const wasteBhd = waste.reduce((s, w) => s + Number(w.costImpactBhd || 0), 0);

  const entryDate = `${targetMonth}-28`;
  const journalRef = `LQ-JE-${targetMonth}`;
  const entries = [
    { Date: entryDate, JournalRef: journalRef, AccountCode: "1010-CASH-BANK", AccountName: "Cash & Bank / Aggregator Receivables", Description: `Monthly Gross Sales (${targetMonth})`, Debit_BHD: Number(Math.max(0, grossSales - deliveryComm).toFixed(3)), Credit_BHD: 0 },
    { Date: entryDate, JournalRef: journalRef, AccountCode: "5210-DELIVERY-COMM", AccountName: "Delivery Aggregator Commissions", Description: `Talabat/Keeta/Jahez/Ahlan Commissions (${targetMonth})`, Debit_BHD: Number(deliveryComm.toFixed(3)), Credit_BHD: 0 },
    { Date: entryDate, JournalRef: journalRef, AccountCode: "4000-SALES-REV", AccountName: "Restaurant Sales Revenue", Description: `Gross Restaurant Revenue (${targetMonth})`, Debit_BHD: 0, Credit_BHD: Number(grossSales.toFixed(3)) },
    { Date: entryDate, JournalRef: journalRef, AccountCode: "5100-COGS-FOOD", AccountName: "Cost of Goods Sold (Actual COGS)", Description: `Actual Food Consumption (${targetMonth})`, Debit_BHD: Number(actualCogs.toFixed(3)), Credit_BHD: 0 },
    { Date: entryDate, JournalRef: journalRef, AccountCode: "1200-INVENTORY", AccountName: "Food & Beverage Inventory Asset", Description: `Inventory Depletion (${targetMonth})`, Debit_BHD: 0, Credit_BHD: Number(actualCogs.toFixed(3)) },
    { Date: entryDate, JournalRef: journalRef, AccountCode: "6100-PAYROLL-EXP", AccountName: "Salaries, Allowances & Overtime Expense", Description: `Monthly Staff Payroll (${targetMonth})`, Debit_BHD: Number(totalPayroll.toFixed(3)), Credit_BHD: 0 },
    { Date: entryDate, JournalRef: journalRef, AccountCode: "2100-PAYROLL-PAYABLE", AccountName: "Salaries Payable", Description: `Accrued Payroll (${targetMonth})`, Debit_BHD: 0, Credit_BHD: Number(totalPayroll.toFixed(3)) },
    { Date: entryDate, JournalRef: journalRef, AccountCode: "6200-FIXED-OPEX", AccountName: "Fixed Operating Expenses (Rent, EWA, LMRA)", Description: `Fixed Costs (${targetMonth})`, Debit_BHD: Number(fixedExp.toFixed(3)), Credit_BHD: 0 },
    { Date: entryDate, JournalRef: journalRef, AccountCode: "6300-VAR-OPEX", AccountName: "Variable Operating Expenses", Description: `Variable Costs (${targetMonth})`, Debit_BHD: Number(varExp.toFixed(3)), Credit_BHD: 0 },
    { Date: entryDate, JournalRef: journalRef, AccountCode: "5190-WASTE-LOSS", AccountName: "Inventory Waste & Spoilage Loss", Description: `Logged Waste (${targetMonth})`, Debit_BHD: Number(wasteBhd.toFixed(3)), Credit_BHD: 0 },
    { Date: entryDate, JournalRef: journalRef, AccountCode: "2000-ACCOUNTS-PAYABLE", AccountName: "Accounts Payable / Accrued Expenses", Description: `OpEx & Waste Offset (${targetMonth})`, Debit_BHD: 0, Credit_BHD: Number((fixedExp + varExp + wasteBhd).toFixed(3)) },
  ];

  const totalDebit = Number(entries.reduce((s, r) => s + r.Debit_BHD, 0).toFixed(3));
  const totalCredit = Number(entries.reduce((s, r) => s + r.Credit_BHD, 0).toFixed(3));

  return NextResponse.json({
    month: targetMonth,
    journalRef,
    balanced: Math.abs(totalDebit - totalCredit) < 0.01,
    totalDebitBhd: totalDebit,
    totalCreditBhd: totalCredit,
    entries,
  });
}
