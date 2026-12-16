import { linkWithRequest } from "@/lib/notification-relevance";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { calculateWorkingDays, roundToHalf, prorateLeave, getLeaveConflictDates } from "@/lib/utils";
import { getSgHolidaysForYear } from "@/lib/sg-public-holidays";
import * as z from "zod";
import path from "path";
import { readFile } from "fs/promises";
import { Readable } from "stream";
import { isDevAuthSkipped } from "@/lib/dev-auth";
import { getEmployeeSubfolderId, getDriveClient } from "@/lib/drive";
import { sendLeaveApprovalEmail } from "@/lib/approval-email";
import { notifyApprovers } from "@/lib/admin-alerts";
import {
  alExcessMessage,
  evaluateAlRequest,
  evaluateNplRequest,
  INTERN_MC_MESSAGE,
  isMedicalLeaveCode,
  mcAnnualEntitlement,
  nplCapMessage,
  NPL_CODE,
  PART_TIME_NO_LEAVE_MESSAGE,
  partTimeHasNoLeave,
} from "@/lib/leave-policy";
import { getLeaveProfile, getNplStatus, newBalanceEntitlement } from "@/lib/leave-allowance";
import { isDemoEmployee } from "@/lib/demo-guard";
import { getAnnualLeaveBalance } from "@/lib/annual-leave";
import { annualLeaveAmounts, withinAnnualLeavePeriod } from "@/lib/annual-leave-policy";
import { getNplDays } from "@/lib/npl-payback-store";
import { prettyDay } from "@/lib/npl-payback";
import { AL_FOR_NPL_REASON } from "@/lib/npl-to-al";
import { PROBATION_LEAVE_MESSAGE, probationFilesAsNpl } from "@/lib/probation";

