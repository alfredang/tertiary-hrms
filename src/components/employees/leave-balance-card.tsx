import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Calendar } from "lucide-react";
import { LeaveBalanceEditDialog } from "@/components/employees/leave-balance-edit-dialog";
import { dayCount, type LeaveBalanceView } from "@/lib/leave-balance-view";

type EditRow = { id: string; name: string; code: string; entitlement: number; carriedOver: number; used: number };

/**
 * The person page's leave balances for this year (Alfred, 26 Nov 2026: the old card was confusing).
 * Every figure comes from `buildLeaveBalanceView()`, the shared calculator behind the dashboard and the
 * decision email; each balance says how it is worked out.
 */
export function LeaveBalanceCard({
  employeeId, year, view, editRows,
}: { employeeId: string; year: number; view: LeaveBalanceView; editRows: EditRow[] }) {
  const edit = (code: string) => {
    const r = editRows.find((e) => e.code === code);
    return r ? (
      <LeaveBalanceEditDialog
        employeeId={employeeId}
        leaveBalanceId={r.id}
        leaveTypeName={r.name}
        leaveTypeCode={r.code}
        currentEntitlement={r.entitlement}
        currentCarriedOver={r.carriedOver}
        currentUsed={r.used}
      />
    ) : null;
  };
  const { al, offInLieu, mc, mcNone, npl, others } = view;

  return (
    <Card className="bg-gray-950 border-gray-800">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-white">
          <Calendar className="h-5 w-5" />
          Leave Balance - {year}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {al && (
            <Section title="Annual Leave" code="AL" action={edit("AL")}>
              <Line
                label={al.period ? "For the whole internship" : "Per year"}
                value={dayCount(al.yearly)}
                note={al.period ? `${fmt(al.period.start)} – ${fmt(al.period.end)}, no reset on 1 Jan` : undefined}
              />
              <Line
                label="Earned so far"
                value={dayCount(al.earned)}
                note={`${al.yearly} × ${al.months} month${al.months === 1 ? "" : "s"} served ÷ 12, rounded down`}
              />
              {al.carriedOver > 0 && <Line label="Carried over" value={`+${dayCount(al.carriedOver)}`} />}
              <Line label="Used" value={`−${dayCount(al.used)}`} />
              {al.pending > 0 && <Line label="Pending" value={`−${dayCount(al.pending)}`} />}
              <Total value={al.balance} />
            </Section>
          )}

          {offInLieu && (offInLieu.earned > 0 || offInLieu.used > 0) && (
            <Section title="Off In Lieu" code="AL_OT" action={edit("AL_OT")}>
              <Line label="Earned (public holidays worked)" value={dayCount(offInLieu.earned)} />
              <Line label="Used" value={`−${dayCount(offInLieu.used)}`} />
              {offInLieu.pending > 0 && <Line label="Pending" value={`−${dayCount(offInLieu.pending)}`} />}
              <Total value={offInLieu.balance} />
            </Section>
          )}

          {mcNone ? (
            <Section title="Medical Leave (MC)" code="MC">
              <p className="text-sm text-gray-400">None. An intern&apos;s sick leave is No Pay Leave.</p>
            </Section>
          ) : mc && (
            <Section title="Medical Leave (MC)" code={mc.code} action={edit(mc.code)}>
              <Line label="Earned so far" value={dayCount(mc.allowance)} note="Prorated by months served" />
              <Line label="Used" value={`−${dayCount(mc.used)}`} />
              {mc.pending > 0 && <Line label="Pending" value={`−${dayCount(mc.pending)}`} />}
              <Total value={mc.balance} />
            </Section>
          )}

          {npl && (
            <Section title="No Pay Leave" code="NPL" action={edit("NPL")}>
              <Line label="Per year" value={dayCount(npl.cap)} note="Not prorated" />
              <Line
                label="Used"
                value={`−${dayCount(npl.used)}`}
                note={npl.paidBack ? `${dayCount(npl.paidBack)} paid back already taken off` : undefined}
              />
              {npl.pending > 0 && <Line label="Pending" value={`−${dayCount(npl.pending)}`} />}
              <Total value={npl.balance} />
            </Section>
          )}

          {others.map((o) => (
            <Section key={o.code} title={o.name} code={o.code} action={edit(o.code)}>
              <Line label="Per year" value={dayCount(o.allowance)} />
              <Line label="Used" value={`−${dayCount(o.used)}`} />
              {o.pending > 0 && <Line label="Pending" value={`−${dayCount(o.pending)}`} />}
              <Total value={o.balance} />
            </Section>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

/** "2026-04-01" → "1 Apr 2026" */
function fmt(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]} ${y}`;
}

function Section({ title, code, action, children }: { title: string; code: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="font-medium text-white">{title}</p>
        <div className="flex items-center gap-1.5">
          <Badge variant="outline" className="text-gray-400 border-gray-700">{code}</Badge>
          {action}
        </div>
      </div>
      <div className="space-y-1 text-sm">{children}</div>
    </div>
  );
}

function Line({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div>
      <div className="flex justify-between">
        <span className="text-gray-400">{label}</span>
        <span className="text-white">{value}</span>
      </div>
      {note && <p className="allow-wrap text-right text-xs text-gray-500">{note}</p>}
    </div>
  );
}

function Total({ value }: { value: number }) {
  const color = value > 0 ? "text-green-400" : value < 0 ? "text-red-400" : "text-gray-300";
  return (
    <div className="flex justify-between border-t border-gray-800 pt-2">
      <span className="font-medium text-gray-300">Balance</span>
      <span className={`font-bold ${color}`}>{dayCount(value)}</span>
    </div>
  );
}
