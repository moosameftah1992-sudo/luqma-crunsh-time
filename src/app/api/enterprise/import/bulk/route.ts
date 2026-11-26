export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { requirePermission, getTenantContext, resolveTargetBranchId } from "@/lib/session";

export async function POST(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const body = await req.json();
  const importType = String(body.type || "RAW_MATERIALS").toUpperCase();
  const rows: Record<string, string | number>[] = Array.isArray(body.rows) ? body.rows : [];
  if (rows.length === 0) {
    return NextResponse.json(
      { errorAr: "الملف فارغ أو لا يحتوي على صفوف صالحة.", errorEn: "File is empty or has no valid rows." },
      { status: 400 }
    );
  }

  const ctx = await getTenantContext(actor, body.restaurantId);
  if (!ctx) return NextResponse.json({ error: "Restaurant scope required" }, { status: 403 });
  const t = ctx.tables;
  const defaultBranchId = (await resolveTargetBranchId(actor, ctx.restaurantId, body.branchId)) || 1;

  let importedCount = 0;

  if (importType === "RAW_MATERIALS") {
    for (const r of rows) {
      const nameAr = String(r.nameAr || r.NameAr || r["الاسم العربي"] || r.name || "").trim();
      const nameEn = String(r.nameEn || r.NameEn || r["الاسم الإنجليزي"] || nameAr).trim();
      if (!nameAr) continue;

      const sku = String(r.sku || r.SKU || `SKU-${Date.now().toString().slice(-4)}-${importedCount + 1}`).trim();
      const unit = String(r.inventoryUnit || r.unit || r.Unit || r["الوحدة"] || "KG").toUpperCase();
      const cost = Number(r.unitCostBhd || r.cost || r.Cost || r["التكلفة"] || 1.0);
      const par = Number(r.parLevel || r.par || r.Par || 20);
      const zone = String(r.storageZone || r.zone || r["المخزن"] || "Dry Store").trim();

      const [prod] = await db.insert(t.companyProducts).values({
        restaurantId: ctx.restaurantId,
        sku,
        nameAr,
        nameEn,
        category: String(r.category || "Imported"),
        glAccount: String(r.glAccount || "5100-FOOD"),
        purchaseUnit: unit,
        inventoryUnit: unit,
        recipeUnit: unit === "KG" ? "G" : unit === "L" ? "ML" : "PCS",
        conversionFactor: unit === "KG" || unit === "L" ? "1000.0000" : "1.0000",
        unitCostBhd: cost.toFixed(3),
        storageZone: zone,
        parLevel: par.toFixed(2),
      }).returning();

      await db.insert(t.locationProducts).values({
        branchId: defaultBranchId,
        productId: prod.id,
        localParLevel: prod.parLevel,
        bookOnHandQty: "0.000",
        inTransitQty: "0.000",
      });
      importedCount++;
    }
  } else if (importType === "MENU_ITEMS") {
    for (const r of rows) {
      const nameAr = String(r.nameAr || r.NameAr || r["اسم الطبق"] || r.name || "").trim();
      const nameEn = String(r.nameEn || r.NameEn || r["Dish Name"] || nameAr).trim();
      if (!nameAr) continue;

      const code = String(r.code || r.Code || `DISH-${Date.now().toString().slice(-4)}-${importedCount + 1}`).trim();
      const price = Number(r.sellingPriceBhd || r.price || r.Price || r["سعر البيع"] || 0);
      const cost = Number(r.portionCostBhd || r.cost || 0);

      await db.insert(t.recipes).values({
        restaurantId: ctx.restaurantId,
        code,
        nameAr,
        nameEn,
        isSubRecipe: false,
        yieldPct: "100.00",
        batchSize: "1.00",
        portionCostBhd: cost.toFixed(3),
        sellingPriceBhd: price.toFixed(3),
      });
      importedCount++;
    }
  }

  await db.insert(auditLogs).values({
    actorUserId: actor.id,
    actorUsername: actor.username,
    entityType: "BULK_EXCEL_IMPORT",
    entityId: importType,
    actionType: "IMPORT",
    restaurantId: ctx.restaurantId,
    summaryAr: `استيراد جماعي من Excel (${importType}) لعدد ${importedCount} سجل بواسطة ${actor.username}`,
    summaryEn: `Bulk Excel import (${importType}) of ${importedCount} records by ${actor.username}`,
  });

  return NextResponse.json({ ok: true, importedCount, type: importType }, { status: 201 });
}
