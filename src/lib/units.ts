export type MeasureUnit = "KG" | "G" | "L" | "ML" | "PCS" | "BOX" | "BAG";

/**
 * Converts a quantity from `fromUnit` into the base `toUnit` so recipe costs
 * and inventory deductions are 100% accurate across KG<->G and L<->ML.
 */
export function convertUnitQuantity(qty: number, fromUnit: string, toUnit: string): number {
  const from = (fromUnit || "KG").toUpperCase();
  const to = (toUnit || "KG").toUpperCase();
  if (from === to) return qty;

  // Weight conversions
  if (from === "G" && to === "KG") return qty / 1000;
  if (from === "KG" && to === "G") return qty * 1000;

  // Volume conversions
  if (from === "ML" && to === "L") return qty / 1000;
  if (from === "L" && to === "ML") return qty * 1000;

  // Default 1:1 for discrete units (PCS, BOX, BAG)
  return qty;
}

/**
 * Computes the cost of an ingredient line in a recipe using the raw material's
 * latest purchase unit cost (in its inventoryUnit).
 */
export function computeIngredientLineCostBhd(
  ingredientQty: number,
  ingredientUnit: string,
  productUnitCostBhd: number,
  productInventoryUnit: string
): number {
  const qtyInBase = convertUnitQuantity(ingredientQty, ingredientUnit, productInventoryUnit);
  return Number((qtyInBase * productUnitCostBhd).toFixed(4));
}
