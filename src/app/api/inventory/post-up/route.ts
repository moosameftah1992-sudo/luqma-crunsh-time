export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { eq, desc } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { requirePermission, getTenantContext } from "@/lib/session";

export async function POST(req: Request) {
  const body = await req.json();
  const { branchIds, periodMonth, overrideWarnings, restaurantId } = body;
  const isBulk = (branchIds?.length || 1) > 1;

  const perm = await requirePermission(isBulk ? "canBulkPost" : "canPostPeriod");
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const ctx = await getTenantContext(actor, restaurantId);
  if (!ctx) return NextResponse.json({ error: "Restaurant scope required" }, { status: 403 });
  const t = ctx.tables;

  const now = new Date();
  const targetMonth = periodMonth || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const allBranches = await db.select().from(t.branches);
  const targetBranches: number[] = Array.isArray(branchIds) && branchIds.length > 0
    ? branchIds.map(Number)
    : (ctx.allowedBranchIds && ctx.allowedBranchIds.length > 0 ? [ctx.allowedBranchIds[0]] : (allBranches[0] ? [allBranches[0].id] : [1]));

  const closedPeriods = [];

  for (const bId of targetBranches) {
    const prevPeriods = await db.select().from(t.inventoryPeriods).where(eq(t.inventoryPeriods.branchId, bId)).orderBy(desc(t.inventoryPeriods.id)).limit(1);
    const openingValueBhd = prevPeriods[0] ? Number(prevPeriods[0].closingValueBhd) : 0;

    const pos = await db.select().from(t.purchaseOrders).where(eq(t.purchaseOrders.branchId, bId));
    const monthPos = pos.filter((p) => (p.invoiceDate || "").startsWith(targetMonth));
    const purchasesValueBhd = monthPos.reduce((s, p) => s + Number(p.totalBhd || 0), 0);

    const [prods, counts] = await Promise.all([
      db.select().from(t.companyProducts),
      db.select().from(t.inventoryCounts).where(eq(t.inventoryCounts.branchId, bId)).orderBy(desc(t.inventoryCounts.id)),
    ]);
    const latestMap = new Map<number, number>();
    for (const c of counts) {
      if (!latestMap.has(c.productId)) latestMap.set(c.productId, Number(c.physicalQty));
    }
    let closingValueBhd = 0;
    for (const p of prods) {
      closingValueBhd += (latestMap.get(p.id) ?? 0) * Number(p.unitCostBhd);
    }

    const actualCogsBhd = Math.max(0, openingValueBhd + purchasesValueBhd - closingValueBhd);

    const [period] = await db.insert(t.inventoryPeriods).values({
      restaurantId: ctx.restaurantId,
      branchId: bId,
      periodMonth: targetMonth,
      openingValueBhd: openingValueBhd.toFixed(3),
      purchasesValueBhd: purchasesValueBhd.toFixed(3),
      closingValueBhd: closingValueBhd.toFixed(3),
      actualCogsBhd: actualCogsBhd.toFixed(3),
      status: "CLOSED",
      closedBy: actor.username,
    }).returning();
    closedPeriods.push(period);
  }

  await db.insert(auditLogs).values({
    actorUserId: actor.id, actorUsername: actor.username,
    entityType: "PERIOD_POST_UP", entityId: targetMonth,
    actionType: isBulk ? "BULK_POST_UP" : "POST_UP",
    restaurantId: ctx.restaurantId,
    summaryAr: `إغلاق وترحيل الفترة المخزنية لشهر ${targetMonth} (${closedPeriods.length} فرع) وترحيل الرصيد الختامي كافتتاحي للشهر القادم بواسطة ${actor.username}`,
    summaryEn: `Closed inventory period ${targetMonth} (${closedPeriods.length} branch) and rolled closing stock to next month opening by ${actor.username}`,
  });

  return NextResponse.json({ posted: true, periodMonth: targetMonth, closedPeriods, overrideWarnings: Boolean(overrideWarnings) });
}
