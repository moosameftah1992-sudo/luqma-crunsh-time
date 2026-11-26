export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { restaurants } from "@/db/schema";
import { sendSaaSRenewalAlert } from "@/lib/email";

export async function GET() {
  const now = new Date();
  const lastDayOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeftInMonth = lastDayOfMonth - now.getDate();

  if (daysLeftInMonth > 5) {
    return NextResponse.json({ ok: true, alertsSent: 0, daysLeftInMonth });
  }

  const allRests = await db.select().from(restaurants);
  for (const r of allRests) {
    await sendSaaSRenewalAlert({
      to: "manager@luqma-ops.bh",
      restaurantNameAr: r.nameAr,
      restaurantNameEn: r.nameEn,
      daysRemaining: daysLeftInMonth,
      amountBhd: "0.000",
      type: "3_DAYS",
    });
  }
  return NextResponse.json({ ok: true, alertsSent: allRests.length, daysLeftInMonth });
}
