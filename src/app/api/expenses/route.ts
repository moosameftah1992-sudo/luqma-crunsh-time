export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { requirePermission, getTenantContext } from "@/lib/session";

export async function GET(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const { searchParams } = new URL(req.url);
  const now = new Date();
  const targetMonth = searchParams.get("month") || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  const ctx = await getTenantContext(actor, searchParams.get("restaurantId"));
  if (!ctx) {
    return NextResponse.json({ month: targetMonth, expenses: [], commissions: { talabatPct: "25.00", keetaPct: "20.00", jahezPct: "22.00", ahlanPct: "20.00" } });
  }
  const t = ctx.tables;

  const [allExpenses, commRows] = await Promise.all([
    db.select().from(t.operatingExpenses).orderBy(desc(t.operatingExpenses.id)),
    db.select().from(t.deliveryCommissionSettings).limit(1),
  ]);

  const monthExpenses = allExpenses.filter((e) => e.expenseMonth === targetMonth);
  const commissions = commRows[0] || {
    restaurantId: ctx.restaurantId,
    talabatPct: "25.00",
    keetaPct: "20.00",
    jahezPct: "22.00",
    ahlanPct: "20.00",
  };

  return NextResponse.json({ month: targetMonth, expenses: monthExpenses, commissions });
}

export async function POST(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const body = await req.json();
  const ctx = await getTenantContext(actor, body.restaurantId);
  if (!ctx) return NextResponse.json({ error: "Restaurant scope required" }, { status: 403 });
  const t = ctx.tables;

  if (body.action === "SAVE_COMMISSIONS") {
    const existing = await db.select().from(t.deliveryCommissionSettings).limit(1);
    const payload = {
      talabatPct: Number(body.talabatPct ?? 25).toFixed(2),
      keetaPct: Number(body.keetaPct ?? 20).toFixed(2),
      jahezPct: Number(body.jahezPct ?? 22).toFixed(2),
      ahlanPct: Number(body.ahlanPct ?? 20).toFixed(2),
      updatedAt: new Date(),
    };
    const [saved] = existing[0]
      ? await db.update(t.deliveryCommissionSettings).set(payload).where(eq(t.deliveryCommissionSettings.id, existing[0].id)).returning()
      : await db.insert(t.deliveryCommissionSettings).values({ restaurantId: ctx.restaurantId, ...payload }).returning();

    await db.insert(auditLogs).values({
      actorUserId: actor.id, actorUsername: actor.username,
      entityType: "DELIVERY_COMMISSIONS", entityId: String(ctx.restaurantId), actionType: "UPDATE",
      restaurantId: ctx.restaurantId,
      summaryAr: `تحديث نسب عمولات تطبيقات التوصيل (طلبات ${saved.talabatPct}% · كيتا ${saved.keetaPct}% · جاهز ${saved.jahezPct}% · أهلاً ${saved.ahlanPct}%) بواسطة ${actor.username}`,
      summaryEn: `Updated delivery commissions (Talabat ${saved.talabatPct}%, Keeta ${saved.keetaPct}%, Jahez ${saved.jahezPct}%, Ahlan ${saved.ahlanPct}%) by ${actor.username}`,
    });
    return NextResponse.json({ commissions: saved });
  }

  const now = new Date();
  const expenseMonth = body.expenseMonth || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const [created] = await db.insert(t.operatingExpenses).values({
    restaurantId: ctx.restaurantId,
    branchId: body.branchId ? Number(body.branchId) : (actor.branchIds?.[0] || null),
    expenseMonth,
    costType: body.costType === "VARIABLE" ? "VARIABLE" : "FIXED",
    category: body.category || "Rent",
    description: body.description || "",
    amountBhd: Number(body.amountBhd || 0).toFixed(3),
    recordedBy: actor.username,
  }).returning();

  await db.insert(auditLogs).values({
    actorUserId: actor.id, actorUsername: actor.username,
    entityType: "OPERATING_EXPENSE", entityId: String(created.id), actionType: "CREATE",
    restaurantId: ctx.restaurantId,
    summaryAr: `إضافة مصروف (${created.costType} - ${created.category}) بقيمة ${created.amountBhd} BHD لشهر ${expenseMonth} بواسطة ${actor.username}`,
    summaryEn: `Added ${created.costType} expense (${created.category}) of ${created.amountBhd} BHD for ${expenseMonth} by ${actor.username}`,
  });

  return NextResponse.json({ expense: created }, { status: 201 });
}

export async function DELETE(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const { searchParams } = new URL(req.url);
  const id = Number(searchParams.get("id"));
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  const ctx = await getTenantContext(actor, searchParams.get("restaurantId"));
  if (!ctx) return NextResponse.json({ error: "Restaurant scope required" }, { status: 403 });
  const t = ctx.tables;

  const [target] = await db.select().from(t.operatingExpenses).where(eq(t.operatingExpenses.id, id)).limit(1);
  if (!target) return NextResponse.json({ error: "Not found" }, { status: 404 });

  await db.delete(t.operatingExpenses).where(eq(t.operatingExpenses.id, id));
  return NextResponse.json({ deleted: true, id });
}
