import { Users, GraduationCap, Inbox, Briefcase, Clock, Hourglass } from "lucide-react";
import { KpiTiles } from "@/components/dashboard/kpi-tiles";

export interface AdminKpiData {
  staff: number;
  fullTime: number;
  partTime: number;
  probation: number;
  interns: number;
  onLeaveToday: { name: string; category: string }[];
  pendingTotal: number;
  alertsTotal: number;
  alertsHigh: number;
  leaveYtd: number;
  mcYtd: number;
  nplYtd: number;
  leaveMonth: number;
  mcMonth: number;
  nplMonth: number;
  internHoursWeek: number;
  missingClockOuts: number;
  monthLabel: string;
}

/**
 * Six clickable KPI tiles (Alfred, 17 Dec 2026): total staff, full time, part time, on probation,
 * interns, approvals pending. Staff counts are active staff (not interns).
 * Leave, MC, alerts and intern hours stay one click away on Analytics and HR Insights.
 */
export function AdminKpis(d: AdminKpiData) {
  return (
    <KpiTiles
      tiles={[
        { label: "Total Staff", value: String(d.staff), sub: "Active staff", href: "/employees", icon: Users },
        { label: "Total Full Time Staff", value: String(d.fullTime), sub: "Active full-time staff", href: "/employees", icon: Briefcase },
        { label: "Total Part Time Staff", value: String(d.partTime), sub: "Active part-time staff", href: "/employees", icon: Clock },
        { label: "Total Probation", value: String(d.probation), sub: "Staff on probation", href: "/employees", icon: Hourglass },
        { label: "Total Interns", value: String(d.interns), sub: "Active interns", href: "/interns", icon: GraduationCap },
        { label: "Total Approvals Pending", value: String(d.pendingTotal), sub: d.pendingTotal ? "Leave, MC, claims, punches" : "Nothing waiting", href: "/dashboard/insights#approvals", icon: Inbox, attention: d.pendingTotal > 0 },
      ]}
    />
  );
}
