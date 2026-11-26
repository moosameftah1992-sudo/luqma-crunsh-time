import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { TenantTables } from "@/db/tenant";

export async function assertPeriodNotLocked(
  tables: TenantTables,
  branchId: number,
  dateOrMonth: string
): Promise<NextResponse | null> {
  const periodMonth = (dateOrMonth || new Date().toISOString().slice(0, 10)).slice(0, 7);
  const [closed] = await db
    .select()
    .from(tables.inventoryPeriods)
    .where(
      and(
        eq(tables.inventoryPeriods.branchId, branchId),
        eq(tables.inventoryPeriods.periodMonth, periodMonth),
        eq(tables.inventoryPeriods.status, "CLOSED")
      )
    )
    .limit(1);

  if (closed) {
    return NextResponse.json(
      {
        locked: true,
        periodMonth,
        errorAr: `الفترة المخزنية لشهر (${periodMonth}) مغلقة ومقفلة رسمياً بواسطة ${closed.closedBy}. لا يمكن إضافة أو تعديل فواتير أو جرد أو مبيعات ضمن شهر مغلق.`,
        errorEn: `Inventory period (${periodMonth}) is officially CLOSED & LOCKED by ${closed.closedBy}. Back-dated entries or edits are blocked.`,
      },
      { status: 423 }
    );
  }
  return null;
}
