export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { eq, desc } from "drizzle-orm";
import { db } from "@/db";
import { tenantSubscriptions, restaurants, subscriptionPlans, saasInvoices, subscriptionPayments, paymentSettings, auditLogs } from "@/db/schema";
import { requirePermission, isSuperAdmin } from "@/lib/session";

export async function GET() {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  if (isSuperAdmin(actor)) {
    const [subs, restRows, plans, invoices, payments, gateways] = await Promise.all([
      db.select().from(tenantSubscriptions).orderBy(desc(tenantSubscriptions.id)),
      db.select().from(restaurants),
      db.select().from(subscriptionPlans),
      db.select().from(saasInvoices).orderBy(desc(saasInvoices.id)),
      db.select().from(subscriptionPayments).orderBy(desc(subscriptionPayments.id)),
      db.select().from(paymentSettings),
    ]);
    return NextResponse.json({ subscriptions: subs, restaurants: restRows, plans, invoices, payments, gateways });
  }

  // Non-SuperAdmin (e.g., CORPORATE_ADMIN) sees ONLY their own restaurant's billing & plan
  if (!actor.restaurantId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const [subs, restRows, plans, invoices, payments, gateways] = await Promise.all([
    db.select().from(tenantSubscriptions).where(eq(tenantSubscriptions.restaurantId, actor.restaurantId)),
    db.select().from(restaurants).where(eq(restaurants.id, actor.restaurantId)),
    db.select().from(subscriptionPlans),
    db.select().from(saasInvoices).where(eq(saasInvoices.restaurantId, actor.restaurantId)).orderBy(desc(saasInvoices.id)),
    db.select().from(subscriptionPayments).where(eq(subscriptionPayments.restaurantId, actor.restaurantId)).orderBy(desc(subscriptionPayments.id)),
    db.select().from(paymentSettings),
  ]);
  return NextResponse.json({ subscriptions: subs, restaurants: restRows, plans, invoices, payments, gateways });
}

export async function PATCH(req: Request) {
  const perm = await requirePermission("canManageBilling", true);
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const { subscriptionId, action, days, planId } = await req.json();
  const [sub] = await db.select().from(tenantSubscriptions).where(eq(tenantSubscriptions.id, Number(subscriptionId))).limit(1);
  if (!sub) return NextResponse.json({ error: "Subscription not found" }, { status: 404 });

  const now = new Date();
  let nextRenewalDate = new Date(sub.nextRenewalDate);
  let status = sub.status;
  let frozenAt = sub.frozenAt;
  let preservedRemainingDays = sub.preservedRemainingDays;
  let updatedPlanId = sub.planId;

  if (action === "RENEW") {
    const base = nextRenewalDate > now ? nextRenewalDate : now;
    nextRenewalDate = new Date(base.getTime() + Number(days || 30) * 86400000);
    status = "ACTIVE";
  } else if (action === "EXTEND_TRIAL") {
    nextRenewalDate = new Date(nextRenewalDate.getTime() + Number(days || 14) * 86400000);
    status = "TRIAL";
  } else if (action === "FREEZE") {
    status = "FROZEN";
    frozenAt = now;
    preservedRemainingDays = Math.max(0, Math.ceil((nextRenewalDate.getTime() - now.getTime()) / 86400000));
  } else if (action === "UNFREEZE") {
    nextRenewalDate = new Date(now.getTime() + (preservedRemainingDays || 15) * 86400000);
    status = "ACTIVE";
    frozenAt = null;
    preservedRemainingDays = null;
  } else if (action === "SUSPEND") {
    status = "SUSPENDED";
  } else if (action === "REACTIVATE") {
    status = "ACTIVE";
  } else if (action === "CHANGE_PLAN" && planId) {
    updatedPlanId = Number(planId);
  }

  const [updated] = await db.update(tenantSubscriptions).set({
    status, nextRenewalDate, frozenAt, preservedRemainingDays, planId: updatedPlanId,
  }).where(eq(tenantSubscriptions.id, sub.id)).returning();

  await db.update(restaurants).set({ status }).where(eq(restaurants.id, sub.restaurantId));

  await db.insert(auditLogs).values({
    actorUserId: actor.id, actorUsername: actor.username, entityType: "TENANT_SUBSCRIPTION", entityId: String(sub.id),
    actionType: action, restaurantId: sub.restaurantId, beforeSnapshot: sub, afterSnapshot: updated,
    summaryAr: `تنفيذ إجراء الاشتراك (${action}) على المطعم رقم ${sub.restaurantId}`,
    summaryEn: `Executed subscription action (${action}) on restaurant #${sub.restaurantId}`,
  });

  return NextResponse.json({ subscription: updated });
}
