/**
 * Profiles of the AI agents (Alfred, 26 Dec 2026): what each one does and the jobs scheduled on its own server.
 * Name, employee ID, department, platform and server come from the org chart (org-chart.ts).
 *
 * The HRMS does not run these jobs and cannot see them: they are a copy, read on `jobsReadOn` with
 * `openclaw cron list` on the agent's server. Update both together. No date = the server has not been read.
 */
import { agentPath, orgAgents, type OrgAgentView } from "./org-chart";

export interface AgentJob {
  title: string;
  task: string;
  /** In words, Singapore time: "Every day at 08:00". */
  when: string;
  /** For the sidebar, at most 5 characters: "08:00", or "15m" for every 15 minutes. */
  at: string;
}

export interface AgentDetails {
  about: string | null;
  duties: string[];
  channels: string[];
  jobsReadOn: string | null;
  jobs: AgentJob[];
}

export type AgentProfile = OrgAgentView & AgentDetails & { href: string };

const NOT_READ = { jobsReadOn: null, jobs: [] as AgentJob[] };

const DETAILS: Record<string, AgentDetails> = {
  Kael: {
    about: "Creates course runs from requests in the team's WhatsApp group.",
    duties: ["Checks for missing course runs", "Creates course runs in SSG through the LMS"],
    channels: ["WhatsApp"],
    ...NOT_READ,
  },
  Jarvis: { about: null, duties: [], channels: [], ...NOT_READ },
  Orion: {
    about: "Finance and operations support, and watches the company server.",
    duties: [
      "Finance, accounting and invoices",
      "SSG grants and enrolment",
      "Finance management in the TMS, and QuickBooks",
      "Watches the websites and the server",
    ],
    channels: ["WhatsApp", "Telegram"],
    jobsReadOn: "2026-12-26",
    jobs: [
      { title: "Website Check", task: "Check 5 websites; send a WhatsApp alert when one still fails a minute later", when: "Every 15 minutes", at: "15m" },
      { title: "Session Cleanup", task: "Remove the agent's old session files so it replies faster", when: "Every 15 minutes", at: "15m" },
      { title: "Agent Heartbeat", task: "The agent wakes up and looks for anything it should do", when: "Every 30 minutes", at: "30m" },
      { title: "Server Status", task: "Send Alfred the state of the server on WhatsApp", when: "Every hour", at: "1h" },
      { title: "Server Backup", task: "Take a snapshot of the server at Hostinger; alert Alfred when it fails", when: "Every day at 02:00", at: "02:00" },
      { title: "Security Scan", task: "Scan the server; send a WhatsApp alert only when something is found", when: "Every day at 08:00", at: "08:00" },
      { title: "TPGateway Circulars", task: "Look for new TPGateway announcements and tell Alfred", when: "Every day at 09:00", at: "09:00" },
      { title: "MC and Leave Summary (Alfred)", task: "Send Alfred the month's approved MC and leave from the HRMS", when: "Saturdays at 10:00", at: "10:00" },
      { title: "MC and Leave Summary (Ms Tan)", task: "Send Ms Tan the month's approved MC and leave from the HRMS", when: "Saturdays at 10:00", at: "10:00" },
      { title: "Security Check", task: "Check for new open ports and blocked logins; alert only when something is found", when: "Every day at 11:00", at: "11:00" },
      { title: "Memory Upkeep", task: "Keep what the agent used most in its long-term memory", when: "Every day at 11:00", at: "11:00" },
    ],
  },
  Tael: {
    about: "Answers customers and reminds trainers on WhatsApp Business.",
    duties: ["Replies to customer messages", "Sends trainers reminders about upcoming classes"],
    channels: ["WhatsApp Business"],
    ...NOT_READ,
  },
};

/** By employee ID. */
export function agentProfiles(): AgentProfile[] {
  return orgAgents()
    .map((a) => ({ ...a, ...DETAILS[a.name], href: agentPath(a.name) }))
    .sort((a, b) => a.employeeId.localeCompare(b.employeeId));
}

/** From the address: /ai-agents/orion. */
export const agentProfile = (slug: string): AgentProfile | null => agentProfiles().find((a) => a.href === agentPath(slug)) ?? null;
