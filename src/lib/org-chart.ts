/**
 * Organisation chart (Alfred, 17 Dec 2026): CEO → Director → departments, with the AI agents
 * placed in their department as part of the workforce. People are named by employeeId; the page
 * reads their photo and status from the Employee row, and anyone no longer ACTIVE drops off.
 * Change the structure here, not on the page.
 */

export type OrgPersonSpec = { kind: "person"; employeeId: string; name: string; role?: string };
/** AI agents have an ID of their own series (A0001…; Alfred, 26 Dec 2026). They are not Employee rows: those feed payroll, leave and headcount. */
export type OrgAgentSpec = { kind: "agent"; employeeId: string; name: string; role: string; platform: string; host: string };
export type OrgMemberSpec = OrgPersonSpec | OrgAgentSpec;

export type OrgDepartmentSpec = {
  id: string;
  name: string;
  /** Tailwind classes, written out in full so the build keeps them. */
  tone: { bar: string; text: string; soft: string; border: string };
  /** The same colour for the PDF. */
  rgb: [number, number, number];
  members: OrgMemberSpec[];
};

const person = (employeeId: string, name: string, role?: string): OrgPersonSpec => ({ kind: "person", employeeId, name, role });
const agent = (employeeId: string, name: string, role: string, platform: string, host: string): OrgAgentSpec => ({ kind: "agent", employeeId, name, role, platform, host });

export const ORG_LEADERS: OrgPersonSpec[] = [
  person("E0001", "Dr. Alfred Ang", "CEO"),
  person("E0002", "Tan Soik Ching", "Director"),
];

export const ORG_DEPARTMENTS: OrgDepartmentSpec[] = [
  {
    id: "training",
    rgb: [14, 165, 233],
    name: "Training",
    tone: { bar: "bg-sky-500", text: "text-sky-400", soft: "bg-sky-500/10", border: "border-sky-500/40" },
    members: [
      person("E0005", "Jyoti Chopra", "Trainer, Curriculum Developer"),
      person("E0010", "Tan Woei Ming", "Trainer"),
      person("E0014", "Ang See Siang", "Trainer"),
    ],
  },
  {
    id: "finance",
    rgb: [16, 185, 129],
    name: "Finance",
    tone: { bar: "bg-emerald-500", text: "text-emerald-400", soft: "bg-emerald-500/10", border: "border-emerald-500/40" },
    members: [
      person("E0008", "Sylvia Tan", "Finance Executive"),
      person("E0012", "Nur Zulaikha", "Finance Executive"),
      person("E0011", "Kandasamy Lakshaya", "Finance Executive"),
      person("E10001", "Deepa Arumugam", "AI Finance"),
      person("E0006", "Jasmine Sho", "Accountant"),
      agent("A0003", "Orion", "Finance", "OpenClaw", "Hostinger VPS 3"),
    ],
  },
  {
    id: "operation",
    rgb: [245, 158, 11],
    name: "Operation",
    tone: { bar: "bg-amber-500", text: "text-amber-400", soft: "bg-amber-500/10", border: "border-amber-500/40" },
    members: [
      person("E10000", "Danny Choy", "AI Operations"),
      person("E10001", "Deepa Arumugam", "AI Operations"),
      person("E0009", "Marcus Woon", "IT Support"),
      person("I0004", "Femina Jasmin", "AI Engineer"),
      person("I0002", "Amanda Halim", "AI Engineer"),
      agent("A0001", "Kael", "Operation", "OpenClaw", "Hostinger VPS 2"),
      agent("A0002", "Jarvis", "Operation", "Hermes Agent", "Hostinger VPS 1"),
    ],
  },
  {
    id: "admin",
    rgb: [139, 92, 246],
    name: "Admin",
    tone: { bar: "bg-violet-500", text: "text-violet-400", soft: "bg-violet-500/10", border: "border-violet-500/40" },
    members: [
      person("E0003", "Ang Ming Xuan", "Business Development Manager"),
      person("E0004", "Tan Swee Eng", "Admin"),
      person("I0013", "Cheryl Lim", "Intern (ITE)"),
      person("I0014", "Chloe Lo", "Intern (ITE)"),
      person("I0012", "Kenneth Wang", "Intern (ITE)"),
    ],
  },
  {
    id: "support",
    rgb: [244, 63, 94],
    name: "Customer Support",
    tone: { bar: "bg-rose-500", text: "text-rose-400", soft: "bg-rose-500/10", border: "border-rose-500/40" },
    members: [
      person("E10000", "Danny Choy", "AI Customer Support"),
      person("E10001", "Deepa Arumugam", "AI Customer Support"),
      agent("A0004", "Tael", "Customer Support", "Hermes Agent", "Hostinger VPS 2"),
    ],
  },
];

