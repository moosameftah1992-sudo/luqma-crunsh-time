export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { requirePermission, getTenantContext } from "@/lib/session";

export async function GET(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const { searchParams } = new URL(req.url);
  const ctx = await getTenantContext(actor, searchParams.get("restaurantId"));
  if (!ctx) return NextResponse.json({ apiKeys: [] });

  const keys = await db.select().from(ctx.tables.apiKeys).orderBy(desc(ctx.tables.apiKeys.id));
  return NextResponse.json({ apiKeys: keys });
}

export async function POST(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const { label, scopes, restaurantId } = await req.json();
  const ctx = await getTenantContext(actor, restaurantId);
  if (!ctx) return NextResponse.json({ error: "Restaurant scope required" }, { status: 403 });

  const [created] = await db.insert(ctx.tables.apiKeys).values({
    restaurantId: ctx.restaurantId,
    label: label || "New Integration Key",
    keyPrefix: `lq_live_${Math.random().toString(36).slice(2, 10)}...`,
    scopes: scopes || ["sales:read", "inventory:read", "gl:export"],
  }).returning();
  return NextResponse.json({ apiKey: created }, { status: 201 });
}
