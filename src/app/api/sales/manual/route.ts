export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";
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
    const rows = await db.select().from(t.manualDailySales).orderBy(desc(t.manualDailySales.id)).limit(100);
    return NextResponse.json({ sales: rows });
  }

  const safeIds = ctx.allowedBranchIds.length > 0 ? ctx.allowedBranchIds : [-1];
  const rows = await db
    .select()
    .from(t.manualDailySales)
    .where(inArray(t.manualDailySales.branchId, safeIds))
    .orderBy(desc(t.manualDailySales.id))
    .limit(100);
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
  const totalSalesBhd = Number(
    body.totalSalesBhd ?? talabatBhd + keetaBhd + jahezBhd + ahlanBhd + cardBhd + cashBhd
  );

  const talabatGuests = Number(body.talabatGuests || 0);
  const keetaGuests = Number(body.keetaGuests || 0);
  const jahezGuests = Number(body.jahezGuests || 0);
  const ahlanGuests = Number(body.ahlanGuests || 0);
  const cardGuests = Number(body.cardGuests || 0);
  const cashGuests = Number(body.cashGuests || 0);
  const totalGuests = talabatGuests + keetaGuests + jahezGuests + ahlanGuests + cardGuests + cashGuests;

  const businessDate = String(body.businessDate || "").slice(0, 10) || "2026-11-01";
  const lockErr = await assertPeriodNotLocked(t, branchId, businessDate);
  if (lockErr) return lockErr;

  const existingSameDate = await db
    .select()
    .from(t.manualDailySales)
    .where(and(eq(t.manualDailySales.branchId, branchId), eq(t.manualDailySales.businessDate, businessDate)))
    .limit(1);

  if (existingSameDate.length > 0) {
    return NextResponse.json(
      {
        error: `Sales for ${businessDate} already exist`,
        errorAr: `مبيعات تاريخ (${businessDate}) مسجلة مسبقاً؛ لا يمكن إدخال نفس التاريخ مرتين.`,
        errorEn: `Sales for (${businessDate}) are already recorded; duplicate dates are not allowed.`,
      },
      { status: 409 }
    );
  }

  const [created] = await db
    .insert(t.manualDailySales)
    .values({
      restaurantId: ctx.restaurantId,
      branchId,
      businessDate,
      totalSalesBhd: totalSalesBhd.toFixed(3),
      totalGuests,
      talabatBhd: talabatBhd.toFixed(3),
      talabatGuests,
      keetaBhd: keetaBhd.toFixed(3),
      keetaGuests,
      jahezBhd: jahezBhd.toFixed(3),
      jahezGuests,
      ahlanBhd: ahlanBhd.toFixed(3),
      ahlanGuests,
      cardBhd: cardBhd.toFixed(3),
      cardGuests,
      cashBhd: cashBhd.toFixed(3),
      cashGuests,
      recordedBy: actor.username,
    })
    .returning();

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
    actorUserId: actor.id,
    actorUsername: actor.username,
    entityType: "MANUAL_SALES",
    entityId: String(created.id),
    actionType: "CREATE",
    restaurantId: ctx.restaurantId,
    branchId,
    summaryAr: `إدخال مبيعات يدوية لتاريخ ${businessDate} بإجمالي ${totalSalesBhd.toFixed(3)} BHD (${totalGuests} زبون) بواسطة ${actor.username}`,
    summaryEn: `Recorded manual sales for ${businessDate} totaling ${totalSalesBhd.toFixed(3)} BHD (${totalGuests} guests) by ${actor.username}`,
  });

  return NextResponse.json({ sale: created }, { status: 201 });
}

