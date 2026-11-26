export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { and, desc, eq, inArray, or } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { requirePermission, getTenantContext } from "@/lib/session";
import { assertPeriodNotLocked } from "@/lib/period-lock";

export async function GET(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const { searchParams } = new URL(req.url);
  const ctx = await getTenantContext(actor, searchParams.get("restaurantId"));
  if (!ctx) return NextResponse.json({ transfers: [], branches: [], products: [] });

  const t = ctx.tables;
  const branchFilter = ctx.allowedBranchIds !== null;
  const safeIds = ctx.allowedBranchIds && ctx.allowedBranchIds.length > 0 ? ctx.allowedBranchIds : [-1];

  const [rows, branchRows, productRows] = await Promise.all([
    branchFilter
      ? db.select().from(t.transfers).where(or(inArray(t.transfers.fromBranchId, safeIds), inArray(t.transfers.toBranchId, safeIds))).orderBy(desc(t.transfers.id))
      : db.select().from(t.transfers).orderBy(desc(t.transfers.id)),
    db.select().from(t.branches),
    db.select().from(t.companyProducts),
  ]);

  return NextResponse.json({ transfers: rows, branches: branchRows, products: productRows });
}

export async function POST(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const body = await req.json();
  const ctx = await getTenantContext(actor, body.restaurantId);
  if (!ctx) return NextResponse.json({ error: "Restaurant scope required" }, { status: 403 });
  const t = ctx.tables;

  const fromBranchId = Number(body.fromBranchId);
  const toBranchId = Number(body.toBranchId);
  const productId = Number(body.productId);
  const orderWeightKg = Number(body.orderWeightKg || 0);

  if (!fromBranchId || !toBranchId || !productId || orderWeightKg <= 0 || fromBranchId === toBranchId) {
    return NextResponse.json(
      { errorAr: "يرجى اختيار الفرع المرسل والمستلم والصنف والكمية بشكل صحيح.", errorEn: "Please select valid source branch, destination branch, product, and quantity." },
      { status: 400 }
    );
  }

  const lockErr = await assertPeriodNotLocked(t, toBranchId, new Date().toISOString().slice(0, 10));
  if (lockErr) return lockErr;

  const [created] = await db.insert(t.transfers).values({
    fromBranchId,
    toBranchId,
    productId,
    orderWeightKg: orderWeightKg.toFixed(3),
    fillWeightKg: orderWeightKg.toFixed(3),
    status: "REQUESTED",
  }).returning();

  await db.insert(auditLogs).values({
    actorUserId: actor.id, actorUsername: actor.username,
    entityType: "COMMISSARY_TRANSFER", entityId: String(created.id), actionType: "REQUEST",
    restaurantId: ctx.restaurantId, branchId: toBranchId,
    summaryAr: `طلب تحويل مخزني رقم #${created.id} بكمية ${orderWeightKg.toFixed(3)} بواسطة ${actor.username}`,
    summaryEn: `Requested commissary transfer #${created.id} for ${orderWeightKg.toFixed(3)} by ${actor.username}`,
  });

  return NextResponse.json({ transfer: created }, { status: 201 });
}

