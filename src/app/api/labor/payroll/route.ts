export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { requirePermission, getTenantContext } from "@/lib/session";

export async function GET(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const { searchParams } = new URL(req.url);
  const now = new Date();
  const currentMonth = searchParams.get("month") || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  const ctx = await getTenantContext(actor, searchParams.get("restaurantId"));
  if (!ctx) {
    return NextResponse.json({ currentMonth, currentMonthApproved: false, approvals: [], employees: [], restaurant: null });
  }

  const t = ctx.tables;
  const [emps, abs, approvals] = await Promise.all([
    db.select().from(t.staffEmployees).orderBy(desc(t.staffEmployees.id)),
    db.select().from(t.staffAbsences).orderBy(desc(t.staffAbsences.id)),
    db.select().from(t.payrollApprovals).orderBy(desc(t.payrollApprovals.id)),
  ]);

  const payrollSummary = emps.map((e) => {
    const empAbsences = abs.filter((a) => a.employeeId === e.id && (a.absenceDate || "").startsWith(currentMonth));
    const totalAbsenceDays = empAbsences.reduce((sum, a) => sum + Number(a.daysCount), 0);
    const absenceDeductionsBhd = empAbsences.reduce((sum, a) => sum + Number(a.deductionBhd), 0);

    const basic = Number(e.basicSalaryBhd || 0);
    const allowances = Number(e.allowancesBhd || 0);
    const overtimeHrs = Number(e.overtimeHours || 0);
    const overtimePayBhd = Number(((basic / 240) * 1.25 * overtimeHrs).toFixed(3));
    const bonuses = Number(e.bonusesBhd || 0);
    const advances = Number(e.advancesBhd || 0);
    const sio = Number(e.sioDeductionBhd || 0);

    const grossEarningsBhd = basic + allowances + overtimePayBhd + bonuses;
    const totalDeductionsBhd = absenceDeductionsBhd + advances + sio;
    const netPayableBhd = Math.max(0, grossEarningsBhd - totalDeductionsBhd);

    return {
      ...e,
      overtimePayBhd: Number(overtimePayBhd.toFixed(3)),
      grossEarningsBhd: Number(grossEarningsBhd.toFixed(3)),
      totalAbsenceDays: Number(totalAbsenceDays.toFixed(1)),
      absenceDeductionsBhd: Number(absenceDeductionsBhd.toFixed(3)),
      totalDeductionsBhd: Number(totalDeductionsBhd.toFixed(3)),
      netPayableBhd: Number(netPayableBhd.toFixed(3)),
      absences: empAbsences,
    };
  });

  const currentMonthApproved = approvals.some((a) => a.payrollMonth === currentMonth);

  return NextResponse.json({
    currentMonth,
    currentMonthApproved,
    approvals,
    employees: payrollSummary,
    restaurant: ctx.restaurant,
    schemaName: ctx.schemaName,
  });
}

