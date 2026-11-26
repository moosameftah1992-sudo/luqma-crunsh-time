export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { eq, desc, inArray, and } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { requirePermission, getTenantContext, resolveTargetBranchId } from "@/lib/session";
import { convertUnitQuantity } from "@/lib/units";
import { recalculateAllRecipesUsingProduct } from "@/lib/recalc-recipes";
import { assertPeriodNotLocked } from "@/lib/period-lock";

async function safeQuery<T>(p: Promise<T>, fallback: T): Promise<T> {
  try { return await p; } catch (e) { console.error("[purchasing GET fallback]:", e); return fallback; }
}

export async function GET(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const { searchParams } = new URL(req.url);
  const ctx = await getTenantContext(actor, searchParams.get("restaurantId"));
  if (!ctx) return NextResponse.json({ purchaseOrders: [], items: [], suppliers: [] });

  const t = ctx.tables;
  const branchFilter = ctx.allowedBranchIds !== null;
  const safeIds = ctx.allowedBranchIds && ctx.allowedBranchIds.length > 0 ? ctx.allowedBranchIds : [-1];

  const [pos, supRows] = await Promise.all([
    branchFilter
      ? safeQuery(db.select().from(t.purchaseOrders).where(inArray(t.purchaseOrders.branchId, safeIds)).orderBy(desc(t.purchaseOrders.id)), [])
      : safeQuery(db.select().from(t.purchaseOrders).orderBy(desc(t.purchaseOrders.id)), []),
    safeQuery(db.select().from(t.suppliers).orderBy(desc(t.suppliers.id)), []),
  ]);
  const poIds = pos.map((p) => p.id);
  const items = poIds.length > 0 ? await safeQuery(db.select().from(t.purchaseOrderItems).where(inArray(t.purchaseOrderItems.poId, poIds)), []) : [];
  return NextResponse.json({ purchaseOrders: pos, items, suppliers: supRows });
}

