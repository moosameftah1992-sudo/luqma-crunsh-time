export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { computeAiDemandForecast } from "@/lib/ai-forecast";
import { requirePermission, getTenantContext, resolveTargetBranchId } from "@/lib/session";

export async function GET(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const { searchParams } = new URL(req.url);
  const ctx = await getTenantContext(actor, searchParams.get("restaurantId"));
  if (!ctx) {
    const emptyForecast = computeAiDemandForecast({ history: [], horizonDays: 7, eventMultiplier: 1.0, products: [] });
    return NextResponse.json({ branchId: 0, forecast: emptyForecast });
  }
  const t = ctx.tables;
  const requestedBranchId = (await resolveTargetBranchId(actor, ctx.restaurantId, searchParams.get("branchId"))) || 1;

  const horizonDays = Math.min(14, Math.max(1, Number(searchParams.get("horizonDays") || 7)));
  const eventMultiplier = Number(searchParams.get("eventMultiplier") || 1.0);

  const [buckets, products, locProducts] = await Promise.all([
    db.select().from(t.salesForecastBuckets).where(eq(t.salesForecastBuckets.branchId, requestedBranchId)),
    db.select().from(t.companyProducts),
    db.select().from(t.locationProducts).where(eq(t.locationProducts.branchId, requestedBranchId)),
  ]);

  const productInputs = products.map((p) => {
    const loc = locProducts.find((lp) => lp.productId === p.id);
    return {
      id: p.id, sku: p.sku, nameAr: p.nameAr, nameEn: p.nameEn,
      inventoryUnit: p.inventoryUnit, unitCostBhd: Number(p.unitCostBhd),
      parLevel: Number(loc?.localParLevel || p.parLevel || 20),
      bookOnHandQty: Number(loc?.bookOnHandQty || 0),
      inTransitQty: Number(loc?.inTransitQty || 0),
    };
  });

  const forecast = computeAiDemandForecast({
    history: buckets.map((b) => ({
      businessDate: b.businessDate, dayOfWeek: b.dayOfWeek, hourSlot: b.hourSlot,
      minuteSlot: b.minuteSlot, actualSalesBhd: Number(b.actualSalesBhd),
      guestCount: b.guestCount, checkCount: b.checkCount,
    })),
    horizonDays, eventMultiplier, products: productInputs,
  });

  return NextResponse.json({ branchId: requestedBranchId, forecast });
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

  if (body.action === "APPLY_DYNAMIC_PAR_PO") {
    const poPerm = await requirePermission("canApprovePO");
    if (poPerm.errorResponse) return poPerm.errorResponse;

    const totalBhd = Number(body.totalBhd || 95.5);
    const [po] = await db.insert(t.purchaseOrders).values({
      poNumber: `AI-PO-${Date.now().toString().slice(-5)}`,
      branchId, supplierId: 1, status: "APPROVED", totalBhd: totalBhd.toFixed(3),
      notes: "Generated automatically by Luqma AI Demand Forecast (Dynamic Par)",
    }).returning();

    await db.insert(auditLogs).values({
      actorUserId: actor.id, actorUsername: actor.username,
      entityType: "AI_FORECAST_PO", entityId: String(po.id), actionType: "CREATE",
      restaurantId: ctx.restaurantId, branchId,
      summaryAr: `توليد أمر شراء بالذكاء الاصطناعي (${po.poNumber}) بقيمة ${totalBhd.toFixed(3)} BHD`,
      summaryEn: `Generated AI Dynamic Par PO (${po.poNumber}) for ${totalBhd.toFixed(3)} BHD`,
    });
    return NextResponse.json({ ok: true, po }, { status: 201 });
  }

  if (body.action === "APPLY_AI_SCHEDULE") {
    const stations: { station: string; projectedLaborCostBhd: number }[] = body.stations || [
      { station: "Grill", projectedLaborCostBhd: 32.5 },
    ];
    const targetDate = body.shiftDate || new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const createdShifts = [];
    for (const st of stations) {
      const [shift] = await db.insert(t.laborShifts).values({
        branchId, userId: actor.id, station: st.station, shiftDate: targetDate,
        startTime: "10:00", endTime: "18:00", scheduledCostBhd: Number(st.projectedLaborCostBhd || 20).toFixed(3), status: "PUBLISHED",
      }).returning();
      createdShifts.push(shift);
    }

    await db.insert(auditLogs).values({
      actorUserId: actor.id, actorUsername: actor.username,
      entityType: "AI_AUTO_SCHEDULE", entityId: targetDate, actionType: "CREATE",
      restaurantId: ctx.restaurantId, branchId,
      summaryAr: `توليد جدول ورديات تلقائي بالذكاء الاصطناعي (${createdShifts.length} محطات) ليوم ${targetDate}`,
      summaryEn: `Generated AI Auto-Schedule (${createdShifts.length} stations) for ${targetDate}`,
    });
    return NextResponse.json({ ok: true, shiftsCreated: createdShifts.length }, { status: 201 });
  }

  return NextResponse.json({ error: "Unsupported AI forecast action" }, { status: 400 });
}
