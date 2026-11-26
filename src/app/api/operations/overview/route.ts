export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { restaurants, auditLogs } from "@/db/schema";
import { requirePermission, isSuperAdmin, getTenantContext } from "@/lib/session";

async function safe<T>(promise: Promise<T>, fallback: T): Promise<T> {
  try {
    return await promise;
  } catch (err) {
    console.error("[overview safeQuery fallback]:", err);
    return fallback;
  }
}

export async function GET(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const { searchParams } = new URL(req.url);
  const ctx = await getTenantContext(actor, searchParams.get("restaurantId"));

  if (!ctx) {
    return NextResponse.json({
      tenantScope: "NONE",
      restaurants: [], branches: [], products: [], recipes: [],
      purchaseOrders: [], counts: [], waste: [], transfers: [], shifts: [], shiftRequests: [],
      checklists: [], kdsTickets: [], guestSmsLogs: [], lmsCourses: [],
      safeLogs: [], apiKeys: [], auditLogs: [],
    });
  }

  const t = ctx.tables;
  const allRestRows = isSuperAdmin(actor)
    ? await safe(db.select().from(restaurants).orderBy(asc(restaurants.id)), [ctx.restaurant])
    : [ctx.restaurant];

  const branchFilter = ctx.allowedBranchIds !== null;
  const safeBranchIds = ctx.allowedBranchIds && ctx.allowedBranchIds.length > 0 ? ctx.allowedBranchIds : [-1];

  const [
    branchRows, products, recipeRows, pos, counts,
    waste, transferRows, shifts, reqs, checklistRows, tickets, sms, courses, safeRows, keys, logs,
  ] = await Promise.all([
    branchFilter
      ? safe(db.select().from(t.branches).where(inArray(t.branches.id, safeBranchIds)).orderBy(desc(t.branches.id)), [])
      : safe(db.select().from(t.branches).orderBy(desc(t.branches.id)), []),
    safe(db.select().from(t.companyProducts).orderBy(desc(t.companyProducts.id)), []),
    safe(db.select().from(t.recipes).orderBy(desc(t.recipes.id)), []),
    branchFilter
      ? safe(db.select().from(t.purchaseOrders).where(inArray(t.purchaseOrders.branchId, safeBranchIds)).orderBy(desc(t.purchaseOrders.id)), [])
      : safe(db.select().from(t.purchaseOrders).orderBy(desc(t.purchaseOrders.id)), []),
    branchFilter
      ? safe(db.select().from(t.inventoryCounts).where(inArray(t.inventoryCounts.branchId, safeBranchIds)).orderBy(desc(t.inventoryCounts.id)), [])
      : safe(db.select().from(t.inventoryCounts).orderBy(desc(t.inventoryCounts.id)), []),
    branchFilter
      ? safe(db.select().from(t.wasteLogs).where(inArray(t.wasteLogs.branchId, safeBranchIds)).orderBy(desc(t.wasteLogs.id)), [])
      : safe(db.select().from(t.wasteLogs).orderBy(desc(t.wasteLogs.id)), []),
    branchFilter
      ? safe(db.select().from(t.transfers).where(inArray(t.transfers.toBranchId, safeBranchIds)).orderBy(desc(t.transfers.id)), [])
      : safe(db.select().from(t.transfers).orderBy(desc(t.transfers.id)), []),
    branchFilter
      ? safe(db.select().from(t.laborShifts).where(inArray(t.laborShifts.branchId, safeBranchIds)).orderBy(desc(t.laborShifts.id)), [])
      : safe(db.select().from(t.laborShifts).orderBy(desc(t.laborShifts.id)), []),
    branchFilter
      ? safe(db.select().from(t.shiftRequests).where(inArray(t.shiftRequests.branchId, safeBranchIds)).orderBy(desc(t.shiftRequests.id)), [])
      : safe(db.select().from(t.shiftRequests).orderBy(desc(t.shiftRequests.id)), []),
    branchFilter
      ? safe(db.select().from(t.checklists).where(inArray(t.checklists.branchId, safeBranchIds)).orderBy(desc(t.checklists.id)), [])
      : safe(db.select().from(t.checklists).orderBy(desc(t.checklists.id)), []),
    branchFilter
      ? safe(db.select().from(t.kdsTickets).where(inArray(t.kdsTickets.branchId, safeBranchIds)).orderBy(desc(t.kdsTickets.id)), [])
      : safe(db.select().from(t.kdsTickets).orderBy(desc(t.kdsTickets.id)), []),
    branchFilter
      ? safe(db.select().from(t.guestSmsLogs).where(inArray(t.guestSmsLogs.branchId, safeBranchIds)).orderBy(desc(t.guestSmsLogs.id)), [])
      : safe(db.select().from(t.guestSmsLogs).orderBy(desc(t.guestSmsLogs.id)), []),
    safe(db.select().from(t.lmsCourses).orderBy(desc(t.lmsCourses.id)), []),
    branchFilter
      ? safe(db.select().from(t.safeLogs).where(inArray(t.safeLogs.branchId, safeBranchIds)).orderBy(desc(t.safeLogs.id)), [])
      : safe(db.select().from(t.safeLogs).orderBy(desc(t.safeLogs.id)), []),
    safe(db.select().from(t.apiKeys).orderBy(desc(t.apiKeys.id)), []),
    safe(db.select().from(auditLogs).where(eq(auditLogs.restaurantId, ctx.restaurantId)).orderBy(desc(auditLogs.id)).limit(50), []),
  ]);

  return NextResponse.json({
    tenantScope: `SCHEMA_${ctx.schemaName}`,
    schemaName: ctx.schemaName,
    activeRestaurantId: ctx.restaurantId,
    activeRestaurant: ctx.restaurant,
    restaurants: allRestRows,
    branches: branchRows,
    products,
    recipes: recipeRows,
    purchaseOrders: pos,
    counts,
    waste,
    transfers: transferRows,
    shifts,
    shiftRequests: reqs,
    checklists: checklistRows,
    kdsTickets: tickets,
    guestSmsLogs: sms,
    lmsCourses: courses,
    safeLogs: safeRows,
    apiKeys: keys,
    auditLogs: logs,
  });
}