export async function POST(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const body = await req.json();
  const ctx = await getTenantContext(actor, body.restaurantId);
  if (!ctx) {
    return NextResponse.json({ error: "Restaurant scope required" }, { status: 403 });
  }
  const t = ctx.tables;

  if (body.action === "APPROVE_PAYROLL") {
    const now = new Date();
    const payrollMonth = body.payrollMonth || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const [approval] = await db.insert(t.payrollApprovals).values({
      restaurantId: ctx.restaurantId,
      payrollMonth,
      employeeCount: Number(body.employeeCount || 0),
      totalBasicBhd: Number(body.totalBasicBhd || 0).toFixed(3),
      totalDeductionsBhd: Number(body.totalDeductionsBhd || 0).toFixed(3),
      totalNetPayableBhd: Number(body.totalNetPayableBhd || 0).toFixed(3),
      status: "APPROVED",
      approvedBy: actor.username,
    }).returning();

    await db.insert(auditLogs).values({
      actorUserId: actor.id, actorUsername: actor.username,
      entityType: "PAYROLL_APPROVAL", entityId: payrollMonth, actionType: "APPROVE",
      restaurantId: ctx.restaurantId,
      summaryAr: `اعتماد ملف الرواتب الشهري لشهر (${payrollMonth}) بصافي مستحق ${approval.totalNetPayableBhd} BHD بواسطة ${actor.username}`,
      summaryEn: `Approved monthly payroll for (${payrollMonth}) net payable ${approval.totalNetPayableBhd} BHD by ${actor.username}`,
    });
    return NextResponse.json({ approval }, { status: 201 });
  }

  if (body.action === "ADD_ABSENCE") {
    const [emp] = await db.select().from(t.staffEmployees).where(eq(t.staffEmployees.id, Number(body.employeeId))).limit(1);
    if (!emp) {
      return NextResponse.json({ error: "Employee not found in this restaurant" }, { status: 404 });
    }
    const days = Number(body.daysCount || 1);
    const deduction = Number(((Number(emp.basicSalaryBhd) / 30) * days).toFixed(3));
    const [created] = await db.insert(t.staffAbsences).values({
      restaurantId: ctx.restaurantId,
      employeeId: emp.id,
      absenceDate: body.absenceDate || new Date().toISOString().slice(0, 10),
      daysCount: days.toFixed(1),
      reason: body.reason || "Absence",
      deductionBhd: deduction.toFixed(3),
      recordedBy: actor.username,
    }).returning();

    await db.insert(auditLogs).values({
      actorUserId: actor.id, actorUsername: actor.username,
      entityType: "STAFF_ABSENCE", entityId: String(created.id), actionType: "CREATE",
      restaurantId: ctx.restaurantId,
      summaryAr: `تسجيل غياب (${days} يوم) للموظف ${emp.fullNameAr} بتاريخ ${created.absenceDate} بخصم تلقائي ${deduction.toFixed(3)} BHD بواسطة ${actor.username}`,
      summaryEn: `Recorded absence (${days}d) for ${emp.fullNameEn} on ${created.absenceDate} (-${deduction.toFixed(3)} BHD) by ${actor.username}`,
    });
    return NextResponse.json({ absence: created }, { status: 201 });
  }

  const [emp] = await db.insert(t.staffEmployees).values({
    restaurantId: ctx.restaurantId,
    branchId: body.branchId ? Number(body.branchId) : (actor.branchIds?.[0] || null),
    fullNameAr: body.fullNameAr,
    fullNameEn: body.fullNameEn || body.fullNameAr,
    jobTitle: body.jobTitle || "Kitchen Staff",
    basicSalaryBhd: Number(body.basicSalaryBhd || 250).toFixed(3),
    allowancesBhd: Number(body.allowancesBhd || 0).toFixed(3),
    overtimeHours: Number(body.overtimeHours || 0).toFixed(2),
    bonusesBhd: Number(body.bonusesBhd || 0).toFixed(3),
    advancesBhd: Number(body.advancesBhd || 0).toFixed(3),
    sioDeductionBhd: Number(body.sioDeductionBhd || 0).toFixed(3),
    payrollStartDay: Math.min(31, Math.max(1, Number(body.payrollStartDay || 1))),
    payrollEndDay: Math.min(31, Math.max(1, Number(body.payrollEndDay || 30))),
    createdBy: actor.username,
  }).returning();

  await db.insert(auditLogs).values({
    actorUserId: actor.id, actorUsername: actor.username,
    entityType: "STAFF_EMPLOYEE", entityId: String(emp.id), actionType: "CREATE",
    restaurantId: ctx.restaurantId,
    summaryAr: `إضافة موظف (${emp.fullNameAr}) براتب أساسي ${emp.basicSalaryBhd} BHD + بدلات ${emp.allowancesBhd} BHD بواسطة ${actor.username}`,
    summaryEn: `Added employee (${emp.fullNameEn}) basic ${emp.basicSalaryBhd} BHD + allowances ${emp.allowancesBhd} BHD by ${actor.username}`,
  });
  return NextResponse.json({ employee: emp }, { status: 201 });
}

