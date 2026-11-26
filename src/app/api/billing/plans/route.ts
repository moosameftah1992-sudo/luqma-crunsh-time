export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { subscriptionPlans } from "@/db/schema";
import { requirePermission } from "@/lib/session";

export async function POST(req: Request) {
  const perm = await requirePermission("canManageBilling", true);
  if (perm.errorResponse) return perm.errorResponse;
  const body = await req.json();
  const monthly = Number(body.monthlyPriceBhd || 65);
  const [plan] = await db.insert(subscriptionPlans).values({
    code: `PLAN-${Date.now().toString().slice(-4)}`,
    nameAr: body.nameAr, nameEn: body.nameEn || body.nameAr,
    descriptionAr: body.descriptionAr || body.nameAr, descriptionEn: body.descriptionEn || body.nameEn || body.nameAr,
    monthlyPriceBhd: monthly.toFixed(3), annualPriceBhd: (monthly * 10.2).toFixed(3),
    includedBranches: Number(body.includedBranches || 3), extraBranchPriceBhd: "15.000", maxEmployees: 100,
    entitlements: { Inventory: true, Labor: true, OpsExecution: true, KDS: true, GuestManagement: true, LMS: true, Insights: true, APIs: true, LivePOS: true },
  }).returning();
  return NextResponse.json({ plan }, { status: 201 });
}
