export interface PosSoldItemInput {
  posSku: string;
  posItemName: string;
  quantitySold: number;
  grossSalesBhd: number;
  netSalesBhd: number;
  channel?: string;
}

export function runPosIngestionPipeline(
  items: PosSoldItemInput[],
  mappedBySku: Record<string, { recipeId: number; portionCostBhd: number; portionMultiplier: number }>
) {
  let totalGrossSalesBhd = 0;
  let totalTheoreticalCostBhd = 0;
  const unmappedSkus: string[] = [];

  for (const item of items) {
    totalGrossSalesBhd += Number(item.grossSalesBhd || 0);
    const map = mappedBySku[item.posSku];
    if (!map) {
      if (!unmappedSkus.includes(item.posSku)) unmappedSkus.push(item.posSku);
    } else {
      totalTheoreticalCostBhd +=
        Number(item.quantitySold || 0) * map.portionCostBhd * map.portionMultiplier;
    }
  }

  return {
    processedItems: items.length,
    totalGrossSalesBhd: Number(totalGrossSalesBhd.toFixed(3)),
    totalTheoreticalCostBhd: Number(totalTheoreticalCostBhd.toFixed(3)),
    unmappedSkus,
  };
}
