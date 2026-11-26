export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { paymentSettings, auditLogs } from "@/db/schema";
import { requirePermission } from "@/lib/session";

export async function PATCH(req: Request) {
  const perm = await requirePermission("canManageBilling", true);
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const { methodCode, mode, isEnabled, configJson } = await req.json();
  const [updated] = await db.update(paymentSettings).set({
    ...(mode ? { mode } : {}),
    ...(isEnabled !== undefined ? { isEnabled } : {}),
    ...(configJson ? { configJson } : {}),
  }).where(eq(paymentSettings.methodCode, methodCode)).returning();

  await db.insert(auditLogs).values({
    actorUserId: actor.id, actorUsername: actor.username, entityType: "PAYMENT_GATEWAY", entityId: methodCode,
    actionType: "UPDATE", summaryAr: `تحديث إعدادات ومفاتيح بوابة الدفع ${methodCode}`, summaryEn: `Updated credentials & mode for payment gateway ${methodCode}`,
  });
  return NextResponse.json({ gateway: updated });
}