export async function POST(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const body = await req.json();
  const ctx = await getTenantContext(actor, body.restaurantId);
  if (!ctx) {
    return NextResponse.json({ errorAr: "لا يوجد مطعم مسجل.", errorEn: "No restaurant found." }, { status: 400 });
  }
  const t = ctx.tables;
  const branchId = await resolveTargetBranchId(actor, ctx.restaurantId, body.branchId);
  if (!branchId && body.action !== "CREATE_SUPPLIER") {
    return NextResponse.json({ errorAr: "لا يوجد فرع مسجل لهذا المطعم.", errorEn: "No branch found for this restaurant." }, { status: 400 });
  }

  if (body.action === "CREATE_SUPPLIER") {
    const [sup] = await db.insert(t.suppliers).values({
      restaurantId: ctx.restaurantId,
      code: body.code || `SUP-${Date.now().toString().slice(-4)}`,
      nameAr: body.nameAr,
      nameEn: body.nameEn || body.nameAr,
      leadTimeDays: Number(body.leadTimeDays || 1),
      contactPhone: body.contactPhone || "",
    }).returning();
    await db.insert(auditLogs).values({
      actorUserId: actor.id, actorUsername: actor.username,
      entityType: "SUPPLIER", entityId: String(sup.id), actionType: "CREATE",
      restaurantId: ctx.restaurantId,
      summaryAr: `إضافة مورد جديد (${sup.nameAr}) بواسطة ${actor.username}`,
      summaryEn: `Added supplier (${sup.nameEn}) by ${actor.username}`,
    });
    return NextResponse.json({ supplier: sup }, { status: 201 });
  }

  const lineItems: { productId: number; unit?: string; qty: number; unitPriceBhd: number }[] = body.items || [];
  if (!body.supplierId || lineItems.length === 0) {
    return NextResponse.json(
      { errorAr: "يرجى اختيار المورد وإضافة صنف واحد على الأقل للفاتورة.", errorEn: "Please select a supplier and add at least one line item." },
      { status: 400 }
    );
  }

  const invoiceDate = body.invoiceDate || new Date().toISOString().slice(0, 10);
  const lockErr = await assertPeriodNotLocked(t, branchId!, invoiceDate);
  if (lockErr) return lockErr;
  const computedTotal = lineItems.reduce((sum, li) => sum + Number(li.qty) * Number(li.unitPriceBhd), 0);

  const [po] = await db.insert(t.purchaseOrders).values({
    poNumber: body.poNumber || `PO-${Date.now().toString().slice(-6)}`,
    branchId: branchId!,
    supplierId: Number(body.supplierId),
    status: body.invoiceNumber ? "RECONCILED" : "RECEIVED",
    totalBhd: computedTotal.toFixed(3),
    invoiceNumber: body.invoiceNumber || null,
    invoiceDate,
    invoiceTotalBhd: body.invoiceNumber ? computedTotal.toFixed(3) : null,
    deliveryTempC: body.deliveryTempC ? String(body.deliveryTempC) : null,
    qualityScore: body.qualityScore ? Number(body.qualityScore) : 5,
    notes: body.notes || "",
  }).returning();

  for (const li of lineItems) {
    const unit = li.unit || "KG";
    const qty = Number(li.qty);
    const unitPrice = Number(li.unitPriceBhd);

    await db.insert(t.purchaseOrderItems).values({
      poId: po.id,
      productId: Number(li.productId),
      unit,
      orderedQty: qty.toFixed(3),
      receivedQty: qty.toFixed(3),
      unitPriceBhd: unitPrice.toFixed(3),
      invoiceUnitPriceBhd: unitPrice.toFixed(3),
    });

    const [prod] = await db.select().from(t.companyProducts).where(eq(t.companyProducts.id, Number(li.productId))).limit(1);
    if (prod) {
      const qtyInBase = convertUnitQuantity(qty, unit, prod.inventoryUnit);
      const incomingTotalCost = qty * unitPrice;

      const [loc] = await db.select().from(t.locationProducts).where(and(eq(t.locationProducts.branchId, branchId!), eq(t.locationProducts.productId, prod.id))).limit(1);
      const currentQty = Math.max(0, Number(loc?.bookOnHandQty || 0));
      const currentUnitCost = Number(prod.unitCostBhd || 0);
      const totalCombinedQty = currentQty + qtyInBase;

      const wacUnitCost = totalCombinedQty > 0
        ? Number((((currentQty * currentUnitCost) + incomingTotalCost) / totalCombinedQty).toFixed(3))
        : (qtyInBase > 0 ? Number((incomingTotalCost / qtyInBase).toFixed(3)) : unitPrice);

      if (Number(prod.unitCostBhd) !== wacUnitCost) {
        await db.insert(t.unitCostHistory).values({
          productId: prod.id,
          previousCostBhd: prod.unitCostBhd,
          newCostBhd: wacUnitCost.toFixed(3),
        });
        await db.update(t.companyProducts).set({ unitCostBhd: wacUnitCost.toFixed(3) }).where(eq(t.companyProducts.id, prod.id));
        await recalculateAllRecipesUsingProduct(t, prod.id);
      }

      if (loc) {
        await db.update(t.locationProducts).set({ bookOnHandQty: totalCombinedQty.toFixed(3) }).where(eq(t.locationProducts.id, loc.id));
      } else {
        await db.insert(t.locationProducts).values({
          branchId: branchId!, productId: prod.id, bookOnHandQty: qtyInBase.toFixed(3), inTransitQty: "0.000", localParLevel: prod.parLevel,
        });
      }
    }
  }

  await db.insert(auditLogs).values({
    actorUserId: actor.id, actorUsername: actor.username,
    entityType: "PURCHASE_INVOICE", entityId: String(po.id), actionType: "CREATE",
    restaurantId: ctx.restaurantId, branchId,
    summaryAr: `إضافة فاتورة مشتريات (${po.invoiceNumber || po.poNumber}) بتاريخ ${invoiceDate} بقيمة ${computedTotal.toFixed(3)} BHD وتحديث أسعار الوصفات والمخزون بواسطة ${actor.username}`,
    summaryEn: `Created purchase invoice (${po.invoiceNumber || po.poNumber}) dated ${invoiceDate} for ${computedTotal.toFixed(3)} BHD and updated recipe costs & stock by ${actor.username}`,
  });

  return NextResponse.json({ po }, { status: 201 });
}
