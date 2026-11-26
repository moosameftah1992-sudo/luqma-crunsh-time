export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { inArray } from "drizzle-orm";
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
  if (!ctx) return NextResponse.json({ month: targetMonth, scorecard: [] });
  const t = ctx.tables;

  const branchRows = ctx.allowedBranchIds === null
    ? await db.select().from(t.branches)
    : ctx.allowedBranchIds.length > 0
      ? await db.select().from(t.branches).where(inArray(t.branches.id, ctx.allowedBranchIds))
      : [];

  const branchIds = branchRows.map((b) => b.id);
  const safeIds = branchIds.length > 0 ? branchIds : [-1];

  const [pos, itemSales, manSales, waste, emps, abs] = await Promise.all([
    db.select().from(t.purchaseOrders).where(inArray(t.purchaseOrders.branchId, safeIds)),
    db.select().from(t.itemizedSales).where(inArray(t.itemizedSales.branchId, safeIds)),
    db.select().from(t.manualDailySales).where(inArray(t.manualDailySales.branchId, safeIds)),
    db.select().from(t.wasteLogs).where(inArray(t.wasteLogs.branchId, safeIds)),
    db.select().from(t.staffEmployees),
    db.select().from(t.staffAbsences),
  ]);

  const scorecard = branchRows.map((b) => {
    const bItemSales = itemSales.filter((s) => s.branchId === b.id && (s.businessDate || "").startsWith(targetMonth));
    const bManSales = manSales.filter((s) => s.branchId === b.id && (s.businessDate || "").startsWith(targetMonth));
    const salesBhd =
      bItemSales.reduce((s, r) => s + Number(r.totalSalesBhd || 0), 0) +
      bManSales.reduce((s, r) => s + Number(r.totalSalesBhd || 0), 0);

    const purchasesBhd = pos
      .filter((p) => p.branchId === b.id && (!p.invoiceDate || p.invoiceDate.startsWith(targetMonth)))
      .reduce((s, p) => s + Number(p.totalBhd || 0), 0);

    const wasteBhd = waste
      .filter((w) => w.branchId === b.id)
      .reduce((s, w) => s + Number(w.costImpactBhd || 0), 0);

    const branchEmps = emps.filter((e) => e.branchId === b.id || !e.branchId);
    let laborBhd = 0;
    for (const e of branchEmps) {
      const basic = Number(e.basicSalaryBhd || 0);
      const allow = Number(e.allowancesBhd || 0);
      const otPay = (basic / 240) * 1.25 * Number(e.overtimeHours || 0);
      const bonus = Number(e.bonusesBhd || 0);
      const adv = Number(e.advancesBhd || 0);
      const sio = Number(e.sioDeductionBhd || 0);
      const empAbsDed = abs
        .filter((a) => a.employeeId === e.id && (a.absenceDate || "").startsWith(targetMonth))
        .reduce((s, a) => s + Number(a.deductionBhd || 0), 0);
      laborBhd += Math.max(0, basic + allow + otPay + bonus - empAbsDed - adv - sio);
    }

    const foodCostPct = salesBhd > 0 ? (purchasesBhd / salesBhd) * 100 : 0;
    const laborPct = salesBhd > 0 ? (laborBhd / salesBhd) * 100 : 0;
    const primeCostPct = foodCostPct + laborPct;
    const estimatedProfitBhd = salesBhd - purchasesBhd - laborBhd - wasteBhd;

    const status =
      salesBhd === 0
        ? "NO_SALES"
        : primeCostPct <= 55
          ? "GREEN"
          : primeCostPct <= 62
            ? "AMBER"
            : "RED";

    return {
      branchId: b.id,
      code: b.code,
      nameAr: b.nameAr,
      nameEn: b.nameEn,
      governorate: b.governorate,
      salesBhd: Number(salesBhd.toFixed(3)),
      purchasesBhd: Number(purchasesBhd.toFixed(3)),
      laborBhd: Number(laborBhd.toFixed(3)),
      wasteBhd: Number(wasteBhd.toFixed(3)),
      foodCostPct: Number(foodCostPct.toFixed(1)),
      laborPct: Number(laborPct.toFixed(1)),
      primeCostPct: Number(primeCostPct.toFixed(1)),
      estimatedProfitBhd: Number(estimatedProfitBhd.toFixed(3)),
      status,
    };
  });

  return NextResponse.json({ month: targetMonth, scorecard });
}
