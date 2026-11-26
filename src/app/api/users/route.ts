export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { users, auditLogs } from "@/db/schema";
import { hashPassword } from "@/lib/auth";
import { requirePermission, isSuperAdmin } from "@/lib/session";

export async function GET() {
  const guard = await requirePermission();
  if (guard.errorResponse) return guard.errorResponse;
  const { actor } = guard;

  const rows = isSuperAdmin(actor)
    ? await db.select().from(users).orderBy(desc(users.id))
    : actor.restaurantId
      ? await db.select().from(users).where(eq(users.restaurantId, actor.restaurantId)).orderBy(desc(users.id))
      : [];
  return NextResponse.json({ users: rows });
}

export async function POST(req: Request) {
  // ONLY Platform Admins (SUPER_ADMIN) can create new login accounts
  const guard = await requirePermission("canManageUsers", true);
  if (guard.errorResponse) return guard.errorResponse;
  const { actor } = guard;

  const body = await req.json();
  const requestedRole = body.role || "KITCHEN_STOCK_STAFF";

  let targetRestaurantId: number | null = null;
  if (requestedRole !== "SUPER_ADMIN") {
    targetRestaurantId = body.restaurantId ? Number(body.restaurantId) : null;
    if (!targetRestaurantId) {
      return NextResponse.json(
        { errorAr: "يجب اختيار المطعم التابع له هذا الحساب قبل الحفظ.", errorEn: "You must select the restaurant this account belongs to." },
        { status: 400 }
      );
    }
  }

  const passwordHash = await hashPassword(body.password || "Luqma@123");
  const [created] = await db.insert(users).values({
    username: body.username,
    email: body.email || `${body.username}@luqma-ops.bh`,
    fullNameAr: body.fullNameAr || body.username,
    fullNameEn: body.fullNameEn || body.username,
    passwordHash,
    posPin: body.posPin || "0000",
    role: requestedRole,
    isProtectedSuperAdmin: false,
    isActive: true,
    restaurantId: targetRestaurantId,
    branchIds: requestedRole === "SUPER_ADMIN" ? [] : (body.branchIds || (body.branchId ? [Number(body.branchId)] : [])),
    hourlyWageBhd: Number(body.hourlyWageBhd || 2.0).toFixed(3),
    primaryStation: body.primaryStation || "Prep",
    permissions: body.permissions || {
      canViewUnitCost: false, canViewBookQtyInCount: false, canApprovePO: false,
      canPostPeriod: false, canBulkPost: false, canOverrideAlerts: false,
      canManageUsers: false, canManageRestaurants: false, canManageBilling: false, canManagePOS: false,
    },
  }).returning();

  await db.insert(auditLogs).values({
    actorUserId: actor.id,
    actorUsername: actor.username,
    entityType: "USER",
    entityId: String(created.id),
    actionType: "CREATE",
    restaurantId: created.restaurantId,
    summaryAr: `إنشاء حساب دخول جديد (${created.role}) للمستخدم ${created.username} بواسطة ${actor.username}`,
    summaryEn: `Created login account (${created.role}) for ${created.username} by ${actor.username}`,
    afterSnapshot: { id: created.id, username: created.username, role: created.role, restaurantId: created.restaurantId },
  });
  return NextResponse.json({ user: created }, { status: 201 });
}
