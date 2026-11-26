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
  if (!ctx) return NextResponse.json({ month: targetMonth });
  const t = ctx.tables;

  const branchFilter = ctx.allowedBranchIds !== null;
  const safeBranchIds = ctx.allowedBranchIds && ctx.allowedBranchIds.length > 0 ? ctx.allowedBranchIds : [-1];

  const [
    products, counts, periods, pos, itemSales, manSales, waste, expenses, commRows, emps, abs,
  ] = await Promise.all([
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

  const itemizedSalesBhd = monthItemSales.reduce((s, r) => s + Number(r.totalSalesBhd || 0), 0);
  const manualSalesBhd = monthManSales.reduce((s, r) => s + Number(r.totalSalesBhd || 0), 0);
  const grossSalesBhd = itemizedSalesBhd + manualSalesBhd;

  const comm = commRows[0] || { talabatPct: "25.00", keetaPct: "20.00", jahezPct: "22.00", ahlanPct: "20.00" };
  const talabatSales = monthManSales.reduce((s, r) => s + Number(r.talabatBhd || 0), 0)
    + monthItemSales.filter((r) => r.channel === "Talabat").reduce((s, r) => s + Number(r.totalSalesBhd || 0), 0);
  const keetaSales = monthManSales.reduce((s, r) => s + Number(r.keetaBhd || 0), 0)
    + monthItemSales.filter((r) => r.channel === "Keeta").reduce((s, r) => s + Number(r.totalSalesBhd || 0), 0);
  const jahezSales = monthManSales.reduce((s, r) => s + Number(r.jahezBhd || 0), 0)
    + monthItemSales.filter((r) => r.channel === "Jahez").reduce((s, r) => s + Number(r.totalSalesBhd || 0), 0);
  const ahlanSales = monthManSales.reduce((s, r) => s + Number(r.ahlanBhd || 0), 0)
    + monthItemSales.filter((r) => r.channel === "Ahlan").reduce((s, r) => s + Number(r.totalSalesBhd || 0), 0);

  const deliveryCommissionsBhd =
    (talabatSales * Number(comm.talabatPct)) / 100 +
    (keetaSales * Number(comm.keetaPct)) / 100 +
    (jahezSales * Number(comm.jahezPct)) / 100 +
    (ahlanSales * Number(comm.ahlanPct)) / 100;

  const netRevenueBhd = grossSalesBhd - deliveryCommissionsBhd;

  const prevClosed = periods.find((p) => p.periodMonth < targetMonth);
  const openingInventoryBhd = prevClosed ? Number(prevClosed.closingValueBhd) : 0;

  const monthPurchasesBhd = pos
    .filter((p) => !p.invoiceDate || p.invoiceDate.startsWith(targetMonth))
    .reduce((s, p) => s + Number(p.totalBhd || 0), 0);

  const latestCountByProd = new Map<number, number>();
  for (const c of counts) {
    if (!latestCountByProd.has(c.productId)) latestCountByProd.set(c.productId, Number(c.physicalQty));
  }
  let closingInventoryBhd = 0;
  for (const p of products) {
    closingInventoryBhd += (latestCountByProd.get(p.id) ?? 0) * Number(p.unitCostBhd);
  }

  const actualCogsBhd = Math.max(0, openingInventoryBhd + monthPurchasesBhd - closingInventoryBhd);
  const theoreticalCogsBhd = monthItemSales.reduce((s, r) => s + Number(r.theoreticalCostBhd || 0), 0);
  const avtVarianceBhd = actualCogsBhd - theoreticalCogsBhd;

  const grossProfitBhd = netRevenueBhd - actualCogsBhd;
  const grossMarginPct = netRevenueBhd > 0 ? (grossProfitBhd / netRevenueBhd) * 100 : 0;

  let totalPayrollBhd = 0;
  for (const e of emps) {
    const basic = Number(e.basicSalaryBhd || 0);
    const allow = Number(e.allowancesBhd || 0);
    const otPay = (basic / 240) * 1.25 * Number(e.overtimeHours || 0);
    const bonus = Number(e.bonusesBhd || 0);
    const adv = Number(e.advancesBhd || 0);
    const sio = Number(e.sioDeductionBhd || 0);
    const empAbsDed = abs
      .filter((a) => a.employeeId === e.id && (a.absenceDate || "").startsWith(targetMonth))
      .reduce((s, a) => s + Number(a.deductionBhd || 0), 0);
    totalPayrollBhd += Math.max(0, basic + allow + otPay + bonus - empAbsDed - adv - sio);
  }

  const monthExp = expenses.filter((e) => e.expenseMonth === targetMonth);
  const fixedExpensesBhd = monthExp.filter((e) => e.costType === "FIXED").reduce((s, e) => s + Number(e.amountBhd || 0), 0);
  const variableExpensesBhd = monthExp.filter((e) => e.costType === "VARIABLE").reduce((s, e) => s + Number(e.amountBhd || 0), 0);
  const totalWasteBhd = waste.reduce((s, w) => s + Number(w.costImpactBhd || 0), 0);

  const totalOperatingCostsBhd = totalPayrollBhd + fixedExpensesBhd + variableExpensesBhd + totalWasteBhd;
  const netProfitBhd = grossProfitBhd - totalOperatingCostsBhd;
  const netMarginPct = grossSalesBhd > 0 ? (netProfitBhd / grossSalesBhd) * 100 : 0;

  return NextResponse.json({
    month: targetMonth,
    grossSalesBhd: Number(grossSalesBhd.toFixed(3)),
    deliveryCommissionsBhd: Number(deliveryCommissionsBhd.toFixed(3)),
    netRevenueBhd: Number(netRevenueBhd.toFixed(3)),
    openingInventoryBhd: Number(openingInventoryBhd.toFixed(3)),
    monthPurchasesBhd: Number(monthPurchasesBhd.toFixed(3)),
    closingInventoryBhd: Number(closingInventoryBhd.toFixed(3)),
    actualCogsBhd: Number(actualCogsBhd.toFixed(3)),
    theoreticalCogsBhd: Number(theoreticalCogsBhd.toFixed(3)),
    avtVarianceBhd: Number(avtVarianceBhd.toFixed(3)),
    grossProfitBhd: Number(grossProfitBhd.toFixed(3)),
    grossMarginPct: Number(grossMarginPct.toFixed(2)),
    totalPayrollBhd: Number(totalPayrollBhd.toFixed(3)),
    fixedExpensesBhd: Number(fixedExpensesBhd.toFixed(3)),
    variableExpensesBhd: Number(variableExpensesBhd.toFixed(3)),
    totalWasteBhd: Number(totalWasteBhd.toFixed(3)),
    netProfitBhd: Number(netProfitBhd.toFixed(3)),
    netMarginPct: Number(netMarginPct.toFixed(2)),
  });
}
