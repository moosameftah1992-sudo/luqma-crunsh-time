export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { restaurants, tenantSubscriptions, auditLogs } from "@/db/schema";
import { buildTenantSchemaName, provisionTenantSchema, ensureCoreRestaurantColumns } from "@/db/tenant";
import { requirePermission, isSuperAdmin, getTenantContext } from "@/lib/session";

export async function GET() {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  await ensureCoreRestaurantColumns();
  const ctx = await getTenantContext(actor);

  if (isSuperAdmin(actor)) {
    const rests = await db.select().from(restaurants).orderBy(desc(restaurants.id));
    const brs = ctx ? await db.select().from(ctx.tables.branches).orderBy(desc(ctx.tables.branches.id)) : [];
    return NextResponse.json({ restaurants: rests, branches: brs, activeRestaurantId: ctx?.restaurantId ?? null });
  }

  if (!ctx) return NextResponse.json({ restaurants: [], branches: [] });
  const brs = await db.select().from(ctx.tables.branches).orderBy(desc(ctx.tables.branches.id));
  return NextResponse.json({ restaurants: [ctx.restaurant], branches: brs, activeRestaurantId: ctx.restaurantId });
}

export async function POST(req: Request) {
  const perm = await requirePermission("canManageRestaurants", true);
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  await ensureCoreRestaurantColumns();
  const body = await req.json();
  const code = body.code || `REST-${Date.now().toString().slice(-4)}`;

  const [created] = await db.insert(restaurants).values({
    code,
    nameAr: body.nameAr,
    nameEn: body.nameEn,
    crNumber: body.crNumber || "",
    vatNumber: body.vatNumber || "",
    logoUrl: body.logoUrl || null,
    status: body.status || "TRIAL",
    baseCurrency: body.baseCurrency || "BHD",
    periodCycle: body.periodCycle || "WEEKLY",
    timezone: body.timezone || "Asia/Bahrain",
  }).returning();

  // Provision dedicated PostgreSQL schema immediately for this restaurant
  const schemaName = buildTenantSchemaName(created.id, created.code);
  const [withSchema] = await db
    .update(restaurants)
    .set({ schemaName })
    .where(eq(restaurants.id, created.id))
    .returning();

  const tenantTables = await provisionTenantSchema(created.id, schemaName);

  const now = new Date();
  await db.insert(tenantSubscriptions).values({
    restaurantId: created.id,
    planId: Number(body.planId || 1),
    billingCycle: "MONTHLY",
    status: "TRIAL",
    startDate: now,
    nextRenewalDate: new Date(now.getTime() + 14 * 86400000),
    autoRenew: true,
  });

  // Always create main branch inside the new restaurant's isolated schema
  await db.insert(tenantTables.branches).values({
    restaurantId: created.id,
    code: `${created.code}-01`,
    nameAr: body.defaultBranchNameAr || "الفرع الرئيسي",
    nameEn: body.defaultBranchNameEn || "Main Branch",
    governorate: body.governorate || "Capital",
    blindCountEnabled: true,
  });

  await db.insert(auditLogs).values({
    actorUserId: actor.id,
    actorUsername: actor.username,
    entityType: "RESTAURANT",
    entityId: String(created.id),
    actionType: "CREATE",
    restaurantId: created.id,
    afterSnapshot: withSchema || created,
    summaryAr: `إنشاء حساب مطعم جديد مع قاعدة جداول مستقلة (${schemaName}): ${created.nameAr}`,
    summaryEn: `Created restaurant with isolated schema (${schemaName}): ${created.nameEn}`,
  });
  return NextResponse.json({ restaurant: withSchema || created, schemaName }, { status: 201 });
}

export async function PATCH(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  await ensureCoreRestaurantColumns();
  const body = await req.json();
  const ctx = await getTenantContext(actor, body.restaurantId);
  if (!ctx) {
    return NextResponse.json(
      { errorAr: "لم يتم تحديد المطعم المطلوب تحديثه.", errorEn: "Target restaurant is required." },
      { status: 400 }
    );
  }

  if (typeof body.logoUrl === "string" && body.logoUrl.length > 2_000_000) {
    return NextResponse.json(
      { errorAr: "حجم الشعار كبير جداً، يرجى اختيار صورة أصغر.", errorEn: "Logo image is too large." },
      { status: 400 }
    );
  }

  const updateFields: Partial<typeof restaurants.$inferInsert> = {};
  if (body.logoUrl !== undefined) updateFields.logoUrl = body.logoUrl || null;
  if (typeof body.crNumber === "string") updateFields.crNumber = body.crNumber.trim();
  if (typeof body.nameAr === "string" && body.nameAr.trim()) updateFields.nameAr = body.nameAr.trim();
  if (typeof body.nameEn === "string" && body.nameEn.trim()) updateFields.nameEn = body.nameEn.trim();

  const [updated] = await db
    .update(restaurants)
    .set(updateFields)
    .where(eq(restaurants.id, ctx.restaurantId))
    .returning();

  if (!updated) {
    return NextResponse.json({ error: "Restaurant not found" }, { status: 404 });
  }

  await db.insert(auditLogs).values({
    actorUserId: actor.id,
    actorUsername: actor.username,
    entityType: "RESTAURANT",
    entityId: String(updated.id),
    actionType: "UPDATE",
    restaurantId: updated.id,
    summaryAr: `تحديث شعار/بيانات المطعم: ${updated.nameAr} (س.ت: ${updated.crNumber || "—"})`,
    summaryEn: `Updated logo/profile for restaurant: ${updated.nameEn} (CR: ${updated.crNumber || "—"})`,
  });

  return NextResponse.json({ restaurant: updated });
}
