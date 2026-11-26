export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { desc, eq, inArray, and } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { requirePermission, getTenantContext, resolveTargetBranchId } from "@/lib/session";
import { convertUnitQuantity } from "@/lib/units";
import { assertPeriodNotLocked } from "@/lib/period-lock";

export async function GET(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const { searchParams } = new URL(req.url);
  const ctx = await getTenantContext(actor, searchParams.get("restaurantId"));
  if (!ctx) return NextResponse.json({ itemizedSales: [] });

  const t = ctx.tables;
  if (ctx.allowedBranchIds === null) {
    const rows = await db.select().from(t.itemizedSales).orderBy(desc(t.itemizedSales.id)).limit(100);
    return NextResponse.json({ itemizedSales: rows });
  }

  const safeIds = ctx.allowedBranchIds.length > 0 ? ctx.allowedBranchIds : [-1];
  const rows = await db.select().from(t.itemizedSales).where(inArray(t.itemizedSales.branchId, safeIds)).orderBy(desc(t.itemizedSales.id)).limit(100);
  return NextResponse.json({ itemizedSales: rows });
}

export async function POST(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const body = await req.json();
  const ctx = await getTenantContext(actor, body.restaurantId);
  if (!ctx) return NextResponse.json({ error: "Restaurant scope required" }, { status: 403 });
  const t = ctx.tables;

  const branchId = (await resolveTargetBranchId(actor, ctx.restaurantId, body.branchId)) || 1;
  const businessDate = body.businessDate || new Date().toISOString().slice(0, 10);
  const lockErr = await assertPeriodNotLocked(t, branchId, businessDate);
  if (lockErr) return lockErr;

  const channel = body.channel || "Dine-In";
  const soldItems: { recipeId: number; quantitySold: number }[] = body.items || [];

  if (soldItems.length === 0) {
    return NextResponse.json({ errorAr: "يرجى إدخال كمية مباعة لصنف واحد على الأقل.", errorEn: "Please enter quantity sold for at least one dish." }, { status: 400 });
  }

  let batchSalesBhd = 0;
  let deductedIngredientsCount = 0;
  const createdRows = [];

  for (const item of soldItems) {
    const qtySold = Number(item.quantitySold || 0);
    if (qtySold <= 0) continue;

    const [rec] = await db.select().from(t.recipes).where(eq(t.recipes.id, Number(item.recipeId))).limit(1);
    if (!rec) continue;

    const unitPrice = Number(rec.sellingPriceBhd || 0);
    const totalSales = Number((qtySold * unitPrice).toFixed(3));
    const theoCost = Number((qtySold * Number(rec.portionCostBhd || 0)).toFixed(3));
    batchSalesBhd += totalSales;

    const [row] = await db.insert(t.itemizedSales).values({
      restaurantId: ctx.restaurantId,
      branchId,
      businessDate,
      recipeId: rec.id,
      quantitySold: qtySold.toFixed(2),
      unitSellingPriceBhd: unitPrice.toFixed(3),
      totalSalesBhd: totalSales.toFixed(3),
      theoreticalCostBhd: theoCost.toFixed(3),
      channel,
      recordedBy: actor.username,
    }).returning();
    createdRows.push(row);

    const ings = await db.select().from(t.recipeIngredients).where(eq(t.recipeIngredients.recipeId, rec.id));
    for (const ing of ings) {
      const [prod] = await db.select().from(t.companyProducts).where(eq(t.companyProducts.id, ing.productId)).limit(1);
      if (!prod) continue;
      const deductQtyInBase = convertUnitQuantity(Number(ing.quantity) * qtySold, ing.unit, prod.inventoryUnit);
      const [loc] = await db.select().from(t.locationProducts).where(and(eq(t.locationProducts.branchId, branchId), eq(t.locationProducts.productId, prod.id))).limit(1);
      if (loc) {
        const remaining = Math.max(0, Number(loc.bookOnHandQty) - deductQtyInBase);
        await db.update(t.locationProducts).set({ bookOnHandQty: remaining.toFixed(3) }).where(eq(t.locationProducts.id, loc.id));
        deductedIngredientsCount++;
      }
    }
  }

  if (batchSalesBhd > 0) {
    const dt = new Date(businessDate);
    await db.insert(t.salesForecastBuckets).values({
      branchId, businessDate,
      dayOfWeek: Number.isNaN(dt.getDay()) ? new Date().getDay() : dt.getDay(),
      hourSlot: 19, minuteSlot: 0,
      actualSalesBhd: batchSalesBhd.toFixed(3),
      guestCount: Math.max(1, createdRows.length),
      checkCount: Math.max(1, createdRows.length),
      channel,
    });
  }

  await db.insert(auditLogs).values({
    actorUserId: actor.id, actorUsername: actor.username,
    entityType: "ITEMIZED_SALES", entityId: businessDate, actionType: "CREATE",
    restaurantId: ctx.restaurantId, branchId,
    summaryAr: `تسجيل مبيعات الأصناف (${createdRows.length} أطباق) بإجمالي ${batchSalesBhd.toFixed(3)} BHD وخصم ${deductedIngredientsCount} مكون تلقائياً من المخزون بواسطة ${actor.username}`,
    summaryEn: `Recorded itemized sales (${createdRows.length} dishes) totaling ${batchSalesBhd.toFixed(3)} BHD and auto-deducted ${deductedIngredientsCount} ingredients by ${actor.username}`,
  });

  return NextResponse.json({ created: createdRows.length, totalSalesBhd: batchSalesBhd, deductedIngredientsCount }, { status: 201 });
}
