export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { restaurants } from "@/db/schema";
import { getTenantForRestaurantId, ensureCoreRestaurantColumns } from "@/db/tenant";
import { requirePermission, isSuperAdmin } from "@/lib/session";

export async function POST(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  if (!isSuperAdmin(actor)) {
    return NextResponse.json(
      { errorAr: "مرفوض: حسابك مقيد بمطعم واحد فقط.", errorEn: "Forbidden: Account is locked to its assigned restaurant." },
      { status: 403 }
    );
  }

  await ensureCoreRestaurantColumns();
  const body = await req.json();
  const restaurantId = Number(body.restaurantId);
  if (!restaurantId) {
    return NextResponse.json({ error: "restaurantId required" }, { status: 400 });
  }

  const [rest] = await db.select().from(restaurants).where(eq(restaurants.id, restaurantId)).limit(1);
  if (!rest) {
    return NextResponse.json({ error: "Restaurant not found" }, { status: 404 });
  }

  const tenant = await getTenantForRestaurantId(rest.id);
  const res = NextResponse.json({
    ok: true,
    activeRestaurant: tenant?.restaurant || rest,
    schemaName: tenant?.schemaName,
  });

  res.cookies.set("luqma_active_restaurant", String(rest.id), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });

  return res;
}
