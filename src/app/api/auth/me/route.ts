export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { restaurants } from "@/db/schema";
import { ensureCoreRestaurantColumns } from "@/db/tenant";
import { getSessionActor, getTenantContext, isSuperAdmin } from "@/lib/session";

export async function GET() {
  const actor = await getSessionActor();
  if (!actor) {
    return NextResponse.json({ authenticated: false, user: null }, { status: 401 });
  }

  await ensureCoreRestaurantColumns();
  const ctx = await getTenantContext(actor);

  let restaurantNameAr = "لا يوجد مطعم مسجل";
  let restaurantNameEn = "No Restaurant Registered";
  let restaurantCrNumber = "";
  let restaurantLogoUrl: string | null = null;
  let activeRestaurantId: number | null = null;
  let schemaName = "";
  let branchNameAr = "الفرع الرئيسي";
  let branchNameEn = "Main Branch";

  if (ctx) {
    activeRestaurantId = ctx.restaurant.id;
    schemaName = ctx.schemaName;
    restaurantNameAr = ctx.restaurant.nameAr;
    restaurantNameEn = ctx.restaurant.nameEn;
    restaurantCrNumber = ctx.restaurant.crNumber || "";
    restaurantLogoUrl = ctx.restaurant.logoUrl || null;

    const tenantBranches = await db.select().from(ctx.tables.branches);
    const matchedBranch = actor.branchIds?.[0]
      ? tenantBranches.find((b) => b.id === actor.branchIds[0])
      : tenantBranches[0];
    if (matchedBranch) {
      branchNameAr = matchedBranch.nameAr;
      branchNameEn = matchedBranch.nameEn;
    } else if (isSuperAdmin(actor)) {
      branchNameAr = "جميع فروع المطعم";
      branchNameEn = "All Restaurant Branches";
    }
  }

  const allRestaurants = isSuperAdmin(actor)
    ? await db.select().from(restaurants).orderBy(asc(restaurants.id))
    : ctx
      ? [ctx.restaurant]
      : [];

  return NextResponse.json({
    authenticated: true,
    user: {
      ...actor,
      activeRestaurantId,
      schemaName,
      restaurantNameAr,
      restaurantNameEn,
      restaurantCrNumber,
      restaurantLogoUrl,
      branchNameAr,
      branchNameEn,
      allRestaurants,
    },
  });
}
