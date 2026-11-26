export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { requirePermission, getTenantContext } from "@/lib/session";
import { computeIngredientLineCostBhd } from "@/lib/units";

export async function GET(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const { searchParams } = new URL(req.url);
  const ctx = await getTenantContext(actor, searchParams.get("restaurantId"));
  if (!ctx) return NextResponse.json({ recipes: [], ingredients: [] });

  const t = ctx.tables;
  const [recipeRows, ingRows] = await Promise.all([
    db.select().from(t.recipes).orderBy(desc(t.recipes.id)),
    db.select().from(t.recipeIngredients),
  ]);
  return NextResponse.json({ recipes: recipeRows, ingredients: ingRows });
}

export async function POST(req: Request) {
  try {
    const perm = await requirePermission();
    if (perm.errorResponse) return perm.errorResponse;
    const { actor } = perm;

    const body = await req.json();
    const ctx = await getTenantContext(actor, body.restaurantId);
    if (!ctx) {
      return NextResponse.json({ errorAr: "لا يوجد مطعم مسجل في قاعدة البيانات.", errorEn: "No restaurant found." }, { status: 400 });
    }
    const t = ctx.tables;

    const ings: { productId: number; quantity: number; unit: string }[] = Array.isArray(body.ingredients) ? body.ingredients : [];

    let autoCostBhd = 0;
    if (ings.length > 0) {
      const allProds = await db.select().from(t.companyProducts);
      for (const ing of ings) {
        const prod = allProds.find((p) => p.id === Number(ing.productId));
        if (prod) {
          autoCostBhd += computeIngredientLineCostBhd(
            Number(ing.quantity),
            ing.unit || "G",
            Number(prod.unitCostBhd),
            prod.inventoryUnit
          );
        }
      }
    } else {
      autoCostBhd = Number(body.portionCostBhd || 0);
    }

    const [rec] = await db.insert(t.recipes).values({
      restaurantId: ctx.restaurantId,
      code: body.code || `DISH-${Date.now().toString().slice(-4)}`,
      nameAr: body.nameAr,
      nameEn: body.nameEn || body.nameAr,
      isSubRecipe: Boolean(body.isSubRecipe),
      yieldPct: Number(body.yieldPct || 100).toFixed(2),
      batchSize: Number(body.batchSize || 1).toFixed(2),
      portionCostBhd: autoCostBhd.toFixed(3),
      sellingPriceBhd: Number(body.sellingPriceBhd || 0).toFixed(3),
      allergens: body.allergens || [],
      caloriesKcal: Number(body.caloriesKcal || 0),
    }).returning();

    for (const ing of ings) {
      await db.insert(t.recipeIngredients).values({
        recipeId: rec.id,
        productId: Number(ing.productId),
        quantity: Number(ing.quantity).toFixed(4),
        unit: ing.unit || "G",
      });
    }

    await db.insert(auditLogs).values({
      actorUserId: actor.id, actorUsername: actor.username,
      entityType: "RECIPE", entityId: String(rec.id), actionType: "CREATE",
      restaurantId: ctx.restaurantId,
      summaryAr: `إنشاء طبق/وصفة (${rec.nameAr}) بتكلفة ${autoCostBhd.toFixed(3)} BHD وسعر بيع ${rec.sellingPriceBhd} BHD بواسطة ${actor.username}`,
      summaryEn: `Created dish/recipe (${rec.nameEn}) with cost ${autoCostBhd.toFixed(3)} BHD & price ${rec.sellingPriceBhd} BHD by ${actor.username}`,
    });
    return NextResponse.json({ recipe: rec }, { status: 201 });
  } catch (err) {
    console.error("POST /api/enterprise/recipes error:", err);
    return NextResponse.json({ errorAr: "تعذر حفظ الطبق/الوصفة في قاعدة البيانات.", errorEn: "Failed to save dish/recipe.", details: String(err) }, { status: 500 });
  }
}
