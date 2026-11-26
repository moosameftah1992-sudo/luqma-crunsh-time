export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { desc, inArray } from "drizzle-orm";
import { db } from "@/db";
import { requirePermission, getTenantContext } from "@/lib/session";
import { convertUnitQuantity } from "@/lib/units";

export async function GET(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const { searchParams } = new URL(req.url);
  const now = new Date();
  const targetMonth = searchParams.get("month") || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  const ctx = await getTenantContext(actor, searchParams.get("restaurantId"));
  if (!ctx) return NextResponse.json({ month: targetMonth, totalVarianceBhd: 0, topVarianceItems: [], allItems: [] });
  const t = ctx.tables;

  const branchFilter = ctx.allowedBranchIds !== null;
  const safeBranchIds = ctx.allowedBranchIds && ctx.allowedBranchIds.length > 0 ? ctx.allowedBranchIds : [-1];

  const [products, counts, pos, poItems, sales, recIngs] = await Promise.all([
    db.select().from(t.companyProducts),
    branchFilter
      ? db.select().from(t.inventoryCounts).where(inArray(t.inventoryCounts.branchId, safeBranchIds)).orderBy(desc(t.inventoryCounts.id))
      : db.select().from(t.inventoryCounts).orderBy(desc(t.inventoryCounts.id)),
    branchFilter
      ? db.select().from(t.purchaseOrders).where(inArray(t.purchaseOrders.branchId, safeBranchIds))
      : db.select().from(t.purchaseOrders),
    db.select().from(t.purchaseOrderItems),
    branchFilter
      ? db.select().from(t.itemizedSales).where(inArray(t.itemizedSales.branchId, safeBranchIds))
      : db.select().from(t.itemizedSales),
    db.select().from(t.recipeIngredients),
  ]);

  const monthPoIds = new Set(
    pos.filter((p) => !p.invoiceDate || p.invoiceDate.startsWith(targetMonth)).map((p) => p.id)
  );
  const monthSales = sales.filter((s) => (s.businessDate || "").startsWith(targetMonth));

  const items = products.map((p) => {
    const unitCost = Number(p.unitCostBhd || 0);
    const baseUnit = p.inventoryUnit || "KG";

    const prodCounts = counts.filter((c) => c.productId === p.id);
    const latestClosing = prodCounts[0] ? Number(prodCounts[0].physicalQty) : 0;
    const openingQty = prodCounts.length > 1
      ? Number(prodCounts[prodCounts.length - 1].physicalQty)
      : (prodCounts[0] ? Number(prodCounts[0].bookQty) : 0);

    const purchasedQty = poItems
      .filter((li) => li.productId === p.id && monthPoIds.has(li.poId))
      .reduce((sum, li) => sum + convertUnitQuantity(Number(li.receivedQty || 0), li.unit || baseUnit, baseUnit), 0);

    const actualUsageQty = Math.max(0, openingQty + purchasedQty - latestClosing);

    let theoreticalUsageQty = 0;
    for (const s of monthSales) {
      const matchingIngs = recIngs.filter((ri) => ri.recipeId === s.recipeId && ri.productId === p.id);
      for (const ri of matchingIngs) {
        theoreticalUsageQty += convertUnitQuantity(
          Number(ri.quantity) * Number(s.quantitySold),
          ri.unit,
          baseUnit
        );
      }
    }

    const varianceQty = actualUsageQty - theoreticalUsageQty;
    const varianceValueBhd = varianceQty * unitCost;
    const variancePct = theoreticalUsageQty > 0
      ? (varianceQty / theoreticalUsageQty) * 100
      : (varianceQty > 0 ? 100 : 0);

    return {
      productId: p.id,
      sku: p.sku,
      nameAr: p.nameAr,
      nameEn: p.nameEn,
      unit: baseUnit,
      unitCostBhd: Number(unitCost.toFixed(3)),
      openingQty: Number(openingQty.toFixed(3)),
      purchasedQty: Number(purchasedQty.toFixed(3)),
      closingQty: Number(latestClosing.toFixed(3)),
      actualUsageQty: Number(actualUsageQty.toFixed(3)),
      theoreticalUsageQty: Number(theoreticalUsageQty.toFixed(3)),
      varianceQty: Number(varianceQty.toFixed(3)),
      varianceValueBhd: Number(varianceValueBhd.toFixed(3)),
      variancePct: Number(variancePct.toFixed(1)),
      severity: varianceValueBhd >= 15 || variancePct >= 5 ? "CRITICAL" : varianceValueBhd > 0 ? "WARNING" : "OK",
    };
  });

  items.sort((a, b) => b.varianceValueBhd - a.varianceValueBhd);
  const totalVarianceBhd = Number(items.reduce((s, r) => s + r.varianceValueBhd, 0).toFixed(3));

  return NextResponse.json({
    month: targetMonth,
    totalVarianceBhd,
    topVarianceItems: items.slice(0, 10),
    allItems: items,
  });
}
