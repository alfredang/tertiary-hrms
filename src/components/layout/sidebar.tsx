"use client";

import { Fragment, useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { cn } from "@/lib/utils";
import { TEMPLATES, TEMPLATE_KEYS } from "@/lib/email-templates/defaults";
import { useViewMode } from "./view-mode-context";
import { WORKFLOW_CATEGORIES, type WorkflowId } from "@/lib/workflow-list";
import { agentProfiles } from "@/lib/agent-profiles";
import { scheduleHref, schedulesByTime, scheduleWords } from "@/lib/workflow-schedules";
import { hasTrainerAdminAccess } from "@/lib/trainer-access-client";
import {
  UserCheck,
  MailCheck,
  LayoutDashboard,
  Users,
  BarChart3,
  Network,
  Bot,
  UserPlus,
  User,
  Clock,
  Receipt,
  DollarSign,
  Calculator,
  TrendingDown,
  TrendingUp,
  Calendar,
  Settings,
  ChevronRight,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  Building2,
  KeyRound,
  Mail,
  Webhook,
  CalendarDays,
  Stethoscope,
  ClipboardList,
  FolderOpen,
  FileSliders,
  BookOpen,
  ShieldCheck,
  Timer,
  AlarmClock,
  GraduationCap,
  Scale,
  RotateCcw,
  FileText,
  CalendarClock,
  UserX,
  RefreshCw,
  Wallet,
  FileUp,
  PlugZap,
  ClipboardCheck,
  Cake,
  Star,
} from "lucide-react";

type IconType = React.ComponentType<{ className?: string }>;
type Grandchild = { name: string; href: string };
type Child = {
  name: string;
  href: string;
  icon?: IconType;
  children?: Grandchild[];
  external?: boolean;
  adminOnly?: true;
  financeOnly?: true; // admin view, accountant view, or a real ACCOUNTANT
  internOrAdmin?: true; // intern view or admin view only (Payback: interns only, Alfred 27 Nov 2026)
  exact?: true; // match the route exactly instead of by prefix
};
type NavItem = {
  name: string;
  adminName?: string; // override label shown in admin view
  href: string;
  icon: IconType;
  adminOnly?: true;
  noAccountant?: true;
  financeOnly?: true;
  hideForIntern?: true;
  internOnly?: true;  // visible only in intern view (and accountant view when allowAccountant is set)
  staffOnly?: true;   // visible only in staff/intern view (hidden for admin + accountant)
  allowAccountant?: true; // exception: a staffOnly item that should ALSO show in accountant view
  trainerAdminOnly?: true; // TRAINER_ADMIN holders only; for admins, in the admin and Trainer Admin views only
  notUnder?: string[]; // sub-paths that belong to another link, so this one is not highlighted there
  children?: Child[];
  /** Sub-heading inside the section, which folds on its own (Agentic Workflows). */
  category?: { id: string; label: string };
  /** A scheduled task: its time shows in place of the icon. Left out of the narrow, icons-only sidebar. */
  schedule?: { time: string; words: string };
};

type NavGroup = {
  id: string;
  /** Section heading. A group without one (Dashboard) is always shown and cannot be folded. */
  label?: string;
  items: NavItem[];
};

const WORKFLOW_ICONS: Record<WorkflowId, IconType> = {
  "probation-confirmation": UserCheck,
  "internship-end": UserX,
  "annual-appraisal": Star,
  "leave-application": CalendarDays,
  "mc-application": Stethoscope,
  "time-off": Timer,
  payback: RotateCcw,
  "expense-claim": Receipt,
  "annual-leave-reset": RefreshCw,
  "cpf-submission": ShieldCheck,
  "month-end-payroll": Wallet,
  "monthly-payslip": MailCheck,
  "bank-statement-import": FileUp,
  "bank-reconciliation": Scale,
  "quickbooks-check": PlugZap,
  "clock-in-out": AlarmClock,
  "hr-compliance": ClipboardCheck,
  "morning-notices": Cake,
  "woods-square-invite": Building2,
};

// Sidebar sections (Alfred, 20 Nov 2026). Each heading folds its section; rows keep the same
// indentation as before. A section with nothing visible for the current role/view is not drawn.
const navigationGroups: NavGroup[] = [
  {
    id: "home",
    items: [
      { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard, notUnder: ["/dashboard/analytics"] },
      // HR Analytics, right after the dashboard, admin only (Alfred, 17 Dec 2026).
      { name: "HR Analytics", href: "/dashboard/analytics", icon: BarChart3, adminOnly: true as const },
    ],
  },
  {
    id: "my-stuff",
    label: "My Stuff",
    items: [
      { name: "My Profile", href: "/profile", icon: User },
      // Not for accountants or the Trainer Admin view: they have no leave or MC (Alfred, 22 Nov 2026).
      { name: "Calendar", href: "/calendar", icon: Calendar, noAccountant: true as const },
      // Staff only: interns are not appraised (Alfred, 26 Dec 2026).
      { name: "My Appraisal", href: "/appraisals", icon: Star, staffOnly: true as const, allowAccountant: true as const, hideForIntern: true as const },
    ],
  },
  {
    id: "people",
    label: "People",
    items: [
      // Organisation chart, for everyone (Alfred, 17 Dec 2026; structure in src/lib/org-chart.ts).
      { name: "Org Chart", href: "/org-chart", icon: Network },
      { name: "Employees", adminName: "Staff", href: "/employees", icon: Users, adminOnly: true as const },
      { name: "Interns", href: "/interns", icon: UserPlus, adminOnly: true as const },
      // Annual appraisals: forms to score, progress and the yearly setup (Alfred, 26 Dec 2026).
      { name: "Appraisals", href: "/appraisals", icon: Star, adminOnly: true as const },
      { name: "Trainers", href: "/trainers", icon: GraduationCap, trainerAdminOnly: true as const },
      // The AI agents in the workforce, one card each (Alfred, 17 Dec 2026; list in src/lib/org-chart.ts).
      { name: "AI Agents", href: "/ai-agents", icon: Bot, adminOnly: true as const },
    ],
  },
  {
    id: "processes",
    label: "Processes",
    items: [
      {
        name: "Leave Application",
        adminName: "Leave Management",
        href: "/leave",
        icon: Clock,
        noAccountant: true as const,
        children: [
          { name: "Annual Leave", href: "/leave/annual", icon: CalendarDays },
          { name: "Medical Leave", href: "/leave/medical", icon: Stethoscope },
          // Pay back No Pay Leave or MC by working an off day: interns only (Alfred, 27 Nov 2026).
          { name: "Payback", href: "/leave/payback", icon: RotateCcw, internOrAdmin: true as const },
        ],
      },
      { name: "Time Off Application", adminName: "Time Off Approvals", href: "/time-off", icon: Timer, noAccountant: true as const },
      // Clock In/Out and Timesheet: interns, plus the accountant view (Alfred, 20 Nov 2026).
      { name: "Clock In/Out", href: "/attendance", icon: AlarmClock, staffOnly: true as const, allowAccountant: true as const },
      // Timesheets are for interns (and the accountant view). Staff log public-holiday work for Off In Lieu on the same page
      // (a public holiday on their working day; Alfred, 27 Nov 2026).
      { name: "Timesheet", href: "/timesheet", icon: ClipboardList, staffOnly: true as const, internOnly: true as const, allowAccountant: true as const },
      { name: "Off In Lieu", href: "/timesheet", icon: ClipboardList, staffOnly: true as const, hideForIntern: true as const },
      // Admin: one Timesheet page (intern clock-in days/hours, missing punches, Off In Lieu approvals)
      { name: "Timesheet", href: "/timesheet/overview", icon: ClipboardList, adminOnly: true as const },
      { name: "Woods Square Invite", href: "/woods-square", icon: Building2, adminOnly: true as const },
      { name: "Woods Square Access", href: "/woods-square-access", icon: KeyRound, staffOnly: true as const, allowAccountant: true as const },
    ],
  },
  {
    id: "finance",
    label: "Finance",
    items: [
      {
        name: "Accounting",
        href: "/accounting",
        icon: Calculator,
        financeOnly: true as const,
        children: [
          { name: "Expense Tracking", href: "/accounting/expense-tracking", icon: TrendingDown },
          { name: "Income Tracking", href: "/accounting/income-tracking", icon: TrendingUp },
          { name: "Bank Reconciliation", href: "/accounting/reconciliation", icon: Scale },
          {
            name: "Bank Statements",
            href: "/accounting/bank-statements",
            icon: FolderOpen,
          },
        ],
      },
      { name: "Expense Claims", adminName: "Claim Management", href: "/expenses", icon: Receipt, noAccountant: true as const },
      {
        name: "Payroll",
        adminName: "Payroll Management",
        href: "/payroll",
        icon: DollarSign,
        // Interns see their own payslips too (Alfred, 26 Nov 2026).
        children: [
          { name: "Payroll", href: "/payroll", icon: DollarSign, exact: true as const },
          { name: "Process Payroll", href: "/payroll/generate", icon: ShieldCheck, adminOnly: true as const },
          { name: "CPF Submission", href: "/payroll/cpf-submissions", icon: FileText, financeOnly: true as const },
        ],
      },
    ],
  },
  {
    // Agentic Workflows (Alfred, 17 Dec 2026): jobs the HRMS runs by itself, each with its own page.
    id: "workflows",
    label: "Agentic Workflows",
    items: [
      // One category per kind of work; the list is src/lib/workflow-list.ts.
      ...WORKFLOW_CATEGORIES.flatMap((c) =>
        c.items.map((w) => ({ name: w.title, href: `/workflows/${w.id}`, icon: WORKFLOW_ICONS[w.id], adminOnly: true as const, category: { id: c.id, label: c.label } })),
      ),
    ],
  },
  {
    // Every scheduled task by time of day (Alfred, 26 Dec 2026); the list is src/lib/workflow-schedules.ts.
    id: "schedules",
    label: "Schedules",
    items: [
      { name: "All Schedules", href: "/schedules", icon: CalendarClock, adminOnly: true as const },
      ...schedulesByTime().map((s) => ({
        name: s.title, href: scheduleHref(s), icon: CalendarClock, adminOnly: true as const, schedule: { time: s.time, words: scheduleWords(s) },
      })),
      // The jobs on the AI agents' own servers, one folded sub-heading per agent (src/lib/agent-profiles.ts).
      ...agentProfiles().flatMap((a) =>
        a.jobs.map((j) => ({
          name: j.title, href: `${a.href}#schedules`, icon: Bot, adminOnly: true as const, schedule: { time: j.at, words: j.when },
          category: { id: `agent-${a.employeeId}`, label: `${a.name} (AI Agent)` },
        })),
      ),
    ],
  },
  {
    id: "documents",
    label: "Documents",
    items: [{ name: "SOP", href: "/sop", icon: BookOpen }],
  },
  {
    id: "system",
    label: "System",
    items: [
      {
        name: "Settings",
        href: "/settings",
        icon: Settings,
        adminOnly: true as const,
        children: [
          { name: "Company Info", href: "/settings/company", icon: Building2 },
          { name: "Credentials", href: "/settings/credentials", icon: KeyRound },
          {
            name: "Email Templates",
            href: "/settings/email-templates",
            icon: Mail,
            children: TEMPLATE_KEYS.map((k) => ({
              name: TEMPLATES[k].label,
              href: `/settings/email-templates/${k.toLowerCase().replace(/_/g, "-")}`,
            })),
          },
          { name: "Leave Policy", href: "/settings/leave-policy", icon: FileSliders },
          { name: "Webhooks", href: "/settings/webhooks", icon: Webhook },
          { name: "Payslip Template", href: "/settings/payslip-template", icon: DollarSign },
          { name: "Cron Jobs", href: "/settings/cron-jobs", icon: Clock },
          // The shared Drive folder "100 HRMS" that holds every HRMS file (Alfred, 17 Dec 2026).
          { name: "HRMS Drive Folder", href: "https://drive.google.com/drive/folders/1V54yPWcwQoNWzps2Dz_P0wvj5gBHh6rS", icon: FolderOpen, external: true },
        ],
      },
    ],
  },
];

// New name on 26 Dec 2026, so every section starts open again for everyone.
const CLOSED_GROUPS_KEY = "sidebarClosedSections";

/** The sidebar of the Trainer Admin view. */
function navItemActive(item: NavItem, pathname: string): boolean {
  if (item.notUnder?.some((p) => pathname === p || pathname.startsWith(p + "/"))) return false;
  return pathname === item.href || pathname.startsWith(item.href + "/");
}

const TRAINER_VIEW_HREFS = ["/dashboard", "/profile", "/trainers", "/sop"];

export function Sidebar({
  role,
  companyShortName,
  companyLogo,
}: {
  role?: string;
  companyShortName?: string;
  companyLogo?: string | null;
}) {
  const pathname = usePathname();
  const { data: session } = useSession();
  const actualRoles: string[] = (session?.user as any)?.roles ?? (role ? [role] : ["STAFF"]);

  // viewAs is read from the client ViewModeContext — toggling it is a
  // synchronous React state update, no server round-trip, no flash.
  const { viewMode: viewAs } = useViewMode();
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    const stored = localStorage.getItem("sidebarCollapsed") === "true";
    setCollapsed(stored);
  }, []);

  // Main sections start open; one the user folds is remembered per browser. Sub-items start folded
  // (Alfred, 26 Dec 2026), except the group that holds the current page.
  const [closedGroups, setClosedGroups] = useState<string[]>([]);
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(CLOSED_GROUPS_KEY) ?? "[]");
      if (Array.isArray(stored)) setClosedGroups(stored.filter((g) => typeof g === "string"));
    } catch {
      // unreadable value: keep every section open
    }
  }, []);
  const toggleGroup = (id: string) => {
    setClosedGroups((prev) => {
      const next = prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id];
      localStorage.setItem(CLOSED_GROUPS_KEY, JSON.stringify(next));
      return next;
    });
  };

  // Sub-headings (Agentic Workflows) opened or folded by hand; not remembered.
  const [categoryToggles, setCategoryToggles] = useState<Record<string, boolean>>({});

  useEffect(() => {
    document.documentElement.style.setProperty("--sidebar-w", collapsed ? "5rem" : "18rem");
  }, [collapsed]);

  const toggleCollapsed = () => {
    setCollapsed((c) => {
      const next = !c;
      localStorage.setItem("sidebarCollapsed", String(next));
      return next;
    });
  };

  const isActualAdmin = role === "ADMIN" || role === "HR" || role === "MANAGER";
  // Trainer Admin is its own role (TRAINER_ADMIN), independent of the view mode.
  const isTrainerAdmin = hasTrainerAdminAccess(actualRoles);
  const isAdmin = isActualAdmin && viewAs === "admin";
  // Finance: admins respect viewAs; pure accountant role always sees finance
  const canSeeFinance = isActualAdmin
    ? viewAs === "admin" || viewAs === "accountant"
    : actualRoles.some((r) => r.toUpperCase() === "ACCOUNTANT");
  // Accountant view hides the calendar and the leave pages (no leave or MC; Alfred, 22 Nov 2026).
  const isAccountantView = isActualAdmin
    ? viewAs === "accountant"
    : actualRoles.some((r) => r.toUpperCase() === "ACCOUNTANT") && !isActualAdmin;
  // Trainer Admin view (Alfred, 20 Nov 2026; every TRAINER_ADMIN holder since 22 Nov 2026, e.g. Deepa):
  // shows only Dashboard, My Stuff, People → Trainer Admin and Documents.
  const isTrainerView = isTrainerAdmin && viewAs === "trainer";
  // Intern view: admins respect viewAs; pure intern role always sees intern view
  const isInternView = isActualAdmin
    ? viewAs === "intern"
    : actualRoles.length > 0 && actualRoles.every((r) => r.toUpperCase() === "INTERN");

  const isVisible = (item: NavItem): boolean => {
    if (isTrainerView) return TRAINER_VIEW_HREFS.includes(item.href);
    // Trainers shows in the admin view and the Trainer Admin view only (Alfred, 21 Nov 2026,
    // replaces the 20 Nov rule): an admin who switched to staff, intern or accountant does not
    // see it. A holder who is not an admin has no View As menu, so keeps the link.
    if (item.trainerAdminOnly) return isTrainerAdmin && (!isActualAdmin || viewAs === "admin");
    if (item.adminOnly && !isAdmin) return false;
    if (item.financeOnly && !canSeeFinance) return false;
    if (item.noAccountant && isAccountantView) return false;
    if (item.hideForIntern && isInternView) return false;
    if (item.internOnly && !isInternView && !(isAccountantView && item.allowAccountant)) return false;
    if (item.staffOnly && (isAdmin || (isAccountantView && !item.allowAccountant))) return false;
    return true;
  };

  return (
    <div className={cn("flex grow flex-col gap-y-3 pt-3", collapsed ? "px-2" : "px-6")}>
      {/* Logo + collapse toggle */}
      <div className={cn("flex h-14 shrink-0 items-center", collapsed ? "flex-col gap-2" : "gap-3")}>
        <div className="w-10 h-10 bg-primary rounded-xl flex items-center justify-center overflow-hidden shrink-0">
          {companyLogo ? (
            <Image src={companyLogo} alt="Logo" width={40} height={40} className="object-contain" unoptimized />
          ) : (
            <span className="text-lg font-bold text-on-color">HR</span>
          )}
        </div>
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-white line-clamp-2 leading-tight">{companyShortName ?? "TIA HRMS"}</p>
          </div>
        )}
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="rounded-md p-1.5 text-gray-400 hover:bg-gray-800 hover:text-white"
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex flex-1 flex-col">
        <ul role="list" className="flex flex-1 flex-col gap-y-0.5">
          {navigationGroups.map((group, groupIndex) => {
            const items = group.items.filter((i) => isVisible(i) && !(collapsed && i.schedule));
            if (items.length === 0) return null;
            const open = !group.label || collapsed || !closedGroups.includes(group.id);
            const holdsActive = items.some((i) => navItemActive(i, pathname));
            return (
              <Fragment key={group.id}>
                {group.label && !collapsed && (
                  <li className="mt-2">
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.id)}
                      aria-expanded={open}
                      className={cn(
                        "flex w-full items-center justify-between rounded-md px-3 py-1 text-[11px] font-semibold uppercase tracking-wider transition-colors hover:text-gray-200",
                        // A folded section that holds the current page keeps a visible cue.
                        !open && holdsActive ? "text-primary" : "text-gray-500",
                      )}
                    >
                      <span>{group.label}</span>
                      {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                    </button>
                  </li>
                )}
                {group.label && collapsed && groupIndex > 0 && (
                  <li aria-hidden className="mx-2 my-1 border-t border-gray-800" />
                )}
                {open &&
                  items.map((item, i) => {
                    const category = collapsed ? undefined : item.category;
                    const key = category && `${group.id}:${category.id}`;
                    const starts = category && items[i - 1]?.category?.id !== category.id;
                    const active = !!category && items.some((o) => o.category?.id === category.id && navItemActive(o, pathname));
                    const categoryOpen = !key || (categoryToggles[key] ?? active);
                    return (
                      <Fragment key={`${item.name}:${item.href}:${item.schedule?.time ?? ""}`}>
                        {starts && key && (
                          <li className="mt-1">
                            <button
                              type="button"
                              onClick={() => setCategoryToggles((t) => ({ ...t, [key]: !categoryOpen }))}
                              aria-expanded={categoryOpen}
                              className={cn(
                                "flex w-full items-center justify-between rounded-md px-3 py-1 text-xs font-semibold transition-colors hover:text-gray-200",
                                !categoryOpen && active ? "text-primary" : "text-gray-400",
                              )}
                            >
                              <span>{category.label}</span>
                              {categoryOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                            </button>
                          </li>
                        )}
                        {categoryOpen && (
                          <TopLevelNavItem
                            item={item}
                            pathname={pathname}
                            collapsed={collapsed}
                            isAdmin={isAdmin}
                            isInternView={isInternView}
                            canSeeFinance={canSeeFinance}
                          />
                        )}
                      </Fragment>
                    );
                  })}
              </Fragment>
            );
          })}
        </ul>
      </nav>

      {!collapsed && (
        <div className="pb-3 text-left text-xs text-gray-500">
          version {process.env.NEXT_PUBLIC_BUILD_DATE} ({process.env.NEXT_PUBLIC_GIT_COMMIT})
        </div>
      )}
    </div>
  );
}