export async function PATCH(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const body = await req.json();
  const saleId = Number(body.id);
  if (!saleId) {
    return NextResponse.json({ error: "Sale ID is required" }, { status: 400 });
  }

  const ctx = await getTenantContext(actor, body.restaurantId);
  if (!ctx) return NextResponse.json({ error: "Restaurant scope required" }, { status: 403 });
  const t = ctx.tables;

  const [existing] = await db.select().from(t.manualDailySales).where(eq(t.manualDailySales.id, saleId)).limit(1);
  if (!existing) {
    return NextResponse.json({ error: "Sales record not found" }, { status: 404 });
  }

  const businessDate = String(body.businessDate || existing.businessDate).slice(0, 10);
  const lockErr = await assertPeriodNotLocked(t, existing.branchId, businessDate);
  if (lockErr) return lockErr;

  const talabatBhd = body.talabatBhd !== undefined ? Number(body.talabatBhd || 0) : Number(existing.talabatBhd || 0);
  const keetaBhd = body.keetaBhd !== undefined ? Number(body.keetaBhd || 0) : Number(existing.keetaBhd || 0);
  const jahezBhd = body.jahezBhd !== undefined ? Number(body.jahezBhd || 0) : Number(existing.jahezBhd || 0);
  const ahlanBhd = body.ahlanBhd !== undefined ? Number(body.ahlanBhd || 0) : Number(existing.ahlanBhd || 0);
  const cardBhd = body.cardBhd !== undefined ? Number(body.cardBhd || 0) : Number(existing.cardBhd || 0);
  const cashBhd = body.cashBhd !== undefined ? Number(body.cashBhd || 0) : Number(existing.cashBhd || 0);
  const totalSalesBhd = Number(
    body.totalSalesBhd ?? talabatBhd + keetaBhd + jahezBhd + ahlanBhd + cardBhd + cashBhd
  );

  const talabatGuests = body.talabatGuests !== undefined ? Number(body.talabatGuests || 0) : Number(existing.talabatGuests || 0);
  const keetaGuests = body.keetaGuests !== undefined ? Number(body.keetaGuests || 0) : Number(existing.keetaGuests || 0);
  const jahezGuests = body.jahezGuests !== undefined ? Number(body.jahezGuests || 0) : Number(existing.jahezGuests || 0);
  const ahlanGuests = body.ahlanGuests !== undefined ? Number(body.ahlanGuests || 0) : Number(existing.ahlanGuests || 0);
  const cardGuests = body.cardGuests !== undefined ? Number(body.cardGuests || 0) : Number(existing.cardGuests || 0);
  const cashGuests = body.cashGuests !== undefined ? Number(body.cashGuests || 0) : Number(existing.cashGuests || 0);
  const totalGuests = talabatGuests + keetaGuests + jahezGuests + ahlanGuests + cardGuests + cashGuests;

  const [updated] = await db
    .update(t.manualDailySales)
    .set({
      businessDate,
      totalSalesBhd: totalSalesBhd.toFixed(3),
      totalGuests,
      talabatBhd: talabatBhd.toFixed(3),
      talabatGuests,
      keetaBhd: keetaBhd.toFixed(3),
      keetaGuests,
      jahezBhd: jahezBhd.toFixed(3),
      jahezGuests,
      ahlanBhd: ahlanBhd.toFixed(3),
      ahlanGuests,
      cardBhd: cardBhd.toFixed(3),
      cardGuests,
      cashBhd: cashBhd.toFixed(3),
      cashGuests,
    })
    .where(eq(t.manualDailySales.id, saleId))
    .returning();

  await db.insert(auditLogs).values({
    actorUserId: actor.id,
    actorUsername: actor.username,
    entityType: "MANUAL_SALES",
    entityId: String(updated.id),
    actionType: "UPDATE",
    restaurantId: ctx.restaurantId,
    branchId: existing.branchId,
    summaryAr: `تعديل مبيعات تاريخ ${businessDate} إلى ${totalSalesBhd.toFixed(3)} BHD بواسطة ${actor.username}`,
    summaryEn: `Updated sales for ${businessDate} to ${totalSalesBhd.toFixed(3)} BHD by ${actor.username}`,
  });

  return NextResponse.json({ sale: updated });
}

export async function DELETE(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const { searchParams } = new URL(req.url);
  const saleId = Number(searchParams.get("id"));
  if (!saleId) {
    return NextResponse.json({ error: "Sale ID is required" }, { status: 400 });
  }

  const ctx = await getTenantContext(actor, searchParams.get("restaurantId"));
  if (!ctx) return NextResponse.json({ error: "Restaurant scope required" }, { status: 403 });
  const t = ctx.tables;

  const [existing] = await db.select().from(t.manualDailySales).where(eq(t.manualDailySales.id, saleId)).limit(1);
  if (!existing) {
    return NextResponse.json({ error: "Sales record not found" }, { status: 404 });
  }

  const lockErr = await assertPeriodNotLocked(t, existing.branchId, existing.businessDate);
  if (lockErr) return lockErr;

  await db.delete(t.manualDailySales).where(eq(t.manualDailySales.id, saleId));

  await db.insert(auditLogs).values({
    actorUserId: actor.id,
    actorUsername: actor.username,
    entityType: "MANUAL_SALES",
    entityId: String(saleId),
    actionType: "DELETE",
    restaurantId: ctx.restaurantId,
    branchId: existing.branchId,
    summaryAr: `حذف سجل مبيعات تاريخ ${existing.businessDate} بواسطة ${actor.username}`,
    summaryEn: `Deleted sales record for ${existing.businessDate} by ${actor.username}`,
  });

  return NextResponse.json({ deleted: true, id: saleId });
}