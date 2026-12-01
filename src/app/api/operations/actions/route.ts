export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { requirePermission, getTenantContext, resolveTargetBranchId } from "@/lib/session";
import { assertPeriodNotLocked } from "@/lib/period-lock";

const INITIAL_COUNT_MONTH = "2026-11";

function getNextMonthStr(ym: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(ym.trim());
  if (!m) return INITIAL_COUNT_MONTH;
  let y = Number(m[1]);
  let mo = Number(m[2]) + 1;
  if (mo > 12) {
    mo = 1;
    y += 1;
  }
  return `${y}-${String(mo).padStart(2, "0")}`;
}

export async function POST(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const body = await req.json();
  const { action } = body;

  const ctx = await getTenantContext(actor, body.restaurantId);
  if (!ctx) {
    return NextResponse.json({ error: "Restaurant scope required" }, { status: 403 });
  }
  const t = ctx.tables;
  const branchId = (await resolveTargetBranchId(actor, ctx.restaurantId, body.branchId)) || 1;

  if (action === "CLOSE_COUNT_MONTH") {
    const countMonth = String(body.countMonth || INITIAL_COUNT_MONTH);
    const nextMonth = getNextMonthStr(countMonth);

    const branchCounts = await db
      .select()
      .from(t.inventoryCounts)
      .where(eq(t.inventoryCounts.branchId, branchId))
      .orderBy(desc(t.inventoryCounts.id));

    const monthCounts = branchCounts.filter((c) => (c.countType || "").includes(countMonth));
    const latestByProduct = new Map<number, string>();
    for (const row of monthCounts) {
      if (!latestByProduct.has(row.productId)) {
        latestByProduct.set(row.productId, String(row.physicalQty || "0.000"));
      }
    }

    const openingBalances: Record<number, string> = {};
    latestByProduct.forEach((qty, prodId) => {
      openingBalances[prodId] = qty;
    });

    await db.insert(auditLogs).values({
      actorUserId: actor.id,
      actorUsername: actor.username,
      entityType: "INVENTORY_COUNT_MONTH",
      entityId: `${branchId}:${countMonth}`,
      actionType: "CLOSE",
      restaurantId: ctx.restaurantId,
      branchId,
      summaryAr: `إغلاق واعتماد جرد شهر (${countMonth}) وترحيل رصيده الختامي كرصيد افتتاحي لشهر (${nextMonth}) بواسطة ${actor.username}`,
      summaryEn: `[OPEN_BAL:${branchId}:${nextMonth}:${JSON.stringify(openingBalances)}] Closed & approved count for (${countMonth}) -> opening for (${nextMonth})`,
    });

    return NextResponse.json({ closed: true, countMonth, nextMonth, openingBalances });
  }

  if (action === "CREATE_PO") {
    const poPerm = await requirePermission("canApprovePO");
    if (poPerm.errorResponse) return poPerm.errorResponse;
    const [po] = await db
      .insert(t.purchaseOrders)
      .values({
        poNumber: `PO-2026-${Math.floor(1000 + Math.random() * 9000)}`,
        branchId,
        supplierId: Number(body.supplierId || 1),
        status: "APPROVED",
        totalBhd: Number(body.totalBhd || 92.5).toFixed(3),
        notes: body.notes || "Dynamic Par Suggested Order",
      })
      .returning();
    await db.insert(auditLogs).values({
      actorUserId: actor.id,
      actorUsername: actor.username,
      entityType: "PURCHASE_ORDER",
      entityId: String(po.id),
      actionType: "CREATE",
      restaurantId: ctx.restaurantId,
      branchId: po.branchId,
      summaryAr: `إنشاء أمر شراء ${po.poNumber}`,
      summaryEn: `Created PO ${po.poNumber}`,
    });
    return NextResponse.json({ po }, { status: 201 });
  }

  if (action === "LOG_WASTE") {
    const [row] = await db
      .insert(t.wasteLogs)
      .values({
        branchId,
        productId: Number(body.productId || 1),
        reasonCode: body.reasonCode || "Overproduction",
        quantity: Number(body.quantity || 1).toFixed(3),
        costImpactBhd: Number(body.costImpactBhd || 1.85).toFixed(3),
      })
      .returning();
    await db.insert(auditLogs).values({
      actorUserId: actor.id,
      actorUsername: actor.username,
      entityType: "WASTE",
      entityId: String(row.id),
      actionType: "CREATE",
      restaurantId: ctx.restaurantId,
      branchId: row.branchId,
      summaryAr: `تسجيل هدر (${row.reasonCode})`,
      summaryEn: `Logged waste (${row.reasonCode})`,
    });
    return NextResponse.json({ waste: row }, { status: 201 });
  }

  if (action === "SUBMIT_BATCH_COUNT") {
    const countLabel = String(body.countType || "MONTHLY");
    const periodInfo = String(body.periodLabel || INITIAL_COUNT_MONTH);
    const lockDateRef = /^\d{4}-\d{2}$/.test(periodInfo) ? `${periodInfo}-01` : `${INITIAL_COUNT_MONTH}-01`;
    const lockErr = await assertPeriodNotLocked(t, branchId, lockDateRef);
    if (lockErr) return lockErr;

    const closeLogs = await db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.restaurantId, ctx.restaurantId),
          eq(auditLogs.branchId, branchId),
          eq(auditLogs.entityType, "INVENTORY_COUNT_MONTH"),
          eq(auditLogs.entityId, `${branchId}:${periodInfo}`)
        )
      )
      .orderBy(desc(auditLogs.id));

    let carriedOpeningMap: Record<string, string> = {};
    if (closeLogs.length > 0) {
      const m = /\[OPEN_BAL:[^:]+:[^:]+:(\{.*?\})\]/.exec(closeLogs[0].summaryEn || "");
      if (m) {
        try {
          carriedOpeningMap = JSON.parse(m[1]) as Record<string, string>;
        } catch {
          carriedOpeningMap = {};
        }
      }
    }

    const entries: { productId: number; physicalQty: number; unitCostBhd: number; bookQty?: number }[] = body.entries || [];
    const created = [];
    for (const ent of entries) {
      const carriedBook = carriedOpeningMap[String(ent.productId)];
      const book = Number(ent.bookQty ?? (carriedBook !== undefined ? carriedBook : 20));
      const phys = Number(ent.physicalQty ?? 0);
      const varQty = phys - book;
      const varVal = varQty * Number(ent.unitCostBhd || 1);
      const [row] = await db
        .insert(t.inventoryCounts)
        .values({
          branchId,
          productId: Number(ent.productId),
          countType: `${countLabel}${periodInfo ? ` (${periodInfo})` : ""}`.slice(0, 30),
          bookQty: book.toFixed(3),
          physicalQty: phys.toFixed(3),
          varianceQty: varQty.toFixed(3),
          varianceValueBhd: varVal.toFixed(3),
        })
        .returning();
      created.push(row);
    }
    await db.insert(auditLogs).values({
      actorUserId: actor.id,
      actorUsername: actor.username,
      entityType: "INVENTORY_COUNT",
      entityId: countLabel,
      actionType: "BATCH_COUNT",
      restaurantId: ctx.restaurantId,
      branchId,
      summaryAr: `حفظ قائمة الجرد الفعلي (${countLabel} ${periodInfo}) لعدد ${created.length} أصناف بواسطة ${actor.username}`,
      summaryEn: `Saved physical count sheet (${countLabel} ${periodInfo}) for ${created.length} items by ${actor.username}`,
    });
    return NextResponse.json({ saved: created.length, counts: created }, { status: 201 });
  }

  if (action === "SUBMIT_COUNT") {
    const book = Number(body.bookQty || 20);
    const phys = Number(body.physicalQty || 0);
    const varQty = phys - book;
    const varVal = varQty * Number(body.unitCostBhd || 1.85);
    const [row] = await db
      .insert(t.inventoryCounts)
      .values({
        branchId,
        productId: Number(body.productId || 1),
        countType: body.countType || "CYCLE",
        bookQty: book.toFixed(3),
        physicalQty: phys.toFixed(3),
        varianceQty: varQty.toFixed(3),
        varianceValueBhd: varVal.toFixed(3),
      })
      .returning();
    return NextResponse.json({ count: row }, { status: 201 });
  }

  if (action === "EXECUTE_PREP") {
    const [row] = await db
      .insert(t.prepBatches)
      .values({
        branchId,
        recipeId: Number(body.recipeId || 2),
        batchCount: Number(body.batchCount || 1).toFixed(2),
        totalCostBhd: Number(body.totalCostBhd || 4.5).toFixed(3),
      })
      .returning();
    return NextResponse.json({ prep: row }, { status: 201 });
  }

  if (action === "BUMP_KDS") {
    const [ticket] = await db
      .update(t.kdsTickets)
      .set({ status: body.recall ? "IN_PROGRESS" : "BUMPED" })
      .where(eq(t.kdsTickets.id, Number(body.ticketId)))
      .returning();
    return NextResponse.json({ ticket });
  }

  if (action === "SEND_SMS") {
    const [sms] = await db
      .insert(t.guestSmsLogs)
      .values({
        branchId,
        guestPhone: body.guestPhone || "+973 39001122",
        direction: "OUTBOUND",
        message: body.message,
      })
      .returning();
    return NextResponse.json({ sms }, { status: 201 });
  }

  if (action === "DECIDE_SHIFT_REQUEST") {
    const [reqRow] = await db
      .update(t.shiftRequests)
      .set({ status: body.status || "APPROVED" })
      .where(eq(t.shiftRequests.id, Number(body.requestId)))
      .returning();
    return NextResponse.json({ shiftRequest: reqRow });
  }

  if (action === "COMPLETE_CHECKLIST") {
    const [chk] = await db
      .update(t.checklists)
      .set({
        status: "COMPLETED",
        tempReadingC: body.tempReadingC ? String(body.tempReadingC) : null,
        correctiveAction: body.correctiveAction || null,
        completedAt: new Date(),
      })
      .where(eq(t.checklists.id, Number(body.checklistId)))
      .returning();
    return NextResponse.json({ checklist: chk });
  }

  if (action === "LOG_SAFE") {
    const open = Number(body.openingBalanceBhd || 250);
    const drops = Number(body.cashDropsBhd || 0);
    const payouts = Number(body.payoutsBhd || 0);
    const [log] = await db
      .insert(t.safeLogs)
      .values({
        branchId,
        businessDate: body.businessDate || `${INITIAL_COUNT_MONTH}-01`,
        openingBalanceBhd: open.toFixed(3),
        cashDropsBhd: drops.toFixed(3),
        payoutsBhd: payouts.toFixed(3),
        closingBalanceBhd: (open + drops - payouts).toFixed(3),
        varianceBhd: "0.000",
      })
      .returning();
    return NextResponse.json({ safeLog: log }, { status: 201 });
  }

  return NextResponse.json({ ok: true });
}