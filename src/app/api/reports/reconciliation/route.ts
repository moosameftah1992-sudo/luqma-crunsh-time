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
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const lastDayOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysRemainingInMonth = Math.max(0, lastDayOfMonth - now.getDate());

  const ctx = await getTenantContext(actor, searchParams.get("restaurantId"));
  if (!ctx) {
    return NextResponse.json({
      currentMonth,
      todayDate: now.toISOString().slice(0, 10),
      daysRemainingInMonth,
      shouldShowMonthEndAlert: daysRemainingInMonth <= 5,
      countedInventoryValueBhd: 0,
      totalPurchasesBhd: 0,
      totalSalesBhd: 0,
      itemizedSalesTotalBhd: 0,
      manualSalesTotalBhd: 0,
      totalTheoreticalCogsBhd: 0,
      totalWasteBhd: 0,
      netReconciliationBhd: 0,
    });
  }
  const t = ctx.tables;

  const branchFilter = ctx.allowedBranchIds !== null;
  const safeBranchIds = ctx.allowedBranchIds && ctx.allowedBranchIds.length > 0 ? ctx.allowedBranchIds : [-1];

  const [products, counts, pos, itemSales, manSales, waste] = await Promise.all([
    db.select().from(t.companyProducts),
    branchFilter
      ? db.select().from(t.inventoryCounts).where(inArray(t.inventoryCounts.branchId, safeBranchIds)).orderBy(desc(t.inventoryCounts.id))
      : db.select().from(t.inventoryCounts).orderBy(desc(t.inventoryCounts.id)),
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
  ]);

  const latestCountByProduct = new Map<number, number>();
  for (const c of counts) {
    if (!latestCountByProduct.has(c.productId)) {
      latestCountByProduct.set(c.productId, Number(c.physicalQty));
    }
  }
  let countedInventoryValueBhd = 0;
  for (const p of products) {
    const qty = latestCountByProduct.get(p.id) ?? 0;
    countedInventoryValueBhd += qty * Number(p.unitCostBhd);
  }

  const totalPurchasesBhd = pos.reduce((s, p) => s + Number(p.totalBhd || 0), 0);

  const itemizedSalesTotalBhd = itemSales.reduce((s, r) => s + Number(r.totalSalesBhd || 0), 0);
  const manualSalesTotalBhd = manSales.reduce((s, r) => s + Number(r.totalSalesBhd || 0), 0);
  const totalSalesBhd = itemizedSalesTotalBhd + manualSalesTotalBhd;
  const totalTheoreticalCogsBhd = itemSales.reduce((s, r) => s + Number(r.theoreticalCostBhd || 0), 0);

  const totalWasteBhd = waste.reduce((s, w) => s + Number(w.costImpactBhd || 0), 0);

  const netReconciliationBhd = countedInventoryValueBhd + totalPurchasesBhd - totalSalesBhd - totalWasteBhd;

  return NextResponse.json({
    currentMonth,
    todayDate: now.toISOString().slice(0, 10),
    daysRemainingInMonth,
    shouldShowMonthEndAlert: daysRemainingInMonth <= 5,
    countedInventoryValueBhd: Number(countedInventoryValueBhd.toFixed(3)),
    totalPurchasesBhd: Number(totalPurchasesBhd.toFixed(3)),
    totalSalesBhd: Number(totalSalesBhd.toFixed(3)),
    itemizedSalesTotalBhd: Number(itemizedSalesTotalBhd.toFixed(3)),
    manualSalesTotalBhd: Number(manualSalesTotalBhd.toFixed(3)),
    totalTheoreticalCogsBhd: Number(totalTheoreticalCogsBhd.toFixed(3)),
    totalWasteBhd: Number(totalWasteBhd.toFixed(3)),
    netReconciliationBhd: Number(netReconciliationBhd.toFixed(3)),
  });
}