// A top-level sidebar entry. When it has children, a chevron is shown that
// toggles the submenu; clicking the label/icon still navigates to the item's
// href. Default open state mirrors the route (open when the route is active);
// once the user clicks the chevron they take over the state.
function TopLevelNavItem({
  item,
  pathname,
  collapsed,
  isAdmin,
  isInternView,
  canSeeFinance,
}: {
  item: NavItem;
  isInternView: boolean;
  pathname: string;
  collapsed: boolean;
  isAdmin: boolean;
  canSeeFinance: boolean;
}) {
  // Children may be admin-gated (e.g. Process Payroll). Drop hidden ones up front so
  // the expand chevron disappears too when nothing is left to show.
  const visibleChildren = item.children?.filter(
    (c) => (!c.adminOnly || isAdmin) && (!c.financeOnly || canSeeFinance) && (!c.internOrAdmin || isAdmin || isInternView),
  );
  const children = visibleChildren && visibleChildren.length > 0 ? visibleChildren : undefined;
  const isActive = navItemActive(item, pathname);
  const [manuallyOpen, setManuallyOpen] = useState<boolean | null>(null);
  const expanded = manuallyOpen ?? isActive;
  const label = isAdmin && item.adminName ? item.adminName : item.name;

  return (
    <li>
      <div
        className={cn(
          "group flex items-center rounded-xl text-sm font-medium transition-all",
          isActive && !children
            ? "bg-primary text-on-color"
            : isActive && children
              ? "bg-gray-800 text-white"
              : "text-gray-300 hover:bg-gray-800",
        )}
      >
        <Link
          href={item.href}
          title={item.schedule ? `${label}: ${item.schedule.words}` : collapsed ? label : undefined}
          className={cn(
            // Compact on desktop; taller in the phone drawer, where rows are tapped.
            "flex items-center gap-x-3 flex-1 min-w-0 py-2.5 lg:py-1.5",
            collapsed ? "justify-center px-2" : "px-3",
          )}
        >
          {item.schedule ? (
            <span className="w-9 shrink-0 text-xs tabular-nums text-gray-400 group-hover:text-gray-200">{item.schedule.time}</span>
          ) : (
            <item.icon
              className={cn(
                "h-5 w-5 shrink-0",
                // Inherit the row colour: white on the blue active fill, ink on the light "open group" fill.
                isActive ? "text-current" : "text-gray-400 group-hover:text-gray-200",
              )}
            />
          )}
          {!collapsed && <span className="flex-1 truncate">{label}</span>}
        </Link>
        {!collapsed && children && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setManuallyOpen(!expanded);
            }}
            aria-label={expanded ? `Collapse ${label}` : `Expand ${label}`}
            aria-expanded={expanded}
            className="px-2.5 py-2.5 lg:py-1.5 rounded-md hover:bg-gray-700/60 transition-colors shrink-0"
          >
            {expanded ? (
              <ChevronDown className="h-4 w-4 opacity-70" />
            ) : (
              <ChevronRight className="h-4 w-4 opacity-70" />
            )}
          </button>
        )}
      </div>

      {!collapsed && expanded && children && (
        <ul className="mt-0.5 ml-4 border-l border-gray-800 pl-3 space-y-0.5">
          {children.map((child) => (
            <NestedChildRow key={child.href} child={child} pathname={pathname} />
          ))}
        </ul>
      )}
    </li>
  );
}

