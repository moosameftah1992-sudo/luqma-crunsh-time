export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { desc, inArray } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { requirePermission, getTenantContext, resolveTargetBranchId } from "@/lib/session";
import { assertPeriodNotLocked } from "@/lib/period-lock";

export async function GET(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const { searchParams } = new URL(req.url);
  const ctx = await getTenantContext(actor, searchParams.get("restaurantId"));
  if (!ctx) return NextResponse.json({ sales: [] });

  const t = ctx.tables;
  if (ctx.allowedBranchIds === null) {
    const rows = await db.select().from(t.manualDailySales).orderBy(desc(t.manualDailySales.id)).limit(50);
    return NextResponse.json({ sales: rows });
  }

  const safeIds = ctx.allowedBranchIds.length > 0 ? ctx.allowedBranchIds : [-1];
  const rows = await db.select().from(t.manualDailySales).where(inArray(t.manualDailySales.branchId, safeIds)).orderBy(desc(t.manualDailySales.id)).limit(50);
  return NextResponse.json({ sales: rows });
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

  const talabatBhd = Number(body.talabatBhd || 0);
  const keetaBhd = Number(body.keetaBhd || 0);
  const jahezBhd = Number(body.jahezBhd || 0);
  const ahlanBhd = Number(body.ahlanBhd || 0);
  const cardBhd = Number(body.cardBhd || 0);
  const cashBhd = Number(body.cashBhd || 0);
  const totalSalesBhd = Number(body.totalSalesBhd || (talabatBhd + keetaBhd + jahezBhd + ahlanBhd + cardBhd + cashBhd));

  const talabatGuests = Number(body.talabatGuests || 0);
  const keetaGuests = Number(body.keetaGuests || 0);
  const jahezGuests = Number(body.jahezGuests || 0);
  const ahlanGuests = Number(body.ahlanGuests || 0);
  const cardGuests = Number(body.cardGuests || 0);
  const cashGuests = Number(body.cashGuests || 0);
  const totalGuests = talabatGuests + keetaGuests + jahezGuests + ahlanGuests + cardGuests + cashGuests;

  const businessDate = body.businessDate || new Date().toISOString().slice(0, 10);
  const lockErr = await assertPeriodNotLocked(t, branchId, businessDate);
  if (lockErr) return lockErr;

  const [created] = await db.insert(t.manualDailySales).values({
    restaurantId: ctx.restaurantId,
    branchId,
    businessDate,
    totalSalesBhd: totalSalesBhd.toFixed(3),
    totalGuests,
    talabatBhd: talabatBhd.toFixed(3), talabatGuests,
    keetaBhd: keetaBhd.toFixed(3), keetaGuests,
    jahezBhd: jahezBhd.toFixed(3), jahezGuests,
    ahlanBhd: ahlanBhd.toFixed(3), ahlanGuests,
    cardBhd: cardBhd.toFixed(3), cardGuests,
    cashBhd: cashBhd.toFixed(3), cashGuests,
    recordedBy: actor.username,
  }).returning();

  const dt = new Date(businessDate);
  await db.insert(t.salesForecastBuckets).values({
    branchId,
    businessDate,
    dayOfWeek: Number.isNaN(dt.getDay()) ? new Date().getDay() : dt.getDay(),
    hourSlot: 20,
    minuteSlot: 0,
    actualSalesBhd: totalSalesBhd.toFixed(3),
    guestCount: totalGuests,
    checkCount: Math.max(1, totalGuests),
    channel: "Manual Daily",
  });

  await db.insert(auditLogs).values({
    actorUserId: actor.id, actorUsername: actor.username,
    entityType: "MANUAL_SALES", entityId: String(created.id), actionType: "CREATE",
    restaurantId: ctx.restaurantId, branchId,
    summaryAr: `إدخال مبيعات يدوية لتاريخ ${businessDate} بإجمالي ${totalSalesBhd.toFixed(3)} BHD (${totalGuests} زبون) بواسطة ${actor.username}`,
    summaryEn: `Recorded manual sales for ${businessDate} totaling ${totalSalesBhd.toFixed(3)} BHD (${totalGuests} guests) by ${actor.username}`,
  });

  return NextResponse.json({ sale: created }, { status: 201 });
}