export async function PATCH(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const body = await req.json();
  const employeeId = Number(body.id || body.employeeId);
  if (!employeeId) {
    return NextResponse.json({ error: "Employee ID is required" }, { status: 400 });
  }

  const ctx = await getTenantContext(actor, body.restaurantId);
  if (!ctx) {
    return NextResponse.json({ error: "Restaurant scope required" }, { status: 403 });
  }
  const t = ctx.tables;

  const [existing] = await db.select().from(t.staffEmployees).where(eq(t.staffEmployees.id, employeeId)).limit(1);
  if (!existing) {
    return NextResponse.json({ error: "Employee not found" }, { status: 404 });
  }

  const [updated] = await db.update(t.staffEmployees).set({
    fullNameAr: body.fullNameAr !== undefined ? String(body.fullNameAr).trim() : existing.fullNameAr,
    fullNameEn: body.fullNameEn !== undefined ? String(body.fullNameEn).trim() : existing.fullNameEn,
    jobTitle: body.jobTitle !== undefined ? String(body.jobTitle).trim() : existing.jobTitle,
    basicSalaryBhd: body.basicSalaryBhd !== undefined ? Number(body.basicSalaryBhd).toFixed(3) : existing.basicSalaryBhd,
    allowancesBhd: body.allowancesBhd !== undefined ? Number(body.allowancesBhd).toFixed(3) : existing.allowancesBhd,
    overtimeHours: body.overtimeHours !== undefined ? Number(body.overtimeHours).toFixed(2) : existing.overtimeHours,
    bonusesBhd: body.bonusesBhd !== undefined ? Number(body.bonusesBhd).toFixed(3) : existing.bonusesBhd,
    advancesBhd: body.advancesBhd !== undefined ? Number(body.advancesBhd).toFixed(3) : existing.advancesBhd,
    sioDeductionBhd: body.sioDeductionBhd !== undefined ? Number(body.sioDeductionBhd).toFixed(3) : existing.sioDeductionBhd,
    payrollStartDay: body.payrollStartDay !== undefined ? Math.min(31, Math.max(1, Number(body.payrollStartDay))) : existing.payrollStartDay,
    payrollEndDay: body.payrollEndDay !== undefined ? Math.min(31, Math.max(1, Number(body.payrollEndDay))) : existing.payrollEndDay,
  }).where(eq(t.staffEmployees.id, employeeId)).returning();

  await db.insert(auditLogs).values({
    actorUserId: actor.id, actorUsername: actor.username,
    entityType: "STAFF_EMPLOYEE", entityId: String(updated.id), actionType: "UPDATE",
    restaurantId: ctx.restaurantId,
    summaryAr: `تعديل بيانات وراتب الموظف (${updated.fullNameAr}) بواسطة ${actor.username}`,
    summaryEn: `Updated employee (${updated.fullNameEn}) salary/details by ${actor.username}`,
  });

  return NextResponse.json({ employee: updated });
}

export async function DELETE(req: Request) {
  const perm = await requirePermission();
  if (perm.errorResponse) return perm.errorResponse;
  const { actor } = perm;

  const { searchParams } = new URL(req.url);
  const employeeId = Number(searchParams.get("id"));
  if (!employeeId) {
    return NextResponse.json({ error: "Employee ID is required" }, { status: 400 });
  }

  const ctx = await getTenantContext(actor, searchParams.get("restaurantId"));
  if (!ctx) {
    return NextResponse.json({ error: "Restaurant scope required" }, { status: 403 });
  }
  const t = ctx.tables;

  const [existing] = await db.select().from(t.staffEmployees).where(eq(t.staffEmployees.id, employeeId)).limit(1);
  if (!existing) {
    return NextResponse.json({ error: "Employee not found" }, { status: 404 });
  }

  await db.delete(t.staffAbsences).where(eq(t.staffAbsences.employeeId, employeeId));
  await db.delete(t.staffEmployees).where(eq(t.staffEmployees.id, employeeId));

  await db.insert(auditLogs).values({
    actorUserId: actor.id, actorUsername: actor.username,
    entityType: "STAFF_EMPLOYEE", entityId: String(employeeId), actionType: "DELETE",
    restaurantId: ctx.restaurantId,
    summaryAr: `حذف الموظف (${existing.fullNameAr}) من كشف الرواتب بواسطة ${actor.username}`,
    summaryEn: `Deleted employee (${existing.fullNameEn}) from payroll by ${actor.username}`,
  });

  return NextResponse.json({ deleted: true, id: employeeId });
}
