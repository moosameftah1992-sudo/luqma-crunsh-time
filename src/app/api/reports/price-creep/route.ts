export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { desc, inArray } from "drizzle-orm";
import { db } from "@/db";
import { requirePermission, getTenantContext } from "@/lib/session";

export async function GET(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const { searchParams } = new URL(req.url);
  const thresholdPct = Number(searchParams.get("thresholdPct") || 5);

  const ctx = await getTenantContext(actor, searchParams.get("restaurantId"));
  if (!ctx) return NextResponse.json({ thresholdPct, alertCount: 0, alerts: [] });
  const t = ctx.tables;

  const products = await db.select().from(t.companyProducts);
  const prodIds = products.map((p) => p.id);
  const historyRows = prodIds.length > 0
    ? await db.select().from(t.unitCostHistory).where(inArray(t.unitCostHistory.productId, prodIds)).orderBy(desc(t.unitCostHistory.changedAt))
    : [];

  const alerts = [];
  for (const h of historyRows) {
    const prev = Number(h.previousCostBhd || 0);
    const next = Number(h.newCostBhd || 0);
    if (prev <= 0 || next <= prev) continue;

    const changePct = ((next - prev) / prev) * 100;
    if (changePct >= thresholdPct) {
      const prod = products.find((p) => p.id === h.productId);
      if (!prod) continue;
      const estimatedMonthlyUnits = Number(prod.parLevel || 20) * 4;
      const monthlyImpactBhd = (next - prev) * estimatedMonthlyUnits;
      alerts.push({
        id: h.id,
        productId: prod.id,
        sku: prod.sku,
        nameAr: prod.nameAr,
        nameEn: prod.nameEn,
        unit: prod.inventoryUnit || "KG",
        previousCostBhd: Number(prev.toFixed(3)),
        newCostBhd: Number(next.toFixed(3)),
        changePct: Number(changePct.toFixed(1)),
        estimatedMonthlyImpactBhd: Number(monthlyImpactBhd.toFixed(3)),
        changedAt: h.changedAt,
      });
    }
  }

  return NextResponse.json({
    thresholdPct,
    alertCount: alerts.length,
    alerts,
  });
}
