export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { eq, desc, inArray } from "drizzle-orm";
import { db } from "@/db";
import { requirePermission, getTenantContext, resolveTargetBranchId } from "@/lib/session";

export async function GET(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const { searchParams } = new URL(req.url);
  const ctx = await getTenantContext(actor, searchParams.get("restaurantId"));
  if (!ctx) return NextResponse.json({ mappings: [], integrations: [], logs: [], templates: [], recipes: [] });

  const t = ctx.tables;
  const branchFilter = ctx.allowedBranchIds !== null;
  const safeIds = ctx.allowedBranchIds && ctx.allowedBranchIds.length > 0 ? ctx.allowedBranchIds : [-1];

  const [mappings, integrations, logs, templates, recipeRows] = await Promise.all([
    branchFilter
      ? db.select().from(t.posItemMappings).where(inArray(t.posItemMappings.branchId, safeIds)).orderBy(desc(t.posItemMappings.id))
      : db.select().from(t.posItemMappings).orderBy(desc(t.posItemMappings.id)),
    branchFilter
      ? db.select().from(t.posIntegrations).where(inArray(t.posIntegrations.branchId, safeIds)).orderBy(desc(t.posIntegrations.id))
      : db.select().from(t.posIntegrations).orderBy(desc(t.posIntegrations.id)),
    branchFilter
      ? db.select().from(t.posSyncLogs).where(inArray(t.posSyncLogs.branchId, safeIds)).orderBy(desc(t.posSyncLogs.id)).limit(30)
      : db.select().from(t.posSyncLogs).orderBy(desc(t.posSyncLogs.id)).limit(30),
    branchFilter
      ? db.select().from(t.posCsvTemplates).where(inArray(t.posCsvTemplates.branchId, safeIds)).orderBy(desc(t.posCsvTemplates.id))
      : db.select().from(t.posCsvTemplates).orderBy(desc(t.posCsvTemplates.id)),
    db.select().from(t.recipes),
  ]);
  return NextResponse.json({ mappings, integrations, logs, templates, recipes: recipeRows });
}

export async function PATCH(req: Request) {
  const perm = await requirePermission("canManagePOS");
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const body = await req.json();
  const { mappingId, recipeId, portionMultiplier, restaurantId } = body;
  const ctx = await getTenantContext(actor, restaurantId);
  if (!ctx) return NextResponse.json({ error: "Restaurant scope required" }, { status: 403 });
  const t = ctx.tables;

  const [existing] = await db.select().from(t.posItemMappings).where(eq(t.posItemMappings.id, Number(mappingId))).limit(1);
  if (!existing) return NextResponse.json({ error: "Mapping not found" }, { status: 404 });

  const [updated] = await db.update(t.posItemMappings).set({
    recipeId: Number(recipeId), portionMultiplier: Number(portionMultiplier || 1).toFixed(2), status: "MAPPED",
  }).where(eq(t.posItemMappings.id, existing.id)).returning();
  return NextResponse.json({ mapping: updated, theoreticalRecalculated: true });
}

export async function POST(req: Request) {
  const perm = await requirePermission("canManagePOS");
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const body = await req.json();
  const { type, branchId, templateName, columnMap, restaurantId } = body;
  const ctx = await getTenantContext(actor, restaurantId);
  if (!ctx) return NextResponse.json({ error: "Restaurant scope required" }, { status: 403 });
  const t = ctx.tables;

  const targetBranchId = (await resolveTargetBranchId(actor, ctx.restaurantId, branchId)) || 1;

  if (type === "SAVE_TEMPLATE") {
    const [tpl] = await db.insert(t.posCsvTemplates).values({ branchId: targetBranchId, templateName, columnMap }).returning();
    return NextResponse.json({ template: tpl }, { status: 201 });
  }
  return NextResponse.json({ ok: true });
}
