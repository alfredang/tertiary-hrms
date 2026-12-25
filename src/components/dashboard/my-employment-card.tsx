import { Briefcase, Building2, CalendarDays, IdCard, UserCheck } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { MyEmployment } from "@/lib/my-employment";

/** Dashboard, staff and intern views: the person's own employment details at a glance (Alfred, 26 Dec 2026). */
export function MyEmploymentCard({ details }: { details: MyEmployment }) {
  const rows = [
    { label: "Employee ID", value: details.employeeId, icon: IdCard },
    { label: "Start Date", value: details.startDate, icon: CalendarDays },
    { label: "Employment Type", value: details.employmentType, icon: Briefcase },
    { label: "Department", value: details.department, icon: Building2 },
    { label: details.managers.length > 1 ? "Managers" : "Manager", value: details.managers.join(", "), icon: UserCheck },
  ];
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">My Employment</CardTitle></CardHeader>
      <CardContent>
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {rows.map(({ label, value, icon: Icon }) => (
            <div key={label} className="flex items-start gap-2.5">
              <Icon className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" />
              <div className="min-w-0">
                <dt className="text-xs text-gray-500">{label}</dt>
                <dd className="font-medium text-white allow-wrap">{value || "—"}</dd>
              </div>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}
