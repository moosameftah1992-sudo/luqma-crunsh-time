import { eq } from "drizzle-orm";
import { db } from "@/db";
import { TenantTables } from "@/db/tenant";
import { computeIngredientLineCostBhd } from "@/lib/units";

export async function recalculateRecipeCost(tables: TenantTables, recipeId: number): Promise<number> {
  const ings = await db
    .select()
    .from(tables.recipeIngredients)
    .where(eq(tables.recipeIngredients.recipeId, recipeId));
  if (ings.length === 0) return 0;

  let totalCost = 0;
  for (const ing of ings) {
    const [prod] = await db
      .select()
      .from(tables.companyProducts)
      .where(eq(tables.companyProducts.id, ing.productId))
      .limit(1);
    if (prod) {
      totalCost += computeIngredientLineCostBhd(
        Number(ing.quantity),
        ing.unit,
        Number(prod.unitCostBhd),
        prod.inventoryUnit
      );
    }
  }

  const rounded = Number(totalCost.toFixed(3));
  await db
    .update(tables.recipes)
    .set({ portionCostBhd: rounded.toFixed(3) })
    .where(eq(tables.recipes.id, recipeId));
  return rounded;
}

export async function recalculateAllRecipesUsingProduct(tables: TenantTables, productId: number): Promise<void> {
  const usages = await db
    .select()
    .from(tables.recipeIngredients)
    .where(eq(tables.recipeIngredients.productId, productId));
  const uniqueRecipeIds = Array.from(new Set(usages.map((u) => u.recipeId)));
  for (const rId of uniqueRecipeIds) {
    await recalculateRecipeCost(tables, rId);
  }
}