// A second-level sidebar row that may itself have grandchildren (a third-level
// nested list). The chevron is a separate button that toggles open/close;
// the rest of the row remains a Link so clicking the label still navigates.
// Default open state mirrors the route — open when active.
function NestedChildRow({
  child,
  pathname,
}: {
  child: Child;
  pathname: string;
}) {
  const grandchildren = child.children;
  // `exact` is for a child that points at its own parent's route (e.g. the
  // "Payroll" row under Payroll Management). Prefix matching would light it up
  // on every sibling route such as /payroll/generate.
  const childActive = child.exact
    ? pathname === child.href
    : pathname === child.href || pathname.startsWith(child.href + "/");
  const [manuallyOpen, setManuallyOpen] = useState<boolean | null>(null);
  // route-driven default, overridable by user click
  const expanded = manuallyOpen ?? childActive;

  return (
    <li>
      <div
        className={cn(
          "group flex items-center rounded-lg text-sm transition-all",
          childActive && !grandchildren
            ? "bg-primary text-on-color"
            : childActive && grandchildren
              ? "bg-gray-800 text-white"
              : "text-gray-400 hover:bg-gray-800 hover:text-gray-100",
        )}
      >
        {child.external ? (
          <a
            href={child.href}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-x-3 flex-1 px-3 py-2 lg:py-1 min-w-0"
          >
            {child.icon && (
              <child.icon className="h-4 w-4 shrink-0 text-gray-500 group-hover:text-gray-200" />
            )}
            <span className="flex-1 truncate">{child.name}</span>
          </a>
        ) : (
          <Link href={child.href} className="flex items-center gap-x-3 flex-1 px-3 py-2 lg:py-1 min-w-0">
            {child.icon && (
              <child.icon
                className={cn(
                  "h-4 w-4 shrink-0",
                  childActive ? "text-current" : "text-gray-500 group-hover:text-gray-200",
                )}
              />
            )}
            <span className="flex-1 truncate">{child.name}</span>
          </Link>
        )}
        {grandchildren && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setManuallyOpen(!expanded);
            }}
            aria-label={expanded ? "Collapse submenu" : "Expand submenu"}
            aria-expanded={expanded}
            className="px-2 py-2 lg:py-1 rounded-md hover:bg-gray-700/60 transition-colors shrink-0"
          >
            {expanded ? (
              <ChevronDown className="h-3.5 w-3.5 opacity-70" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 opacity-70" />
            )}
          </button>
        )}
      </div>

      {grandchildren && expanded && (
        <ul className="mt-0.5 ml-3 border-l border-gray-800 pl-3 space-y-0.5">
          {grandchildren.map((g) => {
            const gActive = pathname === g.href;
            return (
              <li key={g.href}>
                <Link
                  href={g.href}
                  className={cn(
                    "block rounded-md px-3 py-1.5 lg:py-1 text-xs transition-all",
                    gActive
                      ? "bg-primary/80 text-on-color"
                      : "text-gray-400 hover:bg-gray-800 hover:text-gray-100",
                  )}
                >
                  {g.name}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}
