export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import crypto from "crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { saasInvoices, subscriptionPayments, tenantSubscriptions, restaurants, auditLogs } from "@/db/schema";

export async function POST(req: Request) {
  const rawBody = await req.text();
  const signature = req.headers.get("x-luqma-signature") || req.headers.get("hashstring") || "";
  const secret = process.env.PAYMENT_WEBHOOK_SECRET || "luqma-payment-webhook-hmac-secret";
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");

  if (signature && signature !== expected) {
    return NextResponse.json({ error: "Invalid webhook HMAC signature" }, { status: 401 });
  }

  const payload = JSON.parse(rawBody || "{}");
  const invoiceNumber = payload.invoiceNumber || payload.reference?.order;
  const amountBhd = Number(payload.amountBhd || payload.amount || 0);
  const methodCode = payload.methodCode || payload.source?.payment_method || "CARD_GATEWAY";
  const txRef = payload.referenceNumber || payload.id || `WH-${Date.now()}`;
  const isPaid = (payload.status || "CAPTURED").toUpperCase() === "CAPTURED" || payload.event === "payment.succeeded";

  if (!isPaid) {
    return NextResponse.json({ received: true, ignored: true, status: payload.status });
  }

  if (invoiceNumber) {
    const [inv] = await db.select().from(saasInvoices).where(eq(saasInvoices.invoiceNumber, invoiceNumber)).limit(1);
    if (inv) {
      const now = new Date();
      await db.update(saasInvoices).set({ status: "PAID", paidAt: now }).where(eq(saasInvoices.id, inv.id));

      await db.insert(subscriptionPayments).values({
        restaurantId: inv.restaurantId,
        invoiceId: inv.id,
        methodCode,
        amountBhd: (amountBhd || Number(inv.totalBhd)).toFixed(3),
        referenceNumber: String(txRef),
        status: "COMPLETED",
        adminNotes: "Verified automatically via Payment Gateway Webhook",
      });

      const [sub] = await db.select().from(tenantSubscriptions).where(eq(tenantSubscriptions.id, inv.subscriptionId)).limit(1);
      if (sub) {
        const base = new Date(sub.nextRenewalDate) > now ? new Date(sub.nextRenewalDate) : now;
        const addDays = sub.billingCycle === "ANNUAL" ? 365 : 30;
        await db.update(tenantSubscriptions).set({
          status: "ACTIVE",
          nextRenewalDate: new Date(base.getTime() + addDays * 86400000),
        }).where(eq(tenantSubscriptions.id, sub.id));
      }

      await db.update(restaurants).set({ status: "ACTIVE" }).where(eq(restaurants.id, inv.restaurantId));

      await db.insert(auditLogs).values({
        actorUsername: "PAYMENT_WEBHOOK",
        entityType: "SAAS_INVOICE",
        entityId: inv.invoiceNumber,
        actionType: "WEBHOOK_PAID",
        restaurantId: inv.restaurantId,
        summaryAr: `تأكيد دفع تلقائي عبر Webhook للفاتورة ${inv.invoiceNumber} وتفعيل الاشتراك`,
        summaryEn: `Auto-confirmed webhook payment for ${inv.invoiceNumber} and activated subscription`,
      });

      return NextResponse.json({ received: true, reconciled: true, invoiceNumber: inv.invoiceNumber });
    }
  }

  return NextResponse.json({ received: true, reconciled: false, note: "No matching invoiceNumber in payload" });
}