/** What the page needs from an Employee row. */
export type OrgEmployee = {
  id: string;
  employeeId: string;
  position: string | null;
  avatarUrl: string | null;
  status: string;
  employmentType: string;
  roles: string[];
};

export type OrgPersonCard = {
  kind: "person";
  key: string;
  id: string;
  name: string;
  role: string;
  avatarUrl: string | null;
  intern: boolean;
  partTime: boolean;
};
export type OrgAgentCard = OrgAgentSpec & { key: string };
export type OrgCard = OrgPersonCard | OrgAgentCard;
export type OrgDepartmentView = Omit<OrgDepartmentSpec, "members"> & { members: OrgCard[]; people: number; agents: number };

export type OrgAgentView = OrgAgentSpec & {
  departmentId: string;
  department: string;
  tone: OrgDepartmentSpec["tone"];
};

/** The agent's profile page. */
export const agentPath = (name: string): string => `/ai-agents/${name.toLowerCase()}`;

/** Every AI agent in the workforce, in chart order, with its department (People → AI Agents). */
export function orgAgents(): OrgAgentView[] {
  const seen = new Set<string>();
  const out: OrgAgentView[] = [];
  for (const d of ORG_DEPARTMENTS) {
    for (const m of d.members) {
      if (m.kind !== "agent" || seen.has(m.name)) continue;
      seen.add(m.name);
      out.push({ ...m, departmentId: d.id, department: d.name, tone: d.tone });
    }
  }
  return out;
}

/** All the employeeIds the chart names, for one database read. */
export function orgEmployeeIds(): string[] {
  const ids = [...ORG_LEADERS, ...ORG_DEPARTMENTS.flatMap((d) => d.members)]
    .filter((m): m is OrgPersonSpec => m.kind === "person")
    .map((m) => m.employeeId);
  return Array.from(new Set(ids));
}

function personCard(spec: OrgPersonSpec, e: OrgEmployee | undefined, key: string): OrgPersonCard | null {
  if (!e || e.status !== "ACTIVE") return null;
  const intern = e.roles.length === 1 && e.roles[0] === "INTERN";
  return {
    kind: "person",
    key,
    id: e.id,
    name: spec.name,
    role: spec.role || e.position || (intern ? "Intern" : ""),
    avatarUrl: e.avatarUrl,
    intern,
    partTime: e.employmentType === "PART_TIME",
  };
}

/** The chart with each person resolved; people not found or no longer ACTIVE are left out. */
export function buildOrgChart(employees: OrgEmployee[]): {
  leaders: OrgPersonCard[];
  departments: OrgDepartmentView[];
  totals: { people: number; agents: number; departments: number };
} {
  const byId = new Map(employees.map((e) => [e.employeeId, e]));
  const leaders = ORG_LEADERS.map((l) => personCard(l, byId.get(l.employeeId), `lead-${l.employeeId}`)).filter(
    (c): c is OrgPersonCard => c !== null,
  );
  const departments = ORG_DEPARTMENTS.map((d) => {
    const members = d.members
      .map((m, i): OrgCard | null =>
        m.kind === "agent" ? { ...m, key: `${d.id}-agent-${i}` } : personCard(m, byId.get(m.employeeId), `${d.id}-${m.employeeId}`),
      )
      .filter((c): c is OrgCard => c !== null);
    return {
      id: d.id,
      name: d.name,
      tone: d.tone,
      rgb: d.rgb,
      members,
      people: members.filter((m) => m.kind === "person").length,
      agents: members.filter((m) => m.kind === "agent").length,
    };
  }).filter((d) => d.members.length > 0);

  // A person in two departments (Deepa) counts once.
  const people = new Set([...leaders, ...departments.flatMap((d) => d.members)].filter((m) => m.kind === "person").map((m) => (m as OrgPersonCard).id));
  const agents = new Set(departments.flatMap((d) => d.members).filter((m) => m.kind === "agent").map((m) => m.name));
  return { leaders, departments, totals: { people: people.size, agents: agents.size, departments: departments.length } };
}

export function initials(name: string): string {
  const words = name.replace(/^Dr\.?\s+/i, "").split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? "") + (words[1]?.[0] ?? "")).toUpperCase();
}