const leaveRequestSchema = z.object({
  leaveTypeId: z.string().min(1, "Leave type is required"),
  startDate: z.string().min(1, "Start date is required"),
  endDate: z.string().min(1, "End date is required"),
  days: z.number().min(0.5, "Minimum 0.5 days").optional(),
  dayType: z.enum(["FULL_DAY", "AM_HALF", "PM_HALF"]).default("FULL_DAY"),
  halfDayPosition: z.enum(["first", "last"]).nullable().optional(),
  reason: z.string().optional(),
  documentUrl: z.string().optional(),
  documentFileName: z.string().optional(),
  otDaysUsed: z.number().min(0).default(0),
  // AL only: borrow from the rest of the year's entitlement. Off → unearned days are deficit.
  /** Ignored: advance AL was removed (hard rule, 24 Nov 2026). Accepted so older app builds still submit. */
  useAdvance: z.boolean().optional(),
  /** AL only: use annual leave for one approved No Pay Leave day (src/lib/npl-to-al.ts). */
  coversNpl: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  try {
    let employeeId: string | undefined;

    if (!isDevAuthSkipped()) {
      const session = await auth();
      if (!session?.user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      employeeId = session.user.employeeId;
    } else {
      const adminUser = await prisma.user.findUnique({
        where: { email: "admin@tertiaryinfotech.com" },
        include: { employee: true },
      });
      employeeId = adminUser?.employee?.id;
    }

    if (!employeeId) {
      return NextResponse.json(
        { error: "No employee record found for this user" },
        { status: 400 }
      );
    }

    const body = await req.json();
    const validation = leaveRequestSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.format() },
        { status: 400 }
      );
    }

    const { leaveTypeId: requestedLeaveTypeId, startDate, endDate, days: submittedDays, dayType, halfDayPosition, reason: requestedReason, documentUrl, documentFileName, otDaysUsed, coversNpl } = validation.data;
    const start = new Date(startDate);
    const end = new Date(endDate);

    if (end < start) {
      return NextResponse.json(
        { error: "End date must be on or after start date" },
        { status: 400 }
      );
    }

    // Fetch public holidays for working-day calculation
    // Every year the leave covers — a Dec–Jan request needs next year's holidays (e.g. 1 Jan).
    const years = Array.from({ length: end.getFullYear() - start.getFullYear() + 1 }, (_, i) => start.getFullYear() + i);
    const dbHolidays = await prisma.publicHoliday.findMany({ where: { year: { in: years }, countryCode: "SG" } });
    const staticHolidays = years.flatMap(getSgHolidaysForYear);
    const allHolidayDates = Array.from(
      new Set([...staticHolidays, ...dbHolidays.map((h) => h.date.toISOString().slice(0, 10))])
    );

    // Calculate working days based on dayType and halfDayPosition
    const isSingleDay = startDate === endDate;
    let days: number;

    if (isSingleDay) {
      const { workingDays: wd } = calculateWorkingDays(start, end, allHolidayDates);
      if (wd === 0) {
        return NextResponse.json(
          { error: "The selected date is a weekend or public holiday. Please choose a working day." },
          { status: 400 }
        );
      }
      days = dayType === "FULL_DAY" ? 1 : 0.5;
    } else if (halfDayPosition) {
      const { workingDays: wd } = calculateWorkingDays(start, end, allHolidayDates);
      days = roundToHalf(wd - 0.5);
    } else {
      const { workingDays: wd } = calculateWorkingDays(start, end, allHolidayDates);
      days = submittedDays ? roundToHalf(submittedDays) : roundToHalf(wd);
    }

    const requestedType = await prisma.leaveType.findUnique({ where: { id: requestedLeaveTypeId } });
    const employee = await getLeaveProfile(employeeId);

    // Interns have no MC (0 days): an MC from an intern is filed as No Pay Leave automatically,
    // the same as the web form does — for the apps too (Alfred, 24 Nov 2026).
    const internSick = isMedicalLeaveCode(requestedType?.code) && !!employee?.isIntern;
    // On probation there is no paid leave or paid MC (Alfred, 16 Dec 2026): every leave type except
    // No Pay Leave and Off In Lieu is filed as No Pay Leave, for the web and the apps alike.
    const probationUnpaid = !internSick && !!employee?.onProbation && probationFilesAsNpl(requestedType?.code);
    if (probationUnpaid && coversNpl) {
      return NextResponse.json({ error: "You are on probation, so there is no annual leave to replace a No Pay Leave day with.", code: "ON_PROBATION" }, { status: 400 });
    }
    const leaveType = internSick || probationUnpaid ? await prisma.leaveType.findUnique({ where: { code: NPL_CODE } }) : requestedType;
    if (probationUnpaid && !leaveType) {
      return NextResponse.json({ error: PROBATION_LEAVE_MESSAGE, code: "ON_PROBATION", suggestedLeaveTypeCode: NPL_CODE }, { status: 400 });
    }
    if (internSick && !leaveType) {
      return NextResponse.json(
        { error: INTERN_MC_MESSAGE, code: "INTERN_MC_NOT_PAID", suggestedLeaveTypeCode: NPL_CODE },
        { status: 400 }
      );
    }
    const leaveTypeId = leaveType?.id ?? requestedLeaveTypeId;
    const reason = internSick || (probationUnpaid && isMedicalLeaveCode(requestedType?.code))
      ? `Sick leave (MC)${requestedReason ? ` — ${requestedReason}` : ""}`
      : probationUnpaid
        ? `${requestedType?.name ?? "Leave"} (on probation)${requestedReason ? ` — ${requestedReason}` : ""}`
      : coversNpl
        ? `${AL_FOR_NPL_REASON(startDate.slice(0, 10))}${requestedReason ? ` — ${requestedReason}` : ""}`
        : requestedReason;

    const isAL = leaveType?.code === "AL";
    const isOT = leaveType?.code === "AL_OT";
    const isMedical = isMedicalLeaveCode(leaveType?.code);
    const isNPL = leaveType?.code === NPL_CODE;

    // Part-time staff have no AL, MC, No Pay Leave or compassionate leave (Alfred, 24 Nov 2026).
    if (employee?.isPartTime && partTimeHasNoLeave(leaveType?.code)) {
      return NextResponse.json({ error: PART_TIME_NO_LEAVE_MESSAGE, code: "PART_TIME_NO_LEAVE" }, { status: 400 });
    }

    const effectiveDayType = isAL ? (isSingleDay ? dayType : "FULL_DAY") : "FULL_DAY";
    const effectiveHalfDayPosition = isAL ? (isSingleDay ? null : (halfDayPosition ?? null)) : null;

    if (!isAL) {
      const { workingDays: wd } = calculateWorkingDays(start, end, allHolidayDates);
      days = submittedDays ? roundToHalf(submittedDays) : roundToHalf(wd);
    }

    // Annual leave or Off In Lieu in place of No Pay Leave: an AL / Off In Lieu request may cover
    // whole approved No Pay Leave days that are not paid back or already being replaced (e.g. Off
    // In Lieu for 11–16 Dec when 16 Dec is No Pay Leave). Those days are then not an overlap; they
    // leave the No Pay Leave only when this request is approved (src/lib/npl-to-al.ts).
    // `coversNpl` is the Payback page's one-day button: that date must be a No Pay Leave day.
    const replacesNpl = isAL || isOT;
    if (coversNpl && (!isAL || !isSingleDay || effectiveDayType !== "FULL_DAY")) {
      return NextResponse.json({ error: "Annual leave can replace one whole No Pay Leave day at a time." }, { status: 400 });
    }
    if (replacesNpl) {
      const startKey = startDate.slice(0, 10);
      const endKey = endDate.slice(0, 10);
      const nplYears = Array.from(new Set([start.getUTCFullYear(), end.getUTCFullYear()]));
      const nplHit = (await Promise.all(nplYears.map((y) => getNplDays(employeeId!, y))))
        .flat()
        .filter((d) => d.date >= startKey && d.date <= endKey);
      if (coversNpl && nplHit.length === 0) {
        return NextResponse.json({ error: "That date is not one of your approved No Pay Leave days." }, { status: 400 });
      }
      if (nplHit.length > 0) {
        const partDay = effectiveDayType !== "FULL_DAY" || !!effectiveHalfDayPosition;
        const blocked = nplHit.find((d) => d.days !== 1 || d.outstanding < 1);
        if (partDay || blocked) {
          return NextResponse.json(
            {
              error: blocked
                ? `Your No Pay Leave on ${prettyDay(blocked.date)} is already paid back, waiting for approval, or half a day, so this leave cannot replace it.`
                : "A half day cannot replace a No Pay Leave day. Apply for whole days.",
            },
            { status: 400 },
          );
        }
      }
    }

    // Check for overlapping leave requests
    const overlappingLeaves = await prisma.leaveRequest.findMany({
      where: {
        employeeId,
        status: { in: ["PENDING", "APPROVED"] },
        startDate: { lte: end },
        endDate: { gte: start },
        ...(replacesNpl ? { NOT: { status: "APPROVED", leaveType: { code: NPL_CODE } } } : {}),
      },
      select: {
        startDate: true, endDate: true, days: true,
        dayType: true, halfDayPosition: true,
        leaveType: { select: { code: true } },
      },
    });

    if (overlappingLeaves.length > 0) {
      const conflictDates = getLeaveConflictDates(
        start, end, days, leaveType?.code || "",
        effectiveDayType,
        effectiveHalfDayPosition,
        overlappingLeaves.map(l => ({
          startDate: l.startDate, endDate: l.endDate,
          days: Number(l.days), leaveTypeCode: l.leaveType.code,
          dayType: l.dayType, halfDayPosition: l.halfDayPosition,
        }))
      );
      if (conflictDates.length > 0) {
        if (isSingleDay && effectiveDayType !== "FULL_DAY") {
          const complementaryType = effectiveDayType === "AM_HALF" ? "PM_HALF" : "AM_HALF";
          const hasComplementary = overlappingLeaves.some(l => {
            const lSingleDay = l.startDate.toISOString().slice(0, 10) === l.endDate.toISOString().slice(0, 10);
            return lSingleDay && l.dayType === complementaryType;
          });
          if (hasComplementary) {
            return NextResponse.json(
              {
                error: `You already have a half-day leave on ${conflictDates[0]}. Please edit the existing request to a full day instead of submitting a separate half-day.`,
              },
              { status: 400 }
            );
          }
        }
        return NextResponse.json(
          {
            error: `Leave overlaps with existing request on: ${conflictDates.join(", ")}. Please choose different dates or use a half-day if applying for a medical leave on the same day.`,
          },
          { status: 400 }
        );
      }
    }

    // Check/create leave balance
    const currentYear = new Date().getFullYear();
    let balance = isAL ? await getAnnualLeaveBalance(employeeId, leaveTypeId) : await prisma.leaveBalance.findUnique({
      where: { employeeId_leaveTypeId_year: { employeeId, leaveTypeId, year: currentYear } },
    });

    if (!balance && leaveType) {
      balance = await prisma.leaveBalance.create({
        data: {
          employeeId,
          leaveTypeId,
          year: currentYear,
          entitlement: await newBalanceEntitlement(employeeId, leaveType, currentYear, employee),
          used: 0,
          pending: 0,
          carriedOver: 0,
        },
      });
    }

    if (!balance) {
      return NextResponse.json(
        { error: "No leave balance found for this leave type" },
        { status: 400 }
      );
    }

    if (isAL && balance && !withinAnnualLeavePeriod(balance, start, end)) {
      return NextResponse.json({ error: "Annual leave must fall within your internship entitlement period." }, { status: 400 });
    }
    const alAmounts = isAL && balance ? annualLeaveAmounts({
      entitlement: Number(balance.entitlement), used: Number(balance.used), pending: Number(balance.pending),
      carriedOver: Number(balance.carriedOver), recordedEarned: Number(balance.earned), periodStart: balance.periodStart, periodEnd: balance.periodEnd,
    }, employee) : null;

    // Calculate available balance
    // AL and MC are prorated strictly by completed months served this year
    // (src/lib/leave-policy.ts); interns have no paid MC.
    let available: number;

    if (isOT) {
      available = Number(balance.earned) - Number(balance.used) - Number(balance.autoDeducted) - Number(balance.pending);
    } else {
      let effectiveEntitlement = Number(balance.entitlement);
      if (isAL) {
        effectiveEntitlement = alAmounts!.earned;
      } else if (isMedical) {
        effectiveEntitlement = prorateLeave(
          mcAnnualEntitlement(Number(balance.entitlement), !!employee?.isIntern),
          employee?.startDate,
          null,
          false,
          new Date(),
          employee?.endDate,
        );
      }
      available = effectiveEntitlement + Number(balance.carriedOver) - Number(balance.used) - Number(balance.pending);
    }

    // No Pay Leave: capped at 14 days/year, not prorated (not the LeaveBalance row).
    if (isNPL) {
      const npl = await getNplStatus(employeeId, employee);
      if (!evaluateNplRequest(days, npl).ok) {
        return NextResponse.json(
          { error: nplCapMessage(days, npl), code: "NPL_CAP_EXCEEDED", npl, requested: days },
          { status: 400 }
        );
      }
    } else if (!isAL && days > available) {
      // Other non-AL leave types: hard block if insufficient balance
      return NextResponse.json(
        { error: "Insufficient leave balance", available, requested: days },
        { status: 400 }
      );
    }

    // AL is covered by the prorated balance earned to date and Off In Lieu only. Anything
    // beyond that must be taken as No Pay Leave — reject with guidance, no deficit.
    let resolvedOtDaysUsed = 0;
    const deficitDays = 0;

    if (isAL) {
      let otAvailable = 0;
      if (otDaysUsed > 0) {
        const alOtType = await prisma.leaveType.findUnique({ where: { code: "AL_OT" } });
        if (alOtType) {
          const otBalance = await prisma.leaveBalance.findUnique({
            where: { employeeId_leaveTypeId_year: { employeeId, leaveTypeId: alOtType.id, year: currentYear } },
          });
          otAvailable = otBalance
            ? Math.max(0, Number(otBalance.earned) - Number(otBalance.used) - Number(otBalance.autoDeducted) - Number(otBalance.pending))
            : 0;
        }
      }
      // HARD RULE: AL only up to the prorated balance earned to date (+ OIL); never advance.
      const alCheck = evaluateAlRequest({
        days,
        earnedAvailable: available,
        otAvailable,
        otRequested: otDaysUsed,
      });
      if (!alCheck.ok) {
        const npl = await getNplStatus(employeeId, employee);
        return NextResponse.json(
          {
            error: alExcessMessage(alCheck, days, npl.remaining),
            code: "AL_EXCEEDS_BALANCE",
            alAvailable: alCheck.coverable,
            excessDays: alCheck.excessDays,
            npl,
            suggestedLeaveTypeCode: NPL_CODE,
          },
          { status: 400 }
        );
      }
      resolvedOtDaysUsed = alCheck.otDaysUsed;
    }

    // Create leave request
    const leaveRequest = await prisma.leaveRequest.create({
      data: {
        id: `lr_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
        employeeId,
        // Every AL request records its AL part (days less Off In Lieu), so OIL days are never
        // charged to the AL balance as well — AL must never go negative (hard rule, 24 Nov 2026).
        ...(isAL ? { balanceYear: balance.year ?? currentYear, balanceDays: days - resolvedOtDaysUsed } : {}),
        leaveTypeId,
        startDate: start,
        endDate: end,
        days,
        dayType: effectiveDayType,
        halfDayPosition: effectiveHalfDayPosition,
        reason: reason || null,
        documentUrl: documentUrl || null,
        documentFileName: documentFileName || null,
        status: "PENDING",
        otDaysUsed: resolvedOtDaysUsed,
        deficitDays,
      },
      include: {
        leaveType: true,
        employee: { select: { name: true } },
      },
    });

    // Mirror supporting document to Drive (MC → Medical Certificates folder)
    if (documentUrl) {
      try {
        const driveResult = await mirrorLeaveDocToDrive({
          employeeId,
          documentUrl,
          documentFileName,
          leaveRequestId: leaveRequest.id,
          leaveTypeCode: leaveRequest.leaveType.code,
          startDate,
        });
        if (driveResult) {
          await prisma.leaveRequest.update({
            where: { id: leaveRequest.id },
            data: {
              driveFileId: driveResult.id,
              driveWebViewLink: driveResult.webViewLink ?? undefined,
            },
          });
        }
      } catch (err) {
        console.error(`Drive mirror failed for leave ${leaveRequest.id}:`, err);
      }
    }

    // Update AL balance pending
    await prisma.leaveBalance.update({
      where: { employeeId_leaveTypeId_year: { employeeId, leaveTypeId, year: balance.year ?? currentYear } },
      data: { pending: { increment: isAL ? days - resolvedOtDaysUsed : days } },
    });

    // Update OT balance pending if OT days were used
    if (resolvedOtDaysUsed > 0) {
      const alOtType = await prisma.leaveType.findUnique({ where: { code: "AL_OT" } });
      if (alOtType) {
        await prisma.leaveBalance.upsert({
          where: { employeeId_leaveTypeId_year: { employeeId, leaveTypeId: alOtType.id, year: currentYear } },
          update: { pending: { increment: resolvedOtDaysUsed } },
          create: { employeeId, leaveTypeId: alOtType.id, year: currentYear, entitlement: 0, earned: 0, pending: resolvedOtDaysUsed },
        });
      }
    }

    // Notify the admins (in-app + phone push). Demo / App Review accounts never notify real approvers.
    try {
      if (!(await isDemoEmployee(leaveRequest.employeeId))) {
        const typeName = leaveRequest.leaveType?.name ?? "leave";
        let msg = `${leaveRequest.employee?.name ?? "A staff member"} submitted a ${typeName} request for ${Number(leaveRequest.days)} day(s).`;
        if (deficitDays > 0) msg += ` ⚠ ${deficitDays} day(s) deficit.`;
        await notifyApprovers({ title: `New ${typeName} request`, message: msg, type: "LEAVE_SUBMITTED", link: linkWithRequest("/leave", leaveRequest.id) });
      }
    } catch {
      // Non-critical
    }

    // Send approval email to the manager (best effort)
    try {
      await sendLeaveApprovalEmail({
        leaveRequestId: leaveRequest.id,
        employeeId: leaveRequest.employeeId,
        employeeName: leaveRequest.employee.name,
        leaveType: leaveRequest.leaveType.name,
        startDate: start.toISOString().slice(0, 10),
        endDate: end.toISOString().slice(0, 10),
        days: Number(leaveRequest.days),
        reason,
        documentUrl,
        documentFileName,
      });
    } catch (err) {
      console.error(`Failed to send leave approval email for ${leaveRequest.id}:`, err);
    }

    // convertedToNpl: an intern's MC was filed as No Pay Leave (additive field for the apps).
    // onProbation: filed as No Pay Leave because the person is on probation (same additive flag).
    return NextResponse.json(
      internSick || probationUnpaid
        ? { ...leaveRequest, convertedToNpl: true, ...(probationUnpaid ? { onProbation: true, notice: PROBATION_LEAVE_MESSAGE } : {}) }
        : leaveRequest,
      { status: 201 },
    );
  } catch (error) {
    console.error("Error creating leave request:", error);
    const msg = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

const EXTENSION_TO_MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
};

async function mirrorLeaveDocToDrive(args: {
  employeeId: string;
  documentUrl: string;
  documentFileName?: string;
  leaveRequestId: string;
  leaveTypeCode: string;
  startDate: string;
}): Promise<{ id: string; webViewLink: string | null } | null> {
  const localPrefix = "/api/uploads/";
  if (!args.documentUrl.startsWith(localPrefix)) return null;
  const uniqueName = args.documentUrl.slice(localPrefix.length);
  const uploadsDir = process.env.UPLOAD_DIR || path.join(process.cwd(), "uploads");
  const filePath = path.join(uploadsDir, uniqueName);
  const buffer = await readFile(filePath);
  const ext = path.extname(uniqueName).toLowerCase();
  const mime = EXTENSION_TO_MIME[ext] || "application/octet-stream";

  const isMedical = ["MC", "SL", "MEDICAL"].includes(args.leaveTypeCode);
  const subfolder = isMedical ? "Medical Certificates" : "Other Documents";
  const folderId = await getEmployeeSubfolderId(args.employeeId, subfolder);
  if (!folderId) return null;

  const driveName = `${args.startDate.slice(0, 10)}_${args.leaveRequestId}${args.documentFileName ? `_${args.documentFileName}` : ext}`;
  const drive = await getDriveClient();
  const created = await drive.files.create({
    requestBody: { name: driveName, parents: [folderId] },
    media: { mimeType: mime, body: Readable.from(buffer) },
    fields: "id, webViewLink",
    supportsAllDrives: true,
  });
  if (!created.data.id) return null;
  return { id: created.data.id, webViewLink: created.data.webViewLink ?? null };
}
