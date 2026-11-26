export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { requirePermission, getTenantContext, resolveTargetBranchId } from "@/lib/session";

export async function GET(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const { searchParams } = new URL(req.url);
  const ctx = await getTenantContext(actor, searchParams.get("restaurantId"));
  if (!ctx) return NextResponse.json({ products: [] });

  const rows = await db.select().from(ctx.tables.companyProducts).orderBy(desc(ctx.tables.companyProducts.id));
  return NextResponse.json({ products: rows });
}

export async function POST(req: Request) {
  try {
    const perm = await requirePermission();
    if (perm.errorResponse) return perm.errorResponse;
    const { actor } = perm;

    const body = await req.json();
    const ctx = await getTenantContext(actor, body.restaurantId);
    if (!ctx) {
      return NextResponse.json({ errorAr: "لا يوجد مطعم مسجل في قاعدة البيانات بعد.", errorEn: "No restaurant found in database." }, { status: 400 });
    }
    const t = ctx.tables;

    const [prod] = await db.insert(t.companyProducts).values({
      restaurantId: ctx.restaurantId,
      sku: body.sku || `SKU-${Date.now().toString().slice(-4)}`,
      barcode: body.barcode || "",
      nameAr: body.nameAr,
      nameEn: body.nameEn || body.nameAr,
      category: body.category || "Dry Goods",
      glAccount: body.glAccount || "5100-FOOD",
      purchaseUnit: body.purchaseUnit || body.inventoryUnit || "KG",
      inventoryUnit: body.inventoryUnit || "KG",
      recipeUnit: body.recipeUnit || (body.inventoryUnit === "L" ? "ML" : body.inventoryUnit === "PCS" ? "PCS" : "G"),
      conversionFactor: Number(body.conversionFactor || 1000).toFixed(4),
      unitCostBhd: Number(body.unitCostBhd || 1.0).toFixed(3),
      storageZone: body.storageZone || "Dry Store",
      parLevel: Number(body.parLevel || 20).toFixed(2),
    }).returning();

    const targetBranchId = await resolveTargetBranchId(actor, ctx.restaurantId, body.branchId);
    if (targetBranchId) {
      await db.insert(t.locationProducts).values({
        branchId: targetBranchId,
        productId: prod.id,
        localParLevel: prod.parLevel,
        bookOnHandQty: "0.000",
        inTransitQty: "0.000",
      });
    }

    await db.insert(auditLogs).values({
      actorUserId: actor.id, actorUsername: actor.username, entityType: "COMPANY_PRODUCT", entityId: String(prod.id),
      actionType: "CREATE", restaurantId: ctx.restaurantId, branchId: targetBranchId,
      summaryAr: `إضافة مادة خام جديدة: ${prod.nameAr} (${prod.sku}) بواسطة ${actor.username}`,
      summaryEn: `Created raw material: ${prod.nameEn} (${prod.sku}) by ${actor.username}`,
    });
    return NextResponse.json({ product: prod }, { status: 201 });
  } catch (err) {
    console.error("POST /api/enterprise/products error:", err);
    return NextResponse.json({ errorAr: "تعذر حفظ المادة الخام في قاعدة البيانات.", errorEn: "Failed to save raw material.", details: String(err) }, { status: 500 });
  }
}
