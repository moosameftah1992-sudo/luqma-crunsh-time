export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { requirePermission, getTenantContext, resolveTargetBranchId } from "@/lib/session";

export async function POST(req: Request) {
  const perm = await requirePermission("canManagePOS");
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const body = await req.json();
  const ctx = await getTenantContext(actor, body.restaurantId);
  if (!ctx) return NextResponse.json({ error: "Restaurant scope required" }, { status: 403 });
  const t = ctx.tables;

  const branchId = (await resolveTargetBranchId(actor, ctx.restaurantId, body.branchId)) || 1;

  const providerName = body.provider === "OTHER" && body.customProviderName
    ? String(body.customProviderName).trim()
    : (body.provider || "Foodics");

  const [created] = await db.insert(t.posIntegrations).values({
    branchId,
    provider: providerName,
    connectionMode: body.connectionMode || "API_POLLING",
    apiBaseUrl: body.apiBaseUrl || "",
    webhookSecret: body.webhookSecret || `whsec_${Date.now()}`,
    agentApiKey: body.apiKey || `agk_${Date.now()}`,
    syncIntervalMinutes: Number(body.syncIntervalMinutes || 15),
    isActive: true,
    lastSyncStatus: "SUCCESS",
  }).returning();

  await db.insert(auditLogs).values({
    actorUserId: actor.id, actorUsername: actor.username,
    entityType: "POS_INTEGRATION", entityId: String(created.id), actionType: "CREATE",
    restaurantId: ctx.restaurantId, branchId: created.branchId,
    summaryAr: `ربط نظام نقاط بيع (${created.provider}) عبر ${created.connectionMode} بواسطة ${actor.username}`,
    summaryEn: `Connected POS (${created.provider}) via ${created.connectionMode} by ${actor.username}`,
  });

  return NextResponse.json({ integration: created }, { status: 201 });
}
