import { cookies } from "next/headers";
import { asc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { users, restaurants } from "@/db/schema";
import { getTenantForRestaurantId, TenantTables, ensureCoreRestaurantColumns } from "@/db/tenant";
import { verifySessionToken, UserPermissions } from "@/lib/auth";

export interface AuthenticatedActor {
  id: number;
  username: string;
  fullNameAr: string;
  fullNameEn: string;
  role: string;
  isProtectedSuperAdmin: boolean;
  restaurantId: number | null;
  branchIds: number[];
  permissions: UserPermissions;
}

export function isSuperAdmin(actor: AuthenticatedActor): boolean {
  return actor.role === "SUPER_ADMIN" || actor.isProtectedSuperAdmin;
}

export async function getSessionActor(): Promise<AuthenticatedActor | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get("luqma_session")?.value;
  if (!token) return null;

  const session = await verifySessionToken(token);
  if (!session) return null;

  const [user] = await db.select().from(users).where(eq(users.id, session.id)).limit(1);
  if (!user || !user.isActive) return null;

  return {
    id: user.id,
    username: user.username,
    fullNameAr: user.fullNameAr,
    fullNameEn: user.fullNameEn,
    role: user.role,
    isProtectedSuperAdmin: user.isProtectedSuperAdmin,
    restaurantId: user.restaurantId,
    branchIds: user.branchIds || [],
    permissions: user.permissions,
  };
}

export async function requirePermission(
  permissionKey?: keyof UserPermissions,
  requireSuperAdminOnly = false
): Promise<{ actor: AuthenticatedActor; errorResponse?: undefined } | { actor?: undefined; errorResponse: NextResponse }> {
  const actor = await getSessionActor();
  if (!actor) {
    return {
      errorResponse: NextResponse.json({ error: "Unauthorized / غير مصرح" }, { status: 401 }),
    };
  }

  if (actor.isProtectedSuperAdmin) return { actor };

  if (requireSuperAdminOnly && !isSuperAdmin(actor)) {
    return {
      errorResponse: NextResponse.json(
        {
          errorAr: "مرفوض (403): هذه العملية حصرية لحسابات المدير العام للمنصة (SUPER_ADMIN).",
          errorEn: "403 Forbidden: This action is restricted to Platform Super Admin accounts.",
        },
        { status: 403 }
      ),
    };
  }

  if (permissionKey && !actor.permissions?.[permissionKey]) {
    return {
      errorResponse: NextResponse.json(
        {
          errorAr: `مرفوض (403): لا تملك الصلاحية المطلوبة (${permissionKey}).`,
          errorEn: `403 Forbidden: Missing required permission (${permissionKey}).`,
        },
        { status: 403 }
      ),
    };
  }

  return { actor };
}

export async function requireBranchManagerOrRoot(): Promise<
  { actor: AuthenticatedActor; errorResponse?: undefined } | { actor?: undefined; errorResponse: NextResponse }
> {
  const actor = await getSessionActor();
  if (!actor) {
    return {
      errorResponse: NextResponse.json({ error: "Unauthorized / غير مصرح" }, { status: 401 }),
    };
  }
  if (!actor.isProtectedSuperAdmin && actor.role !== "BRANCH_MANAGER") {
    return {
      errorResponse: NextResponse.json(
        {
          errorAr: "مرفوض (403): صلاحية التعديل والحذف حصرية لمدير الفرع (BRANCH_MANAGER) فقط.",
          errorEn: "403 Forbidden: Edit and Delete actions are restricted exclusively to Branch Managers.",
        },
        { status: 403 }
      ),
    };
  }
  return { actor };
}

export async function resolveTargetRestaurantId(
  actor: AuthenticatedActor,
  requestedId?: number | string | null
): Promise<number | null> {
  await ensureCoreRestaurantColumns();
  if (!isSuperAdmin(actor)) {
    return actor.restaurantId ?? null;
  }

  if (requestedId && Number(requestedId) > 0) {
    const [found] = await db
      .select({ id: restaurants.id })
      .from(restaurants)
      .where(eq(restaurants.id, Number(requestedId)))
      .limit(1);
    if (found) return found.id;
  }

  try {
    const cookieStore = await cookies();
    const cookieRestId = Number(cookieStore.get("luqma_active_restaurant")?.value || 0);
    if (cookieRestId > 0) {
      const [foundCookie] = await db
        .select({ id: restaurants.id })
        .from(restaurants)
        .where(eq(restaurants.id, cookieRestId))
        .limit(1);
      if (foundCookie) return foundCookie.id;
    }
  } catch {
    // Outside request context
  }

  const [first] = await db.select({ id: restaurants.id }).from(restaurants).orderBy(asc(restaurants.id)).limit(1);
  return first ? first.id : null;
}

export interface TenantContext {
  restaurant: typeof restaurants.$inferSelect & { schemaName: string };
  restaurantId: number;
  schemaName: string;
  tables: TenantTables;
  allowedBranchIds: number[] | null;
}

export async function getTenantContext(
  actor: AuthenticatedActor,
  requestedRestaurantId?: number | string | null
): Promise<TenantContext | null> {
  const restaurantId = await resolveTargetRestaurantId(actor, requestedRestaurantId);
  if (!restaurantId) return null;

  const tenant = await getTenantForRestaurantId(restaurantId);
  if (!tenant) return null;

  let allowedBranchIds: number[] | null = null;
  if (!isSuperAdmin(actor)) {
    const tenantBranches = await db
      .select({ id: tenant.tables.branches.id })
      .from(tenant.tables.branches);
    const tenantBranchIds = tenantBranches.map((b) => b.id);

    if (actor.role === "CORPORATE_ADMIN") {
      allowedBranchIds = tenantBranchIds;
    } else {
      const assigned = actor.branchIds || [];
      allowedBranchIds = assigned.length === 0
        ? tenantBranchIds
        : assigned.filter((id) => tenantBranchIds.includes(id));
    }
  }

  return {
    restaurant: tenant.restaurant,
    restaurantId: tenant.restaurant.id,
    schemaName: tenant.schemaName,
    tables: tenant.tables,
    allowedBranchIds,
  };
}

export async function getAllowedBranchIds(
  actor: AuthenticatedActor,
  requestedRestaurantId?: number | string | null
): Promise<number[] | null> {
  const ctx = await getTenantContext(actor, requestedRestaurantId);
  if (!ctx) return isSuperAdmin(actor) ? null : [];
  return ctx.allowedBranchIds;
}

export async function resolveTargetBranchId(
  actor: AuthenticatedActor,
  restaurantId: number | null,
  requestedBranchId?: number | string | null
): Promise<number | null> {
  const ctx = await getTenantContext(actor, restaurantId);
  if (!ctx) return null;

  const tenantBranches = await db
    .select({ id: ctx.tables.branches.id })
    .from(ctx.tables.branches)
    .orderBy(asc(ctx.tables.branches.id));
  const tenantBranchIds = tenantBranches.map((b) => b.id);

  if (requestedBranchId && Number(requestedBranchId) > 0) {
    const reqNum = Number(requestedBranchId);
    if (ctx.allowedBranchIds === null) {
      if (tenantBranchIds.includes(reqNum)) return reqNum;
    } else if (ctx.allowedBranchIds.includes(reqNum)) {
      return reqNum;
    }
  }

  if (ctx.allowedBranchIds && ctx.allowedBranchIds.length > 0) {
    return ctx.allowedBranchIds[0];
  }
  return tenantBranchIds[0] ?? null;
}
