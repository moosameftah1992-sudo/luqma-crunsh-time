export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { requirePermission, getTenantContext } from "@/lib/session";

export async function GET(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const { searchParams } = new URL(req.url);
  const packagingBhd = Number(searchParams.get("packagingBhd") ?? 0.15);

  const ctx = await getTenantContext(actor, searchParams.get("restaurantId"));
  if (!ctx) {
    return NextResponse.json({
      packagingBhd: Number(packagingBhd.toFixed(3)),
      commissions: { talabatPct: 25, keetaPct: 20, jahezPct: 22, ahlanPct: 20 },
      dishes: [],
    });
  }
  const t = ctx.tables;

  const [allRecipes, commRows] = await Promise.all([
    db.select().from(t.recipes),
    db.select().from(t.deliveryCommissionSettings).limit(1),
  ]);

  const comm = commRows[0] || {
    talabatPct: "25.00",
    keetaPct: "20.00",
    jahezPct: "22.00",
    ahlanPct: "20.00",
  };

  const talabatRate = Number(comm.talabatPct) / 100;
  const keetaRate = Number(comm.keetaPct) / 100;
  const jahezRate = Number(comm.jahezPct) / 100;
  const ahlanRate = Number(comm.ahlanPct) / 100;

  const dishes = allRecipes
    .filter((r) => !r.isSubRecipe)
    .map((r) => {
      const price = Number(r.sellingPriceBhd || 0);
      const cost = Number(r.portionCostBhd || 0);

      const dineInProfit = price - cost;
      const dineInMarginPct = price > 0 ? (dineInProfit / price) * 100 : 0;

      const talabatProfit = price - cost - packagingBhd - price * talabatRate;
      const keetaProfit = price - cost - packagingBhd - price * keetaRate;
      const jahezProfit = price - cost - packagingBhd - price * jahezRate;
      const ahlanProfit = price - cost - packagingBhd - price * ahlanRate;

      const worstDeliveryProfit = Math.min(talabatProfit, keetaProfit, jahezProfit, ahlanProfit);
      const worstMarginPct = price > 0 ? (worstDeliveryProfit / price) * 100 : 0;

      const suggestedDeliveryPriceBhd =
        1 - talabatRate - 0.3 > 0
          ? Number(((cost + packagingBhd) / (1 - talabatRate - 0.3)).toFixed(3))
          : Number((price * 1.25).toFixed(3));

      const status =
        worstDeliveryProfit <= 0
          ? "LOSS"
          : worstMarginPct < 15
            ? "LOW_MARGIN"
            : "HEALTHY";

      return {
        recipeId: r.id,
        code: r.code,
        nameAr: r.nameAr,
        nameEn: r.nameEn,
        sellingPriceBhd: Number(price.toFixed(3)),
        recipeCostBhd: Number(cost.toFixed(3)),
        packagingBhd: Number(packagingBhd.toFixed(3)),
        dineInProfitBhd: Number(dineInProfit.toFixed(3)),
        dineInMarginPct: Number(dineInMarginPct.toFixed(1)),
        talabatProfitBhd: Number(talabatProfit.toFixed(3)),
        keetaProfitBhd: Number(keetaProfit.toFixed(3)),
        jahezProfitBhd: Number(jahezProfit.toFixed(3)),
        ahlanProfitBhd: Number(ahlanProfit.toFixed(3)),
        suggestedDeliveryPriceBhd,
        status,
      };
    });

  return NextResponse.json({
    packagingBhd: Number(packagingBhd.toFixed(3)),
    commissions: {
      talabatPct: Number(comm.talabatPct),
      keetaPct: Number(comm.keetaPct),
      jahezPct: Number(comm.jahezPct),
      ahlanPct: Number(comm.ahlanPct),
    },
    dishes,
  });
}
