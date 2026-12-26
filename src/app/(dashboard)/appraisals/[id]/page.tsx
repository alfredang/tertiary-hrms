import { SESSION_ENDED_URL } from "@/lib/session-ended";
import { notFound, redirect } from "next/navigation";
import { AppraisalView } from "@/components/appraisals/appraisal-view";
import { getAppraisalViewer } from "@/lib/appraisal-access";
import { viewAppraisal } from "@/lib/appraisal-actions";
import { AppraisalError } from "@/lib/appraisal-store";
import { prisma } from "@/lib/prisma";
import { getBaseUrl } from "@/lib/webhooks";

export const dynamic = "force-dynamic";

export default async function AppraisalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await getAppraisalViewer();
  if (!viewer) redirect(SESSION_ENDED_URL);
  const data = await viewAppraisal(id, viewer).catch((err) => {
    if (err instanceof AppraisalError) return null;
    throw err;
  });
  if (!data) notFound();
  // Who can appraise instead: current staff, never the person themselves.
  const managers = data.roles.includes("DIRECTOR")
    ? await prisma.employee.findMany({ where: { status: { in: ["ACTIVE", "ON_LEAVE"] }, employmentType: { not: "INTERN" }, id: { not: data.appraisal.employeeId } }, select: { id: true, name: true }, orderBy: { name: "asc" } })
    : [];
  return <AppraisalView key={id} initial={data} pageUrl={`${getBaseUrl()}/appraisals/${id}`} managers={managers} />;
}