export async function PATCH(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const body = await req.json();
  const ctx = await getTenantContext(actor, body.restaurantId);
  if (!ctx) return NextResponse.json({ error: "Restaurant scope required" }, { status: 403 });
  const t = ctx.tables;

  const transferId = Number(body.transferId);
  const step = String(body.step || "").toUpperCase();

  const [tr] = await db.select().from(t.transfers).where(eq(t.transfers.id, transferId)).limit(1);
  if (!tr) return NextResponse.json({ error: "Transfer not found" }, { status: 404 });

  const lockErr = await assertPeriodNotLocked(t, tr.toBranchId, new Date().toISOString().slice(0, 10));
  if (lockErr) return lockErr;

  if (step === "APPROVE_DISPATCH" && tr.status === "REQUESTED") {
    const fillQty = Number(body.fillWeightKg ?? tr.orderWeightKg);

    const [fromLoc] = await db.select().from(t.locationProducts).where(and(eq(t.locationProducts.branchId, tr.fromBranchId), eq(t.locationProducts.productId, tr.productId))).limit(1);
    if (fromLoc) {
      const nextFrom = Math.max(0, Number(fromLoc.bookOnHandQty) - fillQty);
      await db.update(t.locationProducts).set({ bookOnHandQty: nextFrom.toFixed(3) }).where(eq(t.locationProducts.id, fromLoc.id));
    }

    const [toLoc] = await db.select().from(t.locationProducts).where(and(eq(t.locationProducts.branchId, tr.toBranchId), eq(t.locationProducts.productId, tr.productId))).limit(1);
    if (toLoc) {
      const nextTransit = Number(toLoc.inTransitQty) + fillQty;
      await db.update(t.locationProducts).set({ inTransitQty: nextTransit.toFixed(3) }).where(eq(t.locationProducts.id, toLoc.id));
    } else {
      await db.insert(t.locationProducts).values({
        branchId: tr.toBranchId, productId: tr.productId, bookOnHandQty: "0.000", inTransitQty: fillQty.toFixed(3),
      });
    }

    const [updated] = await db.update(t.transfers).set({
      fillWeightKg: fillQty.toFixed(3),
      status: "IN_TRANSIT",
    }).where(eq(t.transfers.id, tr.id)).returning();

    await db.insert(auditLogs).values({
      actorUserId: actor.id, actorUsername: actor.username,
      entityType: "COMMISSARY_TRANSFER", entityId: String(tr.id), actionType: "DISPATCH",
      restaurantId: ctx.restaurantId, branchId: tr.fromBranchId,
      summaryAr: `اعتماد وإرسال التحويل #${tr.id} بكمية فعلية ${fillQty.toFixed(3)} (قيد التوصيل) بواسطة ${actor.username}`,
      summaryEn: `Approved & dispatched transfer #${tr.id} with fill qty ${fillQty.toFixed(3)} (IN_TRANSIT) by ${actor.username}`,
    });

    return NextResponse.json({ transfer: updated });
  }

  if (step === "RECEIVE" && (tr.status === "IN_TRANSIT" || tr.status === "APPROVED")) {
    const receivedQty = Number(body.receivedWeightKg ?? tr.fillWeightKg);

    const [toLoc] = await db.select().from(t.locationProducts).where(and(eq(t.locationProducts.branchId, tr.toBranchId), eq(t.locationProducts.productId, tr.productId))).limit(1);
    if (toLoc) {
      const nextBook = Number(toLoc.bookOnHandQty) + receivedQty;
      const nextTransit = Math.max(0, Number(toLoc.inTransitQty) - Number(tr.fillWeightKg));
      await db.update(t.locationProducts).set({
        bookOnHandQty: nextBook.toFixed(3),
        inTransitQty: nextTransit.toFixed(3),
      }).where(eq(t.locationProducts.id, toLoc.id));
    } else {
      await db.insert(t.locationProducts).values({
        branchId: tr.toBranchId, productId: tr.productId, bookOnHandQty: receivedQty.toFixed(3), inTransitQty: "0.000",
      });
    }

    const [updated] = await db.update(t.transfers).set({
      fillWeightKg: receivedQty.toFixed(3),
      status: "RECEIVED",
    }).where(eq(t.transfers.id, tr.id)).returning();

    await db.insert(auditLogs).values({
      actorUserId: actor.id, actorUsername: actor.username,
      entityType: "COMMISSARY_TRANSFER", entityId: String(tr.id), actionType: "RECEIVE",
      restaurantId: ctx.restaurantId, branchId: tr.toBranchId,
      summaryAr: `استلام التحويل #${tr.id} بكمية ${receivedQty.toFixed(3)} وإضافته لرصيد الفرع المستلم بواسطة ${actor.username}`,
      summaryEn: `Received transfer #${tr.id} (${receivedQty.toFixed(3)}) and updated destination stock by ${actor.username}`,
    });

    return NextResponse.json({ transfer: updated });
  }

  return NextResponse.json({ error: "Invalid transfer workflow transition" }, { status: 400 });
}
