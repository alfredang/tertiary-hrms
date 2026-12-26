import { requireAdminPage } from "@/lib/admin-page";
import { BUILT_IN_CRON_JOBS } from "@/lib/cron-jobs";
import { HR_CRON_JOBS } from "@/lib/hr-cron-jobs";
import { getBaseUrl } from "@/lib/webhooks";
import { prisma } from "@/lib/prisma";
import { getLastCronRuns } from "@/lib/cron-run-log";
import { CronJobsPanel } from "@/components/settings/cron-jobs-panel";

export const dynamic = "force-dynamic";

export default async function CronJobsPage() {
  await requireAdminPage();
  const baseUrl = getBaseUrl();
  // BUILT_IN (finance) + HR jobs share one run log (CronJobRun) and one "Last run" line.
  const allJobs = [...BUILT_IN_CRON_JOBS, ...HR_CRON_JOBS.map((j) => ({ ...j, logsRuns: true }))];
  const lastRuns = await getLastCronRuns(allJobs.filter((j) => j.logsRuns).map((j) => j.id));
  const jobs = allJobs.map((j) => ({
    ...j,
    fullUrl: `${baseUrl}${j.path}`,
    lastRun: j.logsRuns ? lastRuns[j.id] ?? null : undefined,
  }));
  const settings = await prisma.companySettings.findUnique({
    where: { id: "company_settings" },
    select: { autoDeactivateInterns: true },
  });
  return <CronJobsPanel jobs={jobs} autoDeactivateInterns={settings?.autoDeactivateInterns ?? false} />;
}
