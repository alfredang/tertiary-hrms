"use client";

import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Save, ChevronDown, ChevronUp } from "lucide-react";
import { NPL_ANNUAL_CAP_DAYS } from "@/lib/leave-policy";

interface LeaveType {
  id: string;
  name: string;
  code: string;
  description: string | null;
  defaultDays: number;
  internDefaultDays: number;
  paidDays: number;
  carryOver: boolean;
  maxCarryOver: number;
  paid: boolean;
}

const CODE_LABEL: Record<string, string> = {
  AL: "Annual Leave",
  SL: "Sick Leave",
  MC: "Medical Leave",
  CL: "Compassionate Leave",
  NPL: "No Pay Leave",
};

const READONLY_CODES = new Set(["AL_OT"]);

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-gray-400">{label}</p>
      {children}
      {hint && <p className="text-xs text-gray-500">{hint}</p>}
    </div>
  );
}

export default function LeavePolicyPage() {
  const { toast } = useToast();
  const [leaveTypes, setLeaveTypes] = useState<LeaveType[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, Partial<LeaveType>>>({});
  // Default probation for new staff, in months from the start date (Alfred, 16 Dec 2026).
  const [probationMonths, setProbationMonths] = useState<string>("3");
  const [savingProbation, setSavingProbation] = useState(false);

  useEffect(() => {
    fetch("/api/settings/probation")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d && typeof d.probationMonths === "number") setProbationMonths(String(d.probationMonths)); })
      .catch(() => {});
  }, []);

  async function saveProbation() {
    setSavingProbation(true);
    try {
      const res = await fetch("/api/settings/probation", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ probationMonths: Number(probationMonths) }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || "Could not save");
      setProbationMonths(String(json.probationMonths));
      toast({ title: "Saved", description: `New staff start on ${json.probationMonths} month(s) of probation.` });
    } catch (e: any) {
      toast({ title: "Save failed", description: e?.message ?? "Unknown error", variant: "destructive" });
    } finally {
      setSavingProbation(false);
    }
  }

  useEffect(() => {
    fetch("/api/settings/leave-types")
      .then((r) => r.json())
      .then((data: LeaveType[]) => {
        setLeaveTypes(data);
        const initial: Record<string, Partial<LeaveType>> = {};
        for (const lt of data) initial[lt.id] = { ...lt };
        setEdits(initial);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  function update(id: string, field: keyof LeaveType, value: unknown) {
    setEdits((prev) => ({ ...prev, [id]: { ...prev[id], [field]: value } }));
  }

  async function save(lt: LeaveType) {
    const patch = edits[lt.id];
    if (!patch) return;
    setSaving(lt.id);
    try {
      const res = await fetch("/api/settings/leave-types", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: lt.id,
          defaultDays: Number(patch.defaultDays),
          internDefaultDays: Number(patch.internDefaultDays),
          paidDays: Number(patch.paidDays ?? 0),
          carryOver: patch.carryOver,
          maxCarryOver: Number(patch.maxCarryOver),
        }),
      });
      if (!res.ok) {
        const err = await res.text();
        throw new Error(err);
      }
      const updated = await res.json();
      setLeaveTypes((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
      setEdits((prev) => ({ ...prev, [updated.id]: { ...updated } }));
      toast({ title: "Saved", description: `${lt.name} policy updated successfully.` });
    } catch (e: any) {
      toast({ title: "Save failed", description: e?.message ?? "Unknown error", variant: "destructive" });
    } finally {
      setSaving(null);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="animate-spin text-gray-500 h-6 w-6" />
      </div>
    );
  }

  const visible = leaveTypes.filter((lt) => !READONLY_CODES.has(lt.code));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-white">Leave Policy</h2>
        <p className="text-sm text-gray-400 mt-1">
          Set entitlements and carry-forward rules per leave type. Changes apply to new employees and future year-end rollovers only — existing balances are unaffected.
        </p>
      </div>

      {/* Proration note */}
      <div className="rounded-lg border border-blue-800 bg-blue-950/40 px-4 py-3 text-xs text-blue-300">
        <span className="font-semibold">Proration:</span> only Annual Leave and Medical Leave are prorated: days × completed
        months served this year ÷ 12, rounded down to the nearest half day. Example: joined 1 Sep, on 9 Nov, 2 months
        served = 7 × 2 ÷ 12 = <strong>1 day</strong>. No Pay Leave is a flat <strong>{NPL_ANNUAL_CAP_DAYS} days</strong> a
        year for staff and interns, not prorated (the days fields on its card below do not change this).
        Carried-forward days expire after <strong>1 year</strong> and cannot roll again.
      </div>

      {/* Probation: default period for new staff */}
      <Card className="bg-gray-950 border-gray-700" data-testid="probation-setting">
        <CardContent className="p-0">
          <div className="flex items-center gap-3 px-5 py-4 border-b border-gray-700">
            <span className="font-semibold text-white text-sm">Probation Period</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-amber-900 text-amber-300">Staff only</span>
          </div>
          <div className="px-5 py-4 flex flex-wrap items-end gap-5">
            <Field label="Default probation (months from the start date)" hint="0 = no probation for new staff">
              <Input
                type="number"
                min={0}
                max={24}
                value={probationMonths}
                onChange={(e) => setProbationMonths(e.target.value)}
                className="bg-gray-950 border-gray-600 text-white h-9 w-32"
              />
            </Field>
            <Button size="sm" onClick={saveProbation} disabled={savingProbation || probationMonths === ""} className="bg-blue-600 hover:bg-blue-700 text-on-color min-w-[80px]">
              {savingProbation ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : (<><Save className="h-3.5 w-3.5 mr-1.5" />Save</>)}
            </Button>
          </div>
          <p className="px-5 pb-4 text-xs text-gray-500 allow-wrap">
            During probation there is no paid leave and no paid MC: every leave and MC is filed as No Pay Leave. The directors
            (Alfred Ang, Tan Soik Ching) and interns have no probation. When a probation ends the directors get a Pass / Fail
            email; fail terminates the staff account. This default applies to staff created from now on; change one
            person&apos;s own start and end date on their staff page.
          </p>
        </CardContent>
      </Card>

      <div className="space-y-3">
        {visible.map((lt) => {
          const patch = edits[lt.id] ?? lt;
          const isSaving = saving === lt.id;
          const carryOn = !!(patch.carryOver ?? lt.carryOver);

          return (
            <Card key={lt.id} className="bg-gray-950 border-gray-700">
              <CardContent className="p-0">
                {/* Header row */}
                <div className="flex items-center justify-between px-5 py-4 border-b border-gray-700">
                  <div className="flex items-center gap-3">
                    <span className="font-semibold text-white text-sm">
                      {CODE_LABEL[lt.code] ?? lt.name}
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded-full border border-gray-600 text-gray-400">
                      {lt.code}
                    </span>
                    <span className={`text-xs px-2 py-0.5 rounded-full ${lt.paid ? "bg-emerald-900 text-emerald-300" : "bg-gray-800 text-gray-400"}`}>
                      {lt.paid ? "Paid" : "Unpaid"}
                    </span>
                  </div>
                </div>

                {/* Fields */}
                <div className="px-5 py-4 grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-5">
                  <Field label="Staff days / year">
                    <Input
                      type="number"
                      min={0}
                      max={365}
                      value={patch.defaultDays ?? lt.defaultDays}
                      onChange={(e) => update(lt.id, "defaultDays", e.target.value)}
                      className="bg-gray-950 border-gray-600 text-white h-9"
                    />
                  </Field>

                  <Field label="Intern days / year" hint="0 = same as staff">
                    <Input
                      type="number"
                      min={0}
                      max={365}
                      value={patch.internDefaultDays ?? lt.internDefaultDays}
                      onChange={(e) => update(lt.id, "internDefaultDays", e.target.value)}
                      className="bg-gray-950 border-gray-600 text-white h-9"
                    />
                  </Field>

                  {lt.paid && (
                    <Field label="Paid days (staff)" hint="0 = all days are paid">
                      <Input
                        type="number"
                        min={0}
                        max={patch.defaultDays ?? lt.defaultDays}
                        value={patch.paidDays ?? lt.paidDays}
                        onChange={(e) => update(lt.id, "paidDays", e.target.value)}
                        className="bg-gray-950 border-gray-600 text-white h-9"
                      />
                    </Field>
                  )}

                  <Field label="Max carry-forward days" hint="0 = unlimited">
                    <Input
                      type="number"
                      min={0}
                      max={365}
                      disabled={!carryOn}
                      value={carryOn ? (patch.maxCarryOver ?? lt.maxCarryOver) : 0}
                      onChange={(e) => update(lt.id, "maxCarryOver", e.target.value)}
                      className="bg-gray-950 border-gray-600 text-white h-9 disabled:opacity-40"
                    />
                  </Field>

                  <Field label="Carry-forward" hint="Unused days roll to next year">
                    <button
                      type="button"
                      onClick={() => update(lt.id, "carryOver", !carryOn)}
                      className={`w-full h-9 rounded-md text-xs font-medium transition-colors border flex items-center justify-between px-3 ${
                        carryOn
                          ? "bg-emerald-900 border-emerald-700 text-emerald-300 hover:bg-emerald-800"
                          : "bg-gray-950 border-gray-600 text-gray-400 hover:bg-gray-700"
                      }`}
                    >
                      <span>{carryOn ? "Enabled" : "Disabled"}</span>
                      {carryOn ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                    </button>
                  </Field>
                </div>

                {/* Footer */}
                <div className="px-5 pb-4 flex justify-end">
                  <Button
                    size="sm"
                    onClick={() => save(lt)}
                    disabled={isSaving}
                    className="bg-blue-600 hover:bg-blue-700 text-on-color min-w-[80px]"
                  >
                    {isSaving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <>
                        <Save className="h-3.5 w-3.5 mr-1.5" />
                        Save
                      </>
                    )}
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
