export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { subscriptionPayments, saasInvoices } from "@/db/schema";
import { requirePermission } from "@/lib/session";

export async function PATCH(req: Request) {
  const perm = await requirePermission("canManageBilling", true);
  if (perm.errorResponse) return perm.errorResponse;
  const { paymentId, decision } = await req.json();
  const status = decision === "APPROVE" ? "COMPLETED" : "REJECTED";
  const [updated] = await db.update(subscriptionPayments).set({ status }).where(eq(subscriptionPayments.id, Number(paymentId))).returning();
  if (updated?.invoiceId && status === "COMPLETED") {
    await db.update(saasInvoices).set({ status: "PAID", paidAt: new Date() }).where(eq(saasInvoices.id, updated.invoiceId));
  }
  return NextResponse.json({ payment: updated });
}
